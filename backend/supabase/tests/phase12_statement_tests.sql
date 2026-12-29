-- Phase 12 SQL PASS/FAIL Verification Tests (rolls back all changes)
BEGIN;

DO $$
DECLARE
  v_uid uuid := gen_random_uuid();
  v_fam_id uuid := gen_random_uuid();
  v_cat_id uuid;
  v_tx1 uuid;
  v_tx2 uuid;
  v_match jsonb;
  v_imp jsonb;
BEGIN
  SELECT id INTO v_cat_id FROM public.categories WHERE family_id IS NULL LIMIT 1;
  ASSERT v_cat_id IS NOT NULL, 'FAIL: default category missing';

  INSERT INTO auth.users (id, email) VALUES (v_uid, 'stmt-test@xpenza.local');
  INSERT INTO public.profiles (id, name) VALUES (v_uid, 'Stmt Tester')
  ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name;
  INSERT INTO public.families (id, name) VALUES (v_fam_id, 'Stmt Test Fam');
  INSERT INTO public.family_members (family_id, user_id, role) VALUES (v_fam_id, v_uid, 'primary_head');

  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_uid::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('role', 'authenticated', true);

  -- Insert one existing ₹500 expense with REF123
  INSERT INTO public.transactions (user_id, family_id, type, amount, occurred_at, category_id, note)
  VALUES (v_uid, v_fam_id, 'expense', 500.00, '2026-12-01T12:00:00+05:30', v_cat_id, 'Swiggy')
  RETURNING id INTO v_tx1;
  INSERT INTO public.captures (user_id, transaction_id, channel, reference_no, fingerprint)
  VALUES (v_uid, v_tx1, 'sms', 'REF123', 'sms:ref123');

  -- 1. One-to-one matching: two ₹500 rows -> first matches v_tx1, second is 'missing'
  -- 2. Reference match with wrong amount (₹999) or wrong direction ('credit') -> NOT matched
  v_match := public.match_statement_rows(jsonb_build_array(
    jsonb_build_object('fingerprint', 'stmt:row1', 'referenceNo', 'REF123', 'amount', 500, 'direction', 'debit', 'occurredAtIso', '2026-12-01T12:00:00+05:30', 'rowKind', 'expense'),
    jsonb_build_object('fingerprint', 'stmt:row2', 'referenceNo', NULL, 'amount', 500, 'direction', 'debit', 'occurredAtIso', '2026-12-01T12:00:00+05:30', 'rowKind', 'expense'),
    jsonb_build_object('fingerprint', 'stmt:row3', 'referenceNo', 'REF123', 'amount', 999, 'direction', 'debit', 'occurredAtIso', '2026-12-01T12:00:00+05:30', 'rowKind', 'expense')
  ));

  ASSERT v_match->0->>'matchStatus' = 'matched', 'FAIL: row1 should match v_tx1, got ' || (v_match->0)::text;
  ASSERT v_match->1->>'matchStatus' = 'missing', 'FAIL: row2 must be missing (1-to-1), got ' || (v_match->1)::text;
  ASSERT v_match->2->>'matchStatus' = 'missing', 'FAIL: row3 wrong amount must not match by ref, got ' || (v_match->2)::text;

  -- 3. Atomic import + idempotent re-import
  v_imp := public.confirm_statement_import(jsonb_build_array(
    jsonb_build_object('clientId', gen_random_uuid(), 'amount', 500, 'occurredAtIso', '2026-12-01T12:00:00+05:30', 'categoryId', v_cat_id, 'payee', 'Zomato', 'fingerprint', 'stmt:row2', 'action', 'import_expense'),
    jsonb_build_object('clientId', gen_random_uuid(), 'amount', 2000, 'occurredAtIso', '2026-12-02T12:00:00+05:30', 'categoryId', v_cat_id, 'payee', 'ATM', 'fingerprint', 'stmt:atm1', 'action', 'import_transfer')
  ));
  ASSERT (v_imp->>'imported')::int = 2, 'FAIL: expected 2 imported, got ' || v_imp::text;

  -- Re-uploading same rows skips both
  v_imp := public.confirm_statement_import(jsonb_build_array(
    jsonb_build_object('clientId', gen_random_uuid(), 'amount', 500, 'occurredAtIso', '2026-12-01T12:00:00+05:30', 'categoryId', v_cat_id, 'payee', 'Zomato', 'fingerprint', 'stmt:row2', 'action', 'import_expense')
  ));
  ASSERT (v_imp->>'imported')::int = 0 AND (v_imp->>'skipped')::int = 1, 'FAIL: re-import must skip, got ' || v_imp::text;

  RAISE NOTICE 'PASS: All Phase 12 Statement SQL tests passed!';
END $$;

ROLLBACK;
