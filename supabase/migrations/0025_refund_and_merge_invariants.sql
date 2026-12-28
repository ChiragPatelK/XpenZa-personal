-- XpenZa Final Stabilization Phase 4: Complete Refund & Merge/Split Invariants

ALTER TABLE public.transactions
  ADD COLUMN IF NOT EXISTS original_refund_of_id uuid REFERENCES public.transactions(id) ON DELETE SET NULL;

-- 1. Enforce complete refund invariants on insert/update/restore/soft-delete
CREATE OR REPLACE FUNCTION public.enforce_transaction_refund_invariants()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  v_parent public.transactions%ROWTYPE;
  v_other_refunds numeric(12,2);
  v_active_refunds numeric(12,2);
BEGIN
  -- A. Expense being edited or soft-deleted
  IF NEW.type = 'expense' THEN
    IF TG_OP = 'UPDATE' AND OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL AND NEW.merged_into_id IS NULL THEN
      SELECT COALESCE(SUM(amount), 0) INTO v_active_refunds
      FROM public.transactions
      WHERE refund_of_id = NEW.id
        AND type = 'refund'
        AND deleted_at IS NULL;
      IF v_active_refunds > 0 THEN
        RAISE EXCEPTION 'Delete or unlink active refunds before deleting this expense';
      END IF;
    END IF;

    IF NEW.deleted_at IS NULL THEN
      SELECT COALESCE(SUM(amount), 0) INTO v_active_refunds
      FROM public.transactions
      WHERE refund_of_id = NEW.id
        AND type = 'refund'
        AND deleted_at IS NULL;
      IF NEW.amount < v_active_refunds THEN
        RAISE EXCEPTION 'Expense amount (₹%) cannot be reduced below total linked refunds (₹%)', NEW.amount, v_active_refunds;
      END IF;
    END IF;
  END IF;

  -- B. Refund being created, edited, or restored
  IF NEW.type = 'refund' AND NEW.deleted_at IS NULL AND NEW.refund_of_id IS NOT NULL THEN
    SELECT * INTO v_parent
    FROM public.transactions
    WHERE id = NEW.refund_of_id
    FOR UPDATE;

    IF NOT FOUND OR v_parent.deleted_at IS NOT NULL THEN
      RAISE EXCEPTION 'Refund must reference an active original expense';
    END IF;
    IF v_parent.type <> 'expense' OR v_parent.family_id <> NEW.family_id THEN
      RAISE EXCEPTION 'Refund target must be an expense in the same family';
    END IF;
    IF v_parent.status = 'flagged' THEN
      RAISE EXCEPTION 'Approve the flagged expense before linking a refund';
    END IF;

    SELECT COALESCE(SUM(amount), 0) INTO v_other_refunds
    FROM public.transactions
    WHERE refund_of_id = NEW.refund_of_id
      AND type = 'refund'
      AND deleted_at IS NULL
      AND id <> NEW.id;

    IF v_other_refunds + NEW.amount > v_parent.amount THEN
      RAISE EXCEPTION 'Total refunds (₹%) cannot exceed original expense (₹%)', (v_other_refunds + NEW.amount), v_parent.amount;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_check_expense_refund_invariant ON public.transactions;
DROP TRIGGER IF EXISTS trg_enforce_transaction_refund_invariants ON public.transactions;
CREATE TRIGGER trg_enforce_transaction_refund_invariants
  BEFORE INSERT OR UPDATE ON public.transactions
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_transaction_refund_invariants();

-- 2. Atomic, locked, reversible merge_transactions preserving original_refund_of_id
CREATE OR REPLACE FUNCTION public.merge_transactions(
  p_keep_id uuid,
  p_merge_id uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_keep public.transactions%ROWTYPE;
  v_merge public.transactions%ROWTYPE;
  v_first uuid;
  v_second uuid;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;
  IF p_keep_id = p_merge_id THEN
    RAISE EXCEPTION 'Cannot merge a transaction with itself';
  END IF;

  -- Deterministic lock order to prevent deadlocks
  v_first := LEAST(p_keep_id, p_merge_id);
  v_second := GREATEST(p_keep_id, p_merge_id);
  PERFORM 1 FROM public.transactions WHERE id = v_first FOR UPDATE;
  PERFORM 1 FROM public.transactions WHERE id = v_second FOR UPDATE;

  SELECT * INTO v_keep FROM public.transactions WHERE id = p_keep_id AND deleted_at IS NULL;
  IF NOT FOUND OR v_keep.user_id <> v_uid THEN
    RAISE EXCEPTION 'Only the owner can merge this transaction';
  END IF;

  SELECT * INTO v_merge FROM public.transactions WHERE id = p_merge_id AND deleted_at IS NULL;
  IF NOT FOUND OR v_merge.user_id <> v_uid THEN
    RAISE EXCEPTION 'Only the owner can merge this transaction';
  END IF;

  IF v_keep.family_id <> v_merge.family_id OR v_keep.type <> v_merge.type THEN
    RAISE EXCEPTION 'Transactions must belong to the same family and type to merge';
  END IF;
  IF v_merge.merged_into_id IS NOT NULL THEN
    RAISE EXCEPTION 'Transaction is already merged';
  END IF;

  UPDATE public.captures
  SET original_transaction_id = COALESCE(original_transaction_id, transaction_id),
      transaction_id = p_keep_id
  WHERE transaction_id = p_merge_id AND user_id = v_uid;

  UPDATE public.bill_items
  SET original_transaction_id = COALESCE(original_transaction_id, transaction_id),
      transaction_id = p_keep_id
  WHERE transaction_id = p_merge_id;

  -- Move linked refunds and remember original parent for split_transaction
  UPDATE public.transactions
  SET original_refund_of_id = COALESCE(original_refund_of_id, refund_of_id),
      refund_of_id = p_keep_id
  WHERE refund_of_id = p_merge_id AND user_id = v_uid AND deleted_at IS NULL;

  UPDATE public.transactions
  SET deleted_at = now(),
      merged_into_id = p_keep_id
  WHERE id = p_merge_id AND user_id = v_uid;
END;
$$;

-- 3. Atomic, locked, reversible split_transaction restoring captures, bill_items, AND linked refunds
CREATE OR REPLACE FUNCTION public.split_transaction(
  p_keep_id uuid,
  p_capture_id uuid
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_keep public.transactions%ROWTYPE;
  v_cap public.captures%ROWTYPE;
  v_restore_id uuid;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  SELECT * INTO v_keep FROM public.transactions WHERE id = p_keep_id AND deleted_at IS NULL FOR UPDATE;
  IF NOT FOUND OR v_keep.user_id <> v_uid THEN
    RAISE EXCEPTION 'Only the owner can split this transaction';
  END IF;

  SELECT * INTO v_cap
  FROM public.captures
  WHERE id = p_capture_id AND transaction_id = p_keep_id AND user_id = v_uid;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Capture not found on this transaction';
  END IF;

  v_restore_id := v_cap.original_transaction_id;
  IF v_restore_id IS NULL OR v_restore_id = p_keep_id THEN
    RAISE EXCEPTION 'This capture cannot be split';
  END IF;

  UPDATE public.transactions
  SET deleted_at = NULL,
      merged_into_id = NULL
  WHERE id = v_restore_id
    AND user_id = v_uid
    AND merged_into_id = p_keep_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Original merged transaction could not be restored';
  END IF;

  UPDATE public.captures
  SET transaction_id = v_restore_id
  WHERE transaction_id = p_keep_id
    AND original_transaction_id = v_restore_id
    AND user_id = v_uid;

  UPDATE public.bill_items
  SET transaction_id = v_restore_id
  WHERE transaction_id = p_keep_id
    AND original_transaction_id = v_restore_id;

  UPDATE public.transactions
  SET refund_of_id = v_restore_id
  WHERE refund_of_id = p_keep_id
    AND original_refund_of_id = v_restore_id
    AND user_id = v_uid;

  RETURN v_restore_id;
END;
$$;
