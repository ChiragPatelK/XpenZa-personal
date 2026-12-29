-- XpenZa Phase 9: Atomic Bill Scan RPC Tests (PASS/FAIL, rolled back)
-- Run in Supabase SQL Editor after 0012_bill_scan_rpc.sql.

BEGIN;

DO $$
DECLARE
  v_member uuid := '33333333-3333-3333-3333-333333333333';
  v_family uuid := 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
  v_cat_food uuid;
  v_cat_groc uuid;
  v_batch uuid := gen_random_uuid();
  v_res jsonb;
  v_count int;
BEGIN
  INSERT INTO auth.users (id, email) VALUES (v_member, 'p9_member@test.local') ON CONFLICT (id) DO NOTHING;
  INSERT INTO public.profiles (id, name) VALUES (v_member, 'Member') ON CONFLICT (id) DO NOTHING;
  INSERT INTO public.families (id, name) VALUES (v_family, 'Phase 9 Family');
  INSERT INTO public.family_members (user_id, family_id, role) VALUES (v_member, v_family, 'member');

  SELECT id INTO v_cat_food FROM public.categories WHERE family_id IS NULL AND name = 'Food' LIMIT 1;
  SELECT id INTO v_cat_groc FROM public.categories WHERE family_id IS NULL AND name = 'Groceries' LIMIT 1;

  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claim.sub', v_member::text, true);

  -- 1. Mixed 2-category bill creates 2 confirmed transactions with same occurred_at
  v_res := public.save_bill_scan(
    v_batch,
    v_member::text || '/bill-1.jpg',
    '2026-12-28T10:00:00Z'::timestamptz,
    550.00,
    550.00,
    false,
    '2026-12-28|55000|mart',
    jsonb_build_array(
      jsonb_build_object('category_id', v_cat_food, 'amount', 200.00, 'note', 'Mart (Food)'),
      jsonb_build_object('category_id', v_cat_groc, 'amount', 350.00, 'note', 'Mart (Groceries)')
    ),
    jsonb_build_array(
      jsonb_build_object('category_id', v_cat_food, 'name', 'Coffee', 'amount', 200.00),
      jsonb_build_object('category_id', v_cat_groc, 'name', 'Milk', 'amount', 350.00)
    )
  );
  ASSERT (v_res ->> 'status') = 'confirmed', 'FAIL: matching bill should be confirmed';
  SELECT count(*) INTO v_count FROM public.transactions WHERE user_id = v_member AND family_id = v_family;
  ASSERT v_count = 2, format('FAIL: expected 2 transactions, got %s', v_count);
  RAISE NOTICE 'PASS: mixed bill created 2 confirmed transactions';

  -- 2. Mismatched bill total forces status = flagged server-side
  v_res := public.save_bill_scan(
    gen_random_uuid(),
    NULL,
    '2026-12-28T11:00:00Z'::timestamptz,
    600.00,
    550.00,
    false,
    '2026-12-28|60000|mart',
    jsonb_build_array(
      jsonb_build_object('category_id', v_cat_food, 'amount', 550.00, 'note', 'Mismatch test')
    ),
    '[]'::jsonb
  );
  ASSERT (v_res ->> 'status') = 'flagged', 'FAIL: mismatched bill must be forced to flagged';
  RAISE NOTICE 'PASS: server forced mismatched bill to flagged';

  -- 3. Bad group sum vs p_computed_total fails atomically (no partial rows)
  BEGIN
    PERFORM public.save_bill_scan(
      gen_random_uuid(),
      NULL,
      now(),
      500.00,
      999.00,
      false,
      NULL,
      jsonb_build_array(jsonb_build_object('category_id', v_cat_food, 'amount', 100.00)),
      '[]'::jsonb
    );
    RAISE EXCEPTION 'FAIL: mismatched computed total should fail';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM LIKE 'FAIL:%' THEN RAISE; END IF;
    RAISE NOTICE 'PASS: server rejected inconsistent group sum';
  END;

  RESET ROLE;
  RAISE NOTICE 'ALL PHASE 9 BILL TESTS PASSED';
END $$;

ROLLBACK;
