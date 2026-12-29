-- XpenZa Phase 13: Family Money RPCs (Income, Allowance, Refunds, In-Family Lending, Bill Reminders)

-- 1. Record personal income
CREATE OR REPLACE FUNCTION public.add_income(
  p_client_id uuid,
  p_amount numeric(12,2),
  p_occurred_at timestamptz DEFAULT now(),
  p_note text DEFAULT NULL,
  p_payment_method text DEFAULT 'Bank',
  p_is_private boolean DEFAULT false
)
RETURNS public.transactions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_family_id uuid;
  v_existing public.transactions%ROWTYPE;
  v_saved public.transactions%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;
  IF p_amount IS NULL OR p_amount <= 0 THEN
    RAISE EXCEPTION 'Income amount must be greater than 0';
  END IF;

  SELECT family_id INTO v_family_id
  FROM public.family_members
  WHERE user_id = v_uid AND left_at IS NULL
  LIMIT 1;
  IF v_family_id IS NULL THEN
    RAISE EXCEPTION 'Join or create a family first';
  END IF;

  IF p_client_id IS NOT NULL THEN
    SELECT * INTO v_existing FROM public.transactions WHERE client_id = p_client_id;
    IF FOUND THEN
      RETURN v_existing;
    END IF;
  END IF;

  INSERT INTO public.transactions (
    client_id, user_id, family_id, type, amount, occurred_at,
    payment_method, note, is_private, status
  )
  VALUES (
    COALESCE(p_client_id, gen_random_uuid()),
    v_uid,
    v_family_id,
    'income',
    p_amount,
    COALESCE(p_occurred_at, now()),
    NULLIF(trim(COALESCE(p_payment_method, '')), ''),
    NULLIF(trim(COALESCE(p_note, '')), ''),
    COALESCE(p_is_private, false),
    'confirmed'
  )
  RETURNING * INTO v_saved;

  RETURN v_saved;
END;
$$;

-- 2. Send allowance to an active family member (transfer, not spending)
CREATE OR REPLACE FUNCTION public.send_allowance(
  p_client_id uuid,
  p_recipient_id uuid,
  p_amount numeric(12,2),
  p_occurred_at timestamptz DEFAULT now(),
  p_note text DEFAULT NULL
)
RETURNS public.transactions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_family_id uuid;
  v_existing public.transactions%ROWTYPE;
  v_saved public.transactions%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;
  IF p_amount IS NULL OR p_amount <= 0 THEN
    RAISE EXCEPTION 'Allowance amount must be greater than 0';
  END IF;
  IF p_recipient_id IS NULL OR p_recipient_id = v_uid THEN
    RAISE EXCEPTION 'Choose another family member as recipient';
  END IF;

  SELECT family_id INTO v_family_id
  FROM public.family_members
  WHERE user_id = v_uid AND left_at IS NULL
  LIMIT 1;
  IF v_family_id IS NULL THEN
    RAISE EXCEPTION 'Join or create a family first';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.family_members
    WHERE family_id = v_family_id AND user_id = p_recipient_id AND left_at IS NULL
  ) THEN
    RAISE EXCEPTION 'Recipient is not an active member of your family';
  END IF;

  IF p_client_id IS NOT NULL THEN
    SELECT * INTO v_existing FROM public.transactions WHERE client_id = p_client_id;
    IF FOUND THEN
      RETURN v_existing;
    END IF;
  END IF;

  INSERT INTO public.transactions (
    client_id, user_id, family_id, type, amount, occurred_at,
    payment_method, note, is_private, status
  )
  VALUES (
    COALESCE(p_client_id, gen_random_uuid()),
    v_uid,
    v_family_id,
    'transfer',
    p_amount,
    COALESCE(p_occurred_at, now()),
    'Transfer',
    COALESCE(NULLIF(trim(COALESCE(p_note, '')), ''), 'Family allowance'),
    false,
    'confirmed'
  )
  RETURNING * INTO v_saved;

  INSERT INTO public.transfers (transaction_id, recipient_id, kind)
  VALUES (v_saved.id, p_recipient_id, 'allowance');

  INSERT INTO public.notifications (user_id, message)
  VALUES (p_recipient_id, 'You received an allowance of ₹' || trim(to_char(p_amount, 'FM999999990.00')));

  RETURN v_saved;
END;
$$;

-- 3. Link a refund / cashback to an own expense (cannot exceed original expense)
CREATE OR REPLACE FUNCTION public.add_refund(
  p_client_id uuid,
  p_refund_of_id uuid,
  p_amount numeric(12,2),
  p_occurred_at timestamptz DEFAULT now(),
  p_note text DEFAULT NULL
)
RETURNS public.transactions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_expense public.transactions%ROWTYPE;
  v_existing public.transactions%ROWTYPE;
  v_refunded numeric(12,2);
  v_saved public.transactions%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;
  IF p_amount IS NULL OR p_amount <= 0 THEN
    RAISE EXCEPTION 'Refund amount must be greater than 0';
  END IF;
  IF p_refund_of_id IS NULL THEN
    RAISE EXCEPTION 'Target expense is required';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext(p_refund_of_id::text || ':refund'));

  IF p_client_id IS NOT NULL THEN
    SELECT * INTO v_existing FROM public.transactions WHERE client_id = p_client_id;
    IF FOUND THEN
      RETURN v_existing;
    END IF;
  END IF;

  SELECT * INTO v_expense
  FROM public.transactions
  WHERE id = p_refund_of_id
    AND user_id = v_uid
    AND type = 'expense'
    AND deleted_at IS NULL;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Expense not found or not owned by you';
  END IF;

  SELECT COALESCE(SUM(amount), 0) INTO v_refunded
  FROM public.transactions
  WHERE refund_of_id = p_refund_of_id
    AND type = 'refund'
    AND deleted_at IS NULL;

  IF v_refunded + p_amount > v_expense.amount THEN
    RAISE EXCEPTION 'Total refunds cannot exceed the original expense amount';
  END IF;

  INSERT INTO public.transactions (
    client_id, user_id, family_id, type, amount, occurred_at,
    category_id, payment_method, note, is_private, status, refund_of_id
  )
  VALUES (
    COALESCE(p_client_id, gen_random_uuid()),
    v_uid,
    v_expense.family_id,
    'refund',
    p_amount,
    COALESCE(p_occurred_at, now()),
    v_expense.category_id,
    v_expense.payment_method,
    COALESCE(NULLIF(trim(COALESCE(p_note, '')), ''), 'Refund'),
    v_expense.is_private,
    'confirmed',
    p_refund_of_id
  )
  RETURNING * INTO v_saved;

  RETURN v_saved;
END;
$$;

-- 4. Create an in-family loan (never counted as spending or income)
CREATE OR REPLACE FUNCTION public.create_loan(
  p_borrower_id uuid,
  p_amount numeric(12,2),
  p_reason text DEFAULT NULL,
  p_due_date date DEFAULT NULL
)
RETURNS public.loans
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_family_id uuid;
  v_loan public.loans%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;
  IF p_amount IS NULL OR p_amount <= 0 THEN
    RAISE EXCEPTION 'Loan amount must be greater than 0';
  END IF;
  IF p_borrower_id IS NULL OR p_borrower_id = v_uid THEN
    RAISE EXCEPTION 'Choose another family member as borrower';
  END IF;

  SELECT family_id INTO v_family_id
  FROM public.family_members
  WHERE user_id = v_uid AND left_at IS NULL
  LIMIT 1;
  IF v_family_id IS NULL THEN
    RAISE EXCEPTION 'Join or create a family first';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.family_members
    WHERE family_id = v_family_id AND user_id = p_borrower_id AND left_at IS NULL
  ) THEN
    RAISE EXCEPTION 'Borrower must be an active member of your family';
  END IF;

  INSERT INTO public.loans (family_id, lender_id, borrower_id, amount, reason, due_date, status)
  VALUES (
    v_family_id,
    v_uid,
    p_borrower_id,
    p_amount,
    NULLIF(trim(COALESCE(p_reason, '')), ''),
    p_due_date,
    'pending'
  )
  RETURNING * INTO v_loan;

  INSERT INTO public.notifications (user_id, message)
  VALUES (p_borrower_id, 'Loan request of ₹' || trim(to_char(p_amount, 'FM999999990.00')) || ' awaiting your approval.');

  RETURN v_loan;
END;
$$;

-- 5. Borrower accepts or rejects a pending loan
CREATE OR REPLACE FUNCTION public.respond_to_loan(
  p_loan_id uuid,
  p_decision text
)
RETURNS public.loans
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_loan public.loans%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;
  IF p_decision NOT IN ('accepted', 'rejected') THEN
    RAISE EXCEPTION 'Invalid decision';
  END IF;

  SELECT * INTO v_loan FROM public.loans WHERE id = p_loan_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Loan not found';
  END IF;
  IF v_loan.borrower_id <> v_uid THEN
    RAISE EXCEPTION 'Only the borrower can accept or reject this loan';
  END IF;
  IF v_loan.status <> 'pending' THEN
    RAISE EXCEPTION 'Loan is no longer pending';
  END IF;

  UPDATE public.loans
  SET status = p_decision
  WHERE id = p_loan_id
  RETURNING * INTO v_loan;

  RETURN v_loan;
END;
$$;

-- 6. Record a partial or full loan repayment (never exceeds remaining balance)
CREATE OR REPLACE FUNCTION public.record_loan_repayment(
  p_loan_id uuid,
  p_amount numeric(12,2)
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_loan public.loans%ROWTYPE;
  v_paid numeric(12,2);
  v_new_paid numeric(12,2);
  v_rep public.loan_repayments%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;
  IF p_amount IS NULL OR p_amount <= 0 THEN
    RAISE EXCEPTION 'Repayment amount must be greater than 0';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext(p_loan_id::text || ':repay'));

  SELECT * INTO v_loan FROM public.loans WHERE id = p_loan_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Loan not found';
  END IF;
  IF v_loan.lender_id <> v_uid AND v_loan.borrower_id <> v_uid THEN
    RAISE EXCEPTION 'Only lender or borrower can record a repayment';
  END IF;
  IF v_loan.status <> 'accepted' THEN
    RAISE EXCEPTION 'Repayments can only be recorded on accepted loans';
  END IF;

  SELECT COALESCE(SUM(amount), 0) INTO v_paid
  FROM public.loan_repayments
  WHERE loan_id = p_loan_id;

  IF v_paid + p_amount > v_loan.amount THEN
    RAISE EXCEPTION 'Repayment cannot exceed remaining balance';
  END IF;

  INSERT INTO public.loan_repayments (loan_id, amount)
  VALUES (p_loan_id, p_amount)
  RETURNING * INTO v_rep;

  v_new_paid := v_paid + p_amount;
  IF v_new_paid = v_loan.amount THEN
    UPDATE public.loans SET status = 'repaid' WHERE id = p_loan_id;
  END IF;

  RETURN jsonb_build_object(
    'repayment_id', v_rep.id,
    'paid_total', v_new_paid,
    'remaining_balance', v_loan.amount - v_new_paid,
    'status', CASE WHEN v_new_paid = v_loan.amount THEN 'repaid' ELSE 'accepted' END
  );
END;
$$;

-- 7. Lender sends a reminder notification to borrower
CREATE OR REPLACE FUNCTION public.remind_loan_borrower(p_loan_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_loan public.loans%ROWTYPE;
  v_paid numeric(12,2);
  v_rem numeric(12,2);
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;
  SELECT * INTO v_loan FROM public.loans WHERE id = p_loan_id;
  IF NOT FOUND OR v_loan.lender_id <> v_uid THEN
    RAISE EXCEPTION 'Only the lender can send a reminder';
  END IF;
  IF v_loan.status NOT IN ('pending', 'accepted') THEN
    RAISE EXCEPTION 'Loan is already closed';
  END IF;

  SELECT COALESCE(SUM(amount), 0) INTO v_paid FROM public.loan_repayments WHERE loan_id = p_loan_id;
  v_rem := v_loan.amount - v_paid;

  INSERT INTO public.notifications (user_id, message)
  VALUES (
    v_loan.borrower_id,
    'Reminder: ₹' || trim(to_char(v_rem, 'FM999999990.00')) || ' pending on loan' ||
    CASE WHEN v_loan.reason IS NOT NULL THEN ' (' || v_loan.reason || ')' ELSE '' END
  );
END;
$$;

-- 8. Advance personal bill reminder to next due date
CREATE OR REPLACE FUNCTION public.mark_bill_reminder_paid(p_reminder_id uuid)
RETURNS public.bill_reminders
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_rem public.bill_reminders%ROWTYPE;
  v_next date;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  SELECT * INTO v_rem
  FROM public.bill_reminders
  WHERE id = p_reminder_id AND user_id = v_uid;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Bill reminder not found';
  END IF;

  v_next := CASE v_rem.frequency
    WHEN 'weekly' THEN (v_rem.next_due + interval '7 days')::date
    WHEN 'monthly' THEN (v_rem.next_due + interval '1 month')::date
    ELSE (v_rem.next_due + interval '1 year')::date
  END;

  UPDATE public.bill_reminders
  SET next_due = v_next
  WHERE id = p_reminder_id
  RETURNING * INTO v_rem;

  RETURN v_rem;
END;
$$;

REVOKE ALL ON FUNCTION public.add_income(uuid, numeric, timestamptz, text, text, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.add_income(uuid, numeric, timestamptz, text, text, boolean) TO authenticated;
REVOKE ALL ON FUNCTION public.send_allowance(uuid, uuid, numeric, timestamptz, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.send_allowance(uuid, uuid, numeric, timestamptz, text) TO authenticated;
REVOKE ALL ON FUNCTION public.add_refund(uuid, uuid, numeric, timestamptz, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.add_refund(uuid, uuid, numeric, timestamptz, text) TO authenticated;
REVOKE ALL ON FUNCTION public.create_loan(uuid, numeric, text, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_loan(uuid, numeric, text, date) TO authenticated;
REVOKE ALL ON FUNCTION public.respond_to_loan(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.respond_to_loan(uuid, text) TO authenticated;
REVOKE ALL ON FUNCTION public.record_loan_repayment(uuid, numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_loan_repayment(uuid, numeric) TO authenticated;
REVOKE ALL ON FUNCTION public.remind_loan_borrower(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.remind_loan_borrower(uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.mark_bill_reminder_paid(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mark_bill_reminder_paid(uuid) TO authenticated;
