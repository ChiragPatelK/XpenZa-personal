-- XpenZa V2 Phase 1 SQL Verification Tests (rolls back all changes)
BEGIN;

DO $$
DECLARE
  v_head uuid := gen_random_uuid();
  v_member uuid := gen_random_uuid();
  v_fam_id uuid := gen_random_uuid();
  v_cat_id uuid;
  v_exp_id uuid;
  v_loan_id uuid;
  v_total_before numeric(12,2);
  v_total_after numeric(12,2);
  v_res jsonb;
  v_prof public.profiles%ROWTYPE;
BEGIN
  SELECT id INTO v_cat_id FROM public.categories WHERE family_id IS NULL LIMIT 1;

  INSERT INTO auth.users (id, email) VALUES (v_head, 'v2p1-head@xpenza.local'), (v_member, 'v2p1-mem@xpenza.local');
  INSERT INTO public.profiles (id, name, phone)
  VALUES (v_head, 'Head User', '9999999991'), (v_member, 'Member User', '9999999992')
  ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, phone = EXCLUDED.phone;

  INSERT INTO public.families (id, name) VALUES (v_fam_id, 'V2 P1 Family');
  INSERT INTO public.family_members (family_id, user_id, role)
  VALUES (v_fam_id, v_head, 'primary_head'), (v_fam_id, v_member, 'member');

  -- Member has historical expense (500), refund (100), income (10000), and an open loan
  INSERT INTO public.transactions (user_id, family_id, type, amount, occurred_at, category_id, note)
  VALUES (v_member, v_fam_id, 'expense', 500.00, now(), v_cat_id, 'Groceries')
  RETURNING id INTO v_exp_id;

  INSERT INTO public.transactions (user_id, family_id, type, amount, occurred_at, category_id, refund_of_id)
  VALUES (v_member, v_fam_id, 'refund', 100.00, now(), v_cat_id, v_exp_id);

  INSERT INTO public.transactions (user_id, family_id, type, amount, occurred_at)
  VALUES (v_member, v_fam_id, 'income', 10000.00, now());

  INSERT INTO public.loans (family_id, lender_id, borrower_id, amount, status)
  VALUES (v_fam_id, v_head, v_member, 300.00, 'accepted')
  RETURNING id INTO v_loan_id;

  SELECT COALESCE(SUM(CASE WHEN type = 'expense' THEN amount WHEN type = 'refund' THEN -amount ELSE 0 END), 0)
  INTO v_total_before
  FROM public.transactions WHERE family_id = v_fam_id AND deleted_at IS NULL;

  -- 1. Member with outstanding loan must be blocked from deleting account
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_member::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('role', 'authenticated', true);

  BEGIN
    PERFORM public.delete_my_account();
    RAISE EXCEPTION 'FAIL: member with open loan must be blocked';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM LIKE 'FAIL:%' THEN RAISE; END IF;
    IF SQLERRM NOT LIKE '%loans%' THEN RAISE EXCEPTION 'FAIL: unexpected error %', SQLERRM; END IF;
  END;

  -- Repay/close loan, then delete member
  UPDATE public.loans SET status = 'repaid' WHERE id = v_loan_id;
  v_res := public.delete_my_account();
  ASSERT (v_res->>'deleted')::boolean = true AND (v_res->>'anonymized')::boolean = true, 'FAIL: member deletion failed';

  -- Verify historical totals unchanged, profile anonymized, and active membership ended
  SELECT COALESCE(SUM(CASE WHEN type = 'expense' THEN amount WHEN type = 'refund' THEN -amount ELSE 0 END), 0)
  INTO v_total_after
  FROM public.transactions WHERE family_id = v_fam_id AND deleted_at IS NULL;
  ASSERT v_total_after = v_total_before, 'FAIL: historical family total changed after deletion';

  SELECT * INTO v_prof FROM public.profiles WHERE id = v_member;
  ASSERT v_prof.is_deleted = true AND v_prof.name = 'Deleted Member' AND v_prof.phone IS NULL, 'FAIL: profile not anonymized';

  ASSERT NOT EXISTS (
    SELECT 1 FROM public.family_members WHERE user_id = v_member AND left_at IS NULL
  ), 'FAIL: deleted member still has active membership';

  -- 2. Last remaining primary head can delete account cleanly
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_head::text, 'role', 'authenticated')::text, true);
  v_res := public.delete_my_account();
  ASSERT (v_res->>'deleted')::boolean = true, 'FAIL: last remaining primary head deletion failed';

  RAISE NOTICE 'PASS: All V2 Phase 1 Account Deletion SQL tests passed!';
END $$;

ROLLBACK;
