-- XpenZa Phase 5: Expense Security & Idempotency Role Tests (PASS/FAIL, rolled back)
-- Run in Supabase SQL Editor after 0007_expense_security.sql.

BEGIN;

DO $$
DECLARE
  v_head uuid := '11111111-1111-1111-1111-111111111111';
  v_cohead uuid := '22222222-2222-2222-2222-222222222222';
  v_member uuid := '33333333-3333-3333-3333-333333333333';
  v_family uuid := 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
  v_client_id uuid := 'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee';
  v_cat_fuel uuid;
  v_tx1 public.transactions%ROWTYPE;
  v_tx2 public.transactions%ROWTYPE;
  v_doc_id uuid := 'ffffffff-ffff-ffff-ffff-ffffffffffff';
  v_count int;
  v_note text;
  v_cat uuid;
  v_amount numeric(12,2);
BEGIN
  INSERT INTO auth.users (id, email) VALUES
    (v_head, 'p5_head@test.local'),
    (v_cohead, 'p5_cohead@test.local'),
    (v_member, 'p5_member@test.local')
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.profiles (id, name) VALUES
    (v_head, 'Head'),
    (v_cohead, 'CoHead'),
    (v_member, 'Member')
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.families (id, name, visibility)
  VALUES (v_family, 'Phase 5 Family', 'everyone_sees_all');

  INSERT INTO public.family_members (user_id, family_id, role) VALUES
    (v_head, v_family, 'primary_head'),
    (v_cohead, v_family, 'co_head'),
    (v_member, v_family, 'member');

  SELECT id INTO v_cat_fuel FROM public.categories WHERE family_id IS NULL AND name = 'Fuel' LIMIT 1;

  -- Member creates a private expense using save_manual_expense (twice with same client_id)
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claim.sub', v_member::text, true);

  v_tx1 := public.save_manual_expense(
    v_client_id, 499.50, v_cat_fuel, now(), 'UPI', 'Secret gift', true
  );
  v_tx2 := public.save_manual_expense(
    v_client_id, 499.50, v_cat_fuel, now(), 'UPI', 'Secret gift', true
  );

  -- 4. Duplicate client_id must return the exact same transaction and not duplicate
  ASSERT v_tx1.id = v_tx2.id, 'FAIL: duplicate client_id created a second transaction';
  SELECT count(*) INTO v_count FROM public.transactions WHERE client_id = v_client_id;
  ASSERT v_count = 1, format('FAIL: expected 1 row for client_id, got %s', v_count);
  RAISE NOTICE 'PASS: client_id idempotency prevented duplicate on retry';

  -- Member uploads a private receipt document & storage object
  INSERT INTO public.documents (id, user_id, type, file_path)
  VALUES (v_doc_id, v_member, 'receipt', v_member::text || '/receipt-test.jpg');

  -- 1. Primary Head CANNOT edit or delete Member's expense
  PERFORM set_config('request.jwt.claim.sub', v_head::text, true);
  UPDATE public.transactions SET amount = 1.00 WHERE id = v_tx1.id;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  ASSERT v_count = 0, 'FAIL: Primary Head was able to update Member transaction';

  DELETE FROM public.transactions WHERE id = v_tx1.id;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  ASSERT v_count = 0, 'FAIL: Primary Head was able to delete Member transaction';
  RAISE NOTICE 'PASS: Only owner can edit or delete transactions';

  -- 2. Direct query on transactions hides Member's private entry; visible_transactions() shows amount only
  SELECT count(*) INTO v_count FROM public.transactions WHERE id = v_tx1.id;
  ASSERT v_count = 0, 'FAIL: direct SELECT on transactions leaked private row to Head';

  SELECT amount, note, category_id INTO v_amount, v_note, v_cat
  FROM public.visible_transactions()
  WHERE id = v_tx1.id;
  ASSERT v_amount = 499.50 AND v_note IS NULL AND v_cat IS NULL,
    'FAIL: visible_transactions leaked private note or category to Head';
  RAISE NOTICE 'PASS: Private entry shows amount only to Head (no note, category, vendor)';

  -- 3. Head and Co-head CANNOT read Member's private receipt in documents
  SELECT count(*) INTO v_count FROM public.documents WHERE id = v_doc_id;
  ASSERT v_count = 0, 'FAIL: Primary Head could read Member private document';

  PERFORM set_config('request.jwt.claim.sub', v_cohead::text, true);
  SELECT count(*) INTO v_count FROM public.documents WHERE id = v_doc_id;
  ASSERT v_count = 0, 'FAIL: Co-head could read Member private document';
  RAISE NOTICE 'PASS: Private receipts blocked from others including heads';

  RESET ROLE;
  RAISE NOTICE 'ALL PHASE 5 EXPENSE TESTS PASSED';
END $$;

ROLLBACK;
