-- XpenZa Phase 10: Screenshot Dedup, Image Hash & Merge/Split Tests (PASS/FAIL, rolled back)
-- Run in Supabase SQL Editor after 0013_screenshot_dedup_rpc.sql.

BEGIN;

DO $$
DECLARE
  v_member uuid := '33333333-3333-3333-3333-333333333333';
  v_family uuid := 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
  v_cat_food uuid;
  v_res jsonb;
  v_tx1 uuid;
  v_count int;
BEGIN
  INSERT INTO auth.users (id, email) VALUES (v_member, 'p10_member@test.local') ON CONFLICT (id) DO NOTHING;
  INSERT INTO public.profiles (id, name) VALUES (v_member, 'Member') ON CONFLICT (id) DO NOTHING;
  INSERT INTO public.families (id, name) VALUES (v_family, 'Phase 10 Family');
  INSERT INTO public.family_members (user_id, family_id, role) VALUES (v_member, v_family, 'member');
  SELECT id INTO v_cat_food FROM public.categories WHERE family_id IS NULL AND name = 'Food' LIMIT 1;

  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claim.sub', v_member::text, true);

  -- 1. Save first screenshot with UTR111 and image hash aaa111
  v_res := public.save_screenshot_capture(
    gen_random_uuid(), 250.00, v_cat_food, '2026-12-28T10:00:00Z'::timestamptz,
    'Cafe', 'UPI', 'UTR111', 'aaa111', false, 'auto', NULL
  );
  ASSERT (v_res ->> 'outcome') = 'saved', 'FAIL: first screenshot should save';
  v_tx1 := (v_res ->> 'transaction_id')::uuid;

  -- 2. Same image hash again -> duplicate_image
  v_res := public.save_screenshot_capture(
    gen_random_uuid(), 250.00, v_cat_food, '2026-12-28T10:00:00Z'::timestamptz,
    'Cafe', 'UPI', NULL, 'aaa111', false, 'auto', NULL
  );
  ASSERT (v_res ->> 'outcome') = 'duplicate_image', format('FAIL: expected duplicate_image, got %s', v_res);
  RAISE NOTICE 'PASS: same image hash detected as duplicate_image';

  -- 3. Same reference_no with different image hash -> duplicate
  v_res := public.save_screenshot_capture(
    gen_random_uuid(), 250.00, v_cat_food, '2026-12-28T10:00:00Z'::timestamptz,
    'Cafe', 'UPI', 'UTR111', 'bbb222', false, 'auto', NULL
  );
  ASSERT (v_res ->> 'outcome') = 'duplicate', 'FAIL: same reference_no should be duplicate';
  RAISE NOTICE 'PASS: same reference_no detected as duplicate';

  -- 4. Different reference_no within 10 mins -> NEVER merges, saves separately
  v_res := public.save_screenshot_capture(
    gen_random_uuid(), 250.00, v_cat_food, '2026-12-28T10:02:00Z'::timestamptz,
    'Cafe', 'UPI', 'UTR999', 'ccc333', false, 'auto', NULL
  );
  ASSERT (v_res ->> 'outcome') = 'saved', format('FAIL: different ref must save separately, got %s', v_res);
  RAISE NOTICE 'PASS: different reference_no never merged';

  -- 5. No reference_no within 10 mins -> asks user (needs_choice), then merge works
  v_res := public.save_screenshot_capture(
    gen_random_uuid(), 250.00, v_cat_food, '2026-12-28T10:04:00Z'::timestamptz,
    'Cafe', 'UPI', NULL, 'ddd444', false, 'auto', NULL
  );
  ASSERT (v_res ->> 'outcome') = 'needs_choice', format('FAIL: expected needs_choice, got %s', v_res);

  v_res := public.save_screenshot_capture(
    gen_random_uuid(), 250.00, v_cat_food, '2026-12-28T10:04:00Z'::timestamptz,
    'Cafe', 'UPI', NULL, 'ddd444', false, 'merge', v_tx1
  );
  ASSERT (v_res ->> 'outcome') = 'merged', 'FAIL: merge resolution should return merged';
  SELECT count(*) INTO v_count FROM public.transactions WHERE user_id = v_member AND deleted_at IS NULL;
  ASSERT v_count = 2, format('FAIL: expected 2 active transactions, got %s', v_count);
  RAISE NOTICE 'PASS: uncertain match prompted and merged cleanly';

  RESET ROLE;
  RAISE NOTICE 'ALL PHASE 10 SCREENSHOT TESTS PASSED';
END $$;

ROLLBACK;
