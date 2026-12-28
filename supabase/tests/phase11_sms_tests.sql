-- Phase 11 SQL PASS/FAIL Verification Tests (rolls back all changes)
BEGIN;

DO $$
DECLARE
  v_uid uuid := gen_random_uuid();
  v_fam_id uuid := gen_random_uuid();
  v_cat_id uuid;
  v_res jsonb;
  v_tx1 uuid;
  v_raw_text text;
BEGIN
  SELECT id INTO v_cat_id FROM public.categories WHERE family_id IS NULL LIMIT 1;
  ASSERT v_cat_id IS NOT NULL, 'FAIL: default category missing';

  INSERT INTO auth.users (id, email) VALUES (v_uid, 'sms-test@xpenza.local');
  INSERT INTO public.profiles (id, name) VALUES (v_uid, 'SMS Tester')
  ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name;
  INSERT INTO public.families (id, name) VALUES (v_fam_id, 'SMS Test Fam');
  INSERT INTO public.family_members (family_id, user_id, role) VALUES (v_fam_id, v_uid, 'primary_head');

  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_uid::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('role', 'authenticated', true);

  -- 1. Save debit SMS -> creates expense + captures(channel='sms', raw_text IS NULL)
  v_res := public.save_sms_capture(
    gen_random_uuid(), 450.00, v_cat_id, now(), 'Swiggy', 'UPI',
    'UTR111222333', 'sms:abcd1234', false, false, false, false, 'auto', NULL
  );
  ASSERT v_res->>'outcome' = 'saved', 'FAIL: expected saved, got ' || v_res::text;
  v_tx1 := (v_res->>'transaction_id')::uuid;

  SELECT raw_text INTO v_raw_text FROM public.captures WHERE transaction_id = v_tx1 AND channel = 'sms';
  ASSERT v_raw_text IS NULL, 'FAIL: raw_text must remain NULL for SMS captures';

  -- 2. Re-syncing same sms fingerprint -> duplicate_sms
  v_res := public.save_sms_capture(
    gen_random_uuid(), 450.00, v_cat_id, now(), 'Swiggy', 'UPI',
    'UTR111222333', 'sms:abcd1234', false, false, false, false, 'auto', NULL
  );
  ASSERT v_res->>'outcome' = 'duplicate_sms', 'FAIL: expected duplicate_sms, got ' || v_res::text;

  -- 3. Same amount within 10 min with DIFFERENT reference_no -> never merge, saves separately
  v_res := public.save_sms_capture(
    gen_random_uuid(), 450.00, v_cat_id, now(), 'Swiggy', 'UPI',
    'UTR999888777', 'sms:efgh5678', false, false, false, false, 'auto', NULL
  );
  ASSERT v_res->>'outcome' = 'saved', 'FAIL: different ref must not merge/prompt, got ' || v_res::text;

  -- 4. Same amount within 10 min without reference_no -> needs_choice
  v_res := public.save_sms_capture(
    gen_random_uuid(), 450.00, v_cat_id, now(), 'Swiggy', 'UPI',
    NULL, 'sms:ijkl9012', false, false, false, false, 'auto', NULL
  );
  ASSERT v_res->>'outcome' = 'needs_choice', 'FAIL: expected needs_choice, got ' || v_res::text;

  -- 5. Credit card bill / self-transfer -> saved as type='transfer'
  v_res := public.save_sms_capture(
    gen_random_uuid(), 12500.00, v_cat_id, now(), 'HDFC Credit Card', 'Bank',
    'CCBILL123456', 'sms:ccbill01', true, false, false, false, 'auto', NULL
  );
  ASSERT v_res->>'outcome' = 'saved', 'FAIL: expected transfer saved, got ' || v_res::text;
  ASSERT EXISTS (
    SELECT 1 FROM public.transactions WHERE id = (v_res->>'transaction_id')::uuid AND type = 'transfer'
  ), 'FAIL: transfer flag did not store type=transfer';

  -- 6. Reversal SMS -> reversal_flagged matching v_tx1
  v_res := public.save_sms_capture(
    gen_random_uuid(), 450.00, v_cat_id, now(), 'Swiggy', 'Bank',
    'UTR111222333', 'sms:rev00001', false, true, true, false, 'auto', NULL
  );
  ASSERT v_res->>'outcome' = 'reversal_flagged', 'FAIL: expected reversal_flagged, got ' || v_res::text;
  ASSERT (v_res->>'matched_transaction_id')::uuid = v_tx1, 'FAIL: reversal did not match original tx';

  RAISE NOTICE 'PASS: All Phase 11 SMS SQL tests passed!';
END $$;

ROLLBACK;
