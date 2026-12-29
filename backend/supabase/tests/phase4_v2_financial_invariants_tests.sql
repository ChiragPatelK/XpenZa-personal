-- XpenZa V2 Phase 4 SQL Verification Tests (rolls back all changes)
BEGIN;

DO $$
DECLARE
  v_head uuid := gen_random_uuid();
  v_member uuid := gen_random_uuid();
  v_fam_id uuid := gen_random_uuid();
  v_cat_id uuid;
  v_exp_id uuid;
  v_loan_id uuid;
  v_rep_cid uuid := gen_random_uuid();
  v_rep1 jsonb;
  v_rep2 jsonb;
BEGIN
  SELECT id INTO v_cat_id FROM public.categories WHERE family_id IS NULL LIMIT 1;

  INSERT INTO auth.users (id, email) VALUES (v_head, 'v2p4-head@xpenza.local'), (v_member, 'v2p4-mem@xpenza.local');
  INSERT INTO public.profiles (id, name) VALUES (v_head, 'Head4'), (v_member, 'Mem4')
  ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name;
  INSERT INTO public.families (id, name) VALUES (v_fam_id, 'V2 P4 Family');
  INSERT INTO public.family_members (family_id, user_id, role)
  VALUES (v_fam_id, v_head, 'primary_head'), (v_fam_id, v_member, 'member');

  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_head::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('role', 'authenticated', true);

  -- 1. Expense with ₹300 refund cannot be shrunk to ₹200
  INSERT INTO public.transactions (user_id, family_id, type, amount, occurred_at, category_id)
  VALUES (v_head, v_fam_id, 'expense', 500.00, now(), v_cat_id)
  RETURNING id INTO v_exp_id;

  PERFORM public.add_refund(gen_random_uuid(), v_exp_id, 300.00, now(), 'Refund');

  BEGIN
    UPDATE public.transactions SET amount = 200.00 WHERE id = v_exp_id;
    RAISE EXCEPTION 'FAIL: reducing expense below linked refunds should fail';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM LIKE 'FAIL:%' THEN RAISE; END IF;
    IF SQLERRM NOT LIKE '%below total linked refunds%' THEN RAISE EXCEPTION 'FAIL: unexpected error %', SQLERRM; END IF;
  END;

  -- 2. Idempotent loan repayment with p_client_id
  -- loans_insert RLS requires status = 'pending', then borrower accepts it
  INSERT INTO public.loans (family_id, lender_id, borrower_id, amount, status)
  VALUES (v_fam_id, v_head, v_member, 1000.00, 'pending')
  RETURNING id INTO v_loan_id;

  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_member::text, 'role', 'authenticated')::text, true);
  UPDATE public.loans SET status = 'accepted' WHERE id = v_loan_id;

  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_head::text, 'role', 'authenticated')::text, true);
  v_rep1 := public.record_loan_repayment(v_loan_id, 400.00, v_rep_cid);
  v_rep2 := public.record_loan_repayment(v_loan_id, 400.00, v_rep_cid);
  ASSERT (v_rep1->>'remaining_balance')::numeric = 600.00, 'FAIL: first repayment balance wrong';
  ASSERT (v_rep2->>'duplicate')::boolean = true AND (v_rep2->>'remaining_balance')::numeric = 600.00, 'FAIL: retry must be idempotent';

  RAISE NOTICE 'PASS: All V2 Phase 4 Financial Invariant SQL tests passed!';
END $$;

ROLLBACK;
