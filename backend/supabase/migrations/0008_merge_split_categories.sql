-- XpenZa Phase 6: Atomic Reversible Merge/Split & Custom Family Categories

ALTER TABLE public.transactions
  ADD COLUMN IF NOT EXISTS merged_into_id uuid REFERENCES public.transactions(id) ON DELETE SET NULL;

ALTER TABLE public.captures
  ADD COLUMN IF NOT EXISTS original_transaction_id uuid REFERENCES public.transactions(id) ON DELETE SET NULL;

ALTER TABLE public.bill_items
  ADD COLUMN IF NOT EXISTS original_transaction_id uuid REFERENCES public.transactions(id) ON DELETE SET NULL;

-- 1. Atomic, reversible merge: moves captures, bill_items, and linked refunds to kept tx, soft-deletes merged tx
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
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;
  IF p_keep_id = p_merge_id THEN
    RAISE EXCEPTION 'Cannot merge a transaction with itself';
  END IF;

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

  UPDATE public.captures
  SET original_transaction_id = COALESCE(original_transaction_id, transaction_id),
      transaction_id = p_keep_id
  WHERE transaction_id = p_merge_id AND user_id = v_uid;

  UPDATE public.bill_items
  SET original_transaction_id = COALESCE(original_transaction_id, transaction_id),
      transaction_id = p_keep_id
  WHERE transaction_id = p_merge_id;

  UPDATE public.transactions
  SET refund_of_id = p_keep_id
  WHERE refund_of_id = p_merge_id AND user_id = v_uid;

  UPDATE public.transactions
  SET deleted_at = now(),
      merged_into_id = p_keep_id
  WHERE id = p_merge_id AND user_id = v_uid;
END;
$$;

-- 2. Atomic, reversible split: restores original merged transaction and moves its capture/bill_items back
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

  SELECT * INTO v_keep FROM public.transactions WHERE id = p_keep_id AND deleted_at IS NULL;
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

  -- Restore original merged transaction
  UPDATE public.transactions
  SET deleted_at = NULL,
      merged_into_id = NULL
  WHERE id = v_restore_id
    AND user_id = v_uid
    AND merged_into_id = p_keep_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Original merged transaction could not be restored';
  END IF;

  -- Move captures and bill items belonging to that original transaction back
  UPDATE public.captures
  SET transaction_id = v_restore_id
  WHERE transaction_id = p_keep_id
    AND original_transaction_id = v_restore_id
    AND user_id = v_uid;

  UPDATE public.bill_items
  SET transaction_id = v_restore_id
  WHERE transaction_id = p_keep_id
    AND original_transaction_id = v_restore_id;

  RETURN v_restore_id;
END;
$$;

-- 3. Create custom family category
CREATE OR REPLACE FUNCTION public.create_custom_category(p_name text)
RETURNS public.categories
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_family_id uuid;
  v_clean text := trim(COALESCE(p_name, ''));
  v_cat public.categories%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;
  IF v_clean = '' THEN
    RAISE EXCEPTION 'Category name is required';
  END IF;

  SELECT family_id INTO v_family_id
  FROM public.family_members
  WHERE user_id = v_uid AND left_at IS NULL
  LIMIT 1;

  IF v_family_id IS NULL THEN
    RAISE EXCEPTION 'Join or create a family first';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.categories
    WHERE (family_id IS NULL OR family_id = v_family_id)
      AND lower(name) = lower(v_clean)
  ) THEN
    RAISE EXCEPTION 'Category already exists';
  END IF;

  INSERT INTO public.categories (family_id, name)
  VALUES (v_family_id, v_clean)
  RETURNING * INTO v_cat;

  RETURN v_cat;
END;
$$;

REVOKE ALL ON FUNCTION public.merge_transactions(uuid, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.split_transaction(uuid, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.create_custom_category(text) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.merge_transactions(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.split_transaction(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.create_custom_category(text) TO authenticated;
