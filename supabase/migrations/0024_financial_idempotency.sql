-- XpenZa Final Stabilization Phase 3: End-to-End Financial Operation Idempotency

-- 1. Remove ambiguous 2-arg overload of record_loan_repayment from 0016
DROP FUNCTION IF EXISTS public.record_loan_repayment(uuid, numeric);

-- 2. Add client_id idempotency to loans & create_loan
ALTER TABLE public.loans
  ADD COLUMN IF NOT EXISTS client_id uuid UNIQUE;

DROP FUNCTION IF EXISTS public.create_loan(uuid, numeric, text, date);

CREATE OR REPLACE FUNCTION public.create_loan(
  p_borrower_id uuid,
  p_amount numeric(12,2),
  p_reason text DEFAULT NULL,
  p_due_date date DEFAULT NULL,
  p_client_id uuid DEFAULT NULL
)
RETURNS public.loans
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_family_id uuid;
  v_existing public.loans%ROWTYPE;
  v_loan public.loans%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;
  IF p_amount IS NULL OR p_amount <= 0 OR p_amount > 99999999.99 THEN
    RAISE EXCEPTION 'Loan amount must be between 0.01 and 99,999,999.99';
  END IF;
  IF p_borrower_id IS NULL OR p_borrower_id = v_uid THEN
    RAISE EXCEPTION 'Choose another family member as borrower';
  END IF;

  IF p_client_id IS NOT NULL THEN
    SELECT * INTO v_existing FROM public.loans WHERE client_id = p_client_id;
    IF FOUND THEN
      RETURN v_existing;
    END IF;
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

  INSERT INTO public.loans (family_id, lender_id, borrower_id, amount, reason, due_date, status, client_id)
  VALUES (
    v_family_id,
    v_uid,
    p_borrower_id,
    p_amount,
    NULLIF(trim(COALESCE(p_reason, '')), ''),
    p_due_date,
    'pending',
    p_client_id
  )
  RETURNING * INTO v_loan;

  INSERT INTO public.notifications (user_id, message)
  VALUES (p_borrower_id, 'Loan request of ₹' || trim(to_char(p_amount, 'FM999999990.00')) || ' awaiting your approval.');

  RETURN v_loan;
END;
$$;

REVOKE ALL ON FUNCTION public.create_loan(uuid, numeric, text, date, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_loan(uuid, numeric, text, date, uuid) TO authenticated;
