-- XpenZa V2 Phase 4: Financial Invariants (Loan Repayment Idempotency & Expense-Refund Guard)

ALTER TABLE public.loan_repayments
  ADD COLUMN IF NOT EXISTS client_id uuid UNIQUE;

-- Replace record_loan_repayment with p_client_id idempotency (backward compatible default NULL)
CREATE OR REPLACE FUNCTION public.record_loan_repayment(
  p_loan_id uuid,
  p_amount numeric(12,2),
  p_client_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_loan public.loans%ROWTYPE;
  v_existing public.loan_repayments%ROWTYPE;
  v_paid numeric(12,2);
  v_new_paid numeric(12,2);
  v_rep public.loan_repayments%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;
  IF p_amount IS NULL OR p_amount <= 0 OR p_amount > 99999999.99 THEN
    RAISE EXCEPTION 'Repayment amount must be between 0.01 and 99,999,999.99';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext(p_loan_id::text || ':repay'));

  SELECT * INTO v_loan FROM public.loans WHERE id = p_loan_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Loan not found';
  END IF;
  IF v_loan.lender_id <> v_uid AND v_loan.borrower_id <> v_uid THEN
    RAISE EXCEPTION 'Only lender or borrower can record a repayment';
  END IF;

  -- Idempotent client_id check
  IF p_client_id IS NOT NULL THEN
    SELECT * INTO v_existing FROM public.loan_repayments WHERE client_id = p_client_id;
    IF FOUND THEN
      SELECT COALESCE(SUM(amount), 0) INTO v_paid FROM public.loan_repayments WHERE loan_id = p_loan_id;
      RETURN jsonb_build_object(
        'repayment_id', v_existing.id,
        'paid_total', v_paid,
        'remaining_balance', v_loan.amount - v_paid,
        'status', v_loan.status,
        'duplicate', true
      );
    END IF;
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

  INSERT INTO public.loan_repayments (loan_id, amount, client_id)
  VALUES (p_loan_id, p_amount, p_client_id)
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

-- Prevent reducing an expense amount below its existing active linked refunds
CREATE OR REPLACE FUNCTION public.check_expense_refund_invariant()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  v_refunded numeric(12,2);
BEGIN
  IF NEW.type = 'expense' AND NEW.deleted_at IS NULL AND NEW.amount < OLD.amount THEN
    SELECT COALESCE(SUM(amount), 0) INTO v_refunded
    FROM public.transactions
    WHERE refund_of_id = NEW.id
      AND type = 'refund'
      AND deleted_at IS NULL;

    IF NEW.amount < v_refunded THEN
      RAISE EXCEPTION 'Cannot reduce expense below total linked refunds (₹%)', v_refunded;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_check_expense_refund_invariant ON public.transactions;
CREATE TRIGGER trg_check_expense_refund_invariant
  BEFORE UPDATE OF amount ON public.transactions
  FOR EACH ROW EXECUTE FUNCTION public.check_expense_refund_invariant();

REVOKE ALL ON FUNCTION public.record_loan_repayment(uuid, numeric, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_loan_repayment(uuid, numeric, uuid) TO authenticated;
