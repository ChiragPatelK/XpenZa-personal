-- Phase: Split an existing expense with family members
CREATE OR REPLACE FUNCTION public.split_existing_expense(
  p_transaction_id uuid,
  p_paid_by uuid,
  p_split_method text,
  p_shares jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_tx public.transactions%ROWTYPE;
  v_share jsonb;
  v_part_uid uuid;
  v_part_amt numeric(12,2);
  v_share_sum numeric(12,2) := 0;
  v_share_count int := 0;
  v_seen_users uuid[] := ARRAY[]::uuid[];
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;
  IF p_split_method NOT IN ('equal', 'custom') THEN
    RAISE EXCEPTION 'Invalid split_method';
  END IF;

  SELECT * INTO v_tx
  FROM public.transactions
  WHERE id = p_transaction_id AND deleted_at IS NULL
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Transaction not found';
  END IF;
  IF v_tx.user_id <> v_uid THEN
    RAISE EXCEPTION 'Only the owner can split this expense';
  END IF;
  IF v_tx.is_private THEN
    RAISE EXCEPTION 'Private expenses cannot be split with family members';
  END IF;
  IF v_tx.type <> 'expense' THEN
    RAISE EXCEPTION 'Only expenses can be split';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.family_members
    WHERE family_id = v_tx.family_id AND user_id = v_uid AND left_at IS NULL
  ) THEN
    RAISE EXCEPTION 'You are not an active member of this family';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.family_members
    WHERE family_id = v_tx.family_id AND user_id = p_paid_by AND left_at IS NULL
  ) THEN
    RAISE EXCEPTION 'Payer must be an active member of your family';
  END IF;

  IF p_shares IS NULL OR jsonb_typeof(p_shares) <> 'array' THEN
    RAISE EXCEPTION 'Shares array is required';
  END IF;

  FOR v_share IN SELECT * FROM jsonb_array_elements(p_shares) LOOP
    v_part_uid := (v_share ->> 'user_id')::uuid;
    v_part_amt := (v_share ->> 'share_amount')::numeric(12,2);

    IF v_part_uid IS NULL OR v_part_amt IS NULL OR v_part_amt <= 0 THEN
      RAISE EXCEPTION 'Every participant share must be greater than 0';
    END IF;
    IF v_part_uid = ANY(v_seen_users) THEN
      RAISE EXCEPTION 'Duplicate participant in split shares';
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM public.family_members
      WHERE family_id = v_tx.family_id AND user_id = v_part_uid AND left_at IS NULL
    ) THEN
      RAISE EXCEPTION 'All participants must be active members of your family';
    END IF;

    v_seen_users := array_append(v_seen_users, v_part_uid);
    v_share_sum := v_share_sum + v_part_amt;
    v_share_count := v_share_count + 1;
  END LOOP;

  IF v_share_count < 2 THEN
    RAISE EXCEPTION 'Select at least two participants for a shared expense';
  END IF;
  IF v_share_sum <> v_tx.amount THEN
    RAISE EXCEPTION 'Split shares total (₹%) must equal expense amount (₹%)', v_share_sum, v_tx.amount;
  END IF;

  UPDATE public.transactions
  SET paid_by = p_paid_by,
      split_method = p_split_method
  WHERE id = v_tx.id
  RETURNING * INTO v_tx;

  DELETE FROM public.transaction_shares WHERE transaction_id = v_tx.id;

  FOR v_share IN SELECT * FROM jsonb_array_elements(p_shares) LOOP
    INSERT INTO public.transaction_shares (transaction_id, family_id, user_id, share_amount)
    VALUES (
      v_tx.id,
      v_tx.family_id,
      (v_share ->> 'user_id')::uuid,
      (v_share ->> 'share_amount')::numeric(12,2)
    );
  END LOOP;

  RETURN jsonb_build_object('transaction', to_jsonb(v_tx));
END;
$$;

REVOKE ALL ON FUNCTION public.split_existing_expense(uuid, uuid, text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.split_existing_expense(uuid, uuid, text, jsonb) TO authenticated;
