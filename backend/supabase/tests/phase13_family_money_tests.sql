-- Phase 13 SQL PASS/FAIL Verification Tests (rolls back all changes)
BEGIN;

DO $$
DECLARE
  v_head uuid := gen_random_uuid();
  v_member uuid := gen_random_uuid();
  v_fam_id uuid := gen_random_uuid();
  v_cat_id uuid;
  v_exp public.transactions%ROWTYPE;
  v_loan public.loans%ROWTYPE;
  v_rep jsonb;
  v_rem public.bill_reminders%ROWTYPE;
BEGIN
  SELECT id INTO v_cat_id FROM public.categories WHERE family_id IS NULL LIMIT 1;

  INSERT INTO auth.users (id, email) VALUES (v_head, 'p13-head@xpenza.local'), (v_member, 'p13-mem@xpenza.local');
  INSERT INTO public.profiles (id, name) VALUES (v_head, 'Head'), (v_member, 'Member')
  ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name;
  INSERT INTO public.families (id, name) VALUES (v_fam_id, 'P13 Family');
  INSERT INTO public.family_members (family_id, user_id, role)
  VALUES (v_fam_id, v_head, 'primary_head'), (v_fam_id, v_member, 'member');

  -- Act as Head
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_head::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('role', 'authenticated', true);

  -- 1. Income & Allowance
  PERFORM public.add_income(gen_random_uuid(), 50000.00, now(), 'Salary', 'Bank', false);
  PERFORM public.send_allowance(gen_random_uuid(), v_member, 2000.00, now(), 'Pocket money');
  ASSERT EXISTS (
    SELECT 1 FROM public.transfers t JOIN public.transactions tx ON tx.id = t.transaction_id
    WHERE tx.user_id = v_head AND t.recipient_id = v_member AND t.kind = 'allowance' AND tx.type = 'transfer'
  ), 'FAIL: allowance must be stored as transfer';

  -- 2. Refund cap: ₹500 expense -> ₹300 refund ok, another ₹300 refund must fail
  INSERT INTO public.transactions (user_id, family_id, type, amount, occurred_at, category_id)
  VALUES (v_head, v_fam_id, 'expense', 500.00, now(), v_cat_id)
  RETURNING * INTO v_exp;

  PERFORM public.add_refund(gen_random_uuid(), v_exp.id, 300.00, now(), 'Part refund');
  BEGIN
    PERFORM public.add_refund(gen_random_uuid(), v_exp.id, 300.00, now(), 'Over refund');
    RAISE EXCEPTION 'FAIL: refund exceeding expense amount should fail';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM NOT LIKE '%cannot exceed%' THEN RAISE; END IF;
  END;

  -- 3. Loan lifecycle: Head lends ₹1000 to Member; Head cannot accept own loan; Member accepts
  v_loan := public.create_loan(v_member, 1000.00, 'Books', (current_date + 7));
  BEGIN
    PERFORM public.respond_to_loan(v_loan.id, 'accepted');
    RAISE EXCEPTION 'FAIL: lender should not be allowed to accept own loan';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM NOT LIKE '%Only the borrower%' THEN RAISE; END IF;
  END;

  -- Switch to Member to accept & part repay
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_member::text, 'role', 'authenticated')::text, true);
  v_loan := public.respond_to_loan(v_loan.id, 'accepted');
  ASSERT v_loan.status = 'accepted', 'FAIL: borrower accept did not update status';

  v_rep := public.record_loan_repayment(v_loan.id, 400.00);
  ASSERT (v_rep->>'remaining_balance')::numeric = 600.00, 'FAIL: remaining balance should be 600';

  BEGIN
    PERFORM public.record_loan_repayment(v_loan.id, 700.00);
    RAISE EXCEPTION 'FAIL: overpayment should fail';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM NOT LIKE '%cannot exceed remaining balance%' THEN RAISE; END IF;
  END;

  v_rep := public.record_loan_repayment(v_loan.id, 600.00);
  ASSERT v_rep->>'status' = 'repaid', 'FAIL: full repayment should mark loan repaid';

  -- 4. Bill reminder advance
  INSERT INTO public.bill_reminders (user_id, name, amount, frequency, next_due)
  VALUES (v_member, 'WiFi', 799.00, 'monthly', '2026-12-28')
  RETURNING * INTO v_rem;
  v_rem := public.mark_bill_reminder_paid(v_rem.id);
  ASSERT v_rem.next_due = '2027-01-28'::date, 'FAIL: monthly reminder did not advance by 1 month';

  RAISE NOTICE 'PASS: All Phase 13 Family Money SQL tests passed!';
END $$;

ROLLBACK;
