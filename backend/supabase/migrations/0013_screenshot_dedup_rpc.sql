-- XpenZa Phase 10: Concurrency-Safe Screenshot Duplicate Detection & Merge/Keep-Both RPC

CREATE UNIQUE INDEX IF NOT EXISTS idx_captures_user_image_hash
  ON public.captures(user_id, fingerprint)
  WHERE fingerprint LIKE 'img:%';

CREATE OR REPLACE FUNCTION public.save_screenshot_capture(
  p_client_id uuid,
  p_amount numeric(12,2),
  p_category_id uuid,
  p_occurred_at timestamptz,
  p_payee text DEFAULT NULL,
  p_payment_method text DEFAULT 'UPI',
  p_reference_no text DEFAULT NULL,
  p_image_hash text DEFAULT NULL,
  p_is_private boolean DEFAULT false,
  p_resolution text DEFAULT 'auto',
  p_merge_target_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_family_id uuid;
  v_clean_ref text := NULLIF(upper(trim(COALESCE(p_reference_no, ''))), '');
  v_img_fp text := CASE WHEN NULLIF(trim(COALESCE(p_image_hash, '')), '') IS NOT NULL
                        THEN 'img:' || lower(trim(p_image_hash))
                        ELSE NULL END;
  v_existing_tx public.transactions%ROWTYPE;
  v_candidate record;
  v_new_tx_id uuid;
  v_cap_id uuid;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;
  IF p_amount IS NULL OR p_amount <= 0 THEN
    RAISE EXCEPTION 'Amount must be greater than 0';
  END IF;
  IF p_occurred_at IS NULL THEN
    RAISE EXCEPTION 'Date and time are required';
  END IF;

  -- Serialize concurrent screenshot saves for this user
  PERFORM pg_advisory_xact_lock(hashtext(v_uid::text || ':screenshot'));

  SELECT family_id INTO v_family_id
  FROM public.family_members
  WHERE user_id = v_uid AND left_at IS NULL
  LIMIT 1;

  IF v_family_id IS NULL THEN
    RAISE EXCEPTION 'Join or create a family first';
  END IF;

  IF p_category_id IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.categories
    WHERE id = p_category_id AND (family_id IS NULL OR family_id = v_family_id)
  ) THEN
    RAISE EXCEPTION 'Invalid category for your family';
  END IF;

  -- 0. Idempotent client_id check
  SELECT * INTO v_existing_tx FROM public.transactions WHERE client_id = p_client_id;
  IF FOUND THEN
    RETURN jsonb_build_object('outcome', 'duplicate', 'transaction_id', v_existing_tx.id);
  END IF;

  -- 1. Same image hash (even without a reference number) -> duplicate_image
  IF v_img_fp IS NOT NULL THEN
    SELECT c.transaction_id INTO v_new_tx_id
    FROM public.captures c
    JOIN public.transactions t ON t.id = c.transaction_id
    WHERE c.user_id = v_uid
      AND c.fingerprint = v_img_fp
      AND t.deleted_at IS NULL
    LIMIT 1;

    IF FOUND THEN
      RETURN jsonb_build_object('outcome', 'duplicate_image', 'transaction_id', v_new_tx_id);
    END IF;
  END IF;

  -- 2. Same reference number for same user & outgoing expense -> duplicate
  IF v_clean_ref IS NOT NULL THEN
    SELECT c.transaction_id INTO v_new_tx_id
    FROM public.captures c
    JOIN public.transactions t ON t.id = c.transaction_id
    WHERE c.user_id = v_uid
      AND upper(c.reference_no) = v_clean_ref
      AND t.type = 'expense'
      AND t.deleted_at IS NULL
    LIMIT 1;

    IF FOUND THEN
      RETURN jsonb_build_object('outcome', 'duplicate', 'transaction_id', v_new_tx_id);
    END IF;
  END IF;

  -- 3. Uncertain match check: same user, same amount, within 10 minutes
  --    NEVER match if both have different non-null reference numbers!
  IF p_resolution = 'auto' THEN
    SELECT t.id, t.note, t.occurred_at, c.reference_no AS existing_ref
    INTO v_candidate
    FROM public.transactions t
    LEFT JOIN public.captures c ON c.transaction_id = t.id
    WHERE t.user_id = v_uid
      AND t.family_id = v_family_id
      AND t.type = 'expense'
      AND t.deleted_at IS NULL
      AND t.amount = p_amount
      AND ABS(EXTRACT(EPOCH FROM (t.occurred_at - p_occurred_at))) <= 600
      AND (
        v_clean_ref IS NULL
        OR c.reference_no IS NULL
        OR upper(c.reference_no) = v_clean_ref
      )
    ORDER BY t.occurred_at DESC
    LIMIT 1;

    IF FOUND THEN
      RETURN jsonb_build_object(
        'outcome', 'needs_choice',
        'candidate_id', v_candidate.id,
        'candidate_note', v_candidate.note,
        'candidate_occurred_at', v_candidate.occurred_at
      );
    END IF;
  END IF;

  -- 4. Insert the new expense + screenshot capture
  INSERT INTO public.transactions (
    client_id, user_id, family_id, type, amount, occurred_at,
    category_id, payment_method, note, is_private, status
  )
  VALUES (
    COALESCE(p_client_id, gen_random_uuid()),
    v_uid,
    v_family_id,
    'expense',
    p_amount,
    p_occurred_at,
    p_category_id,
    NULLIF(trim(COALESCE(p_payment_method, '')), ''),
    NULLIF(trim(COALESCE(p_payee, '')), ''),
    COALESCE(p_is_private, false),
    CASE WHEN p_resolution = 'keep_both' THEN 'flagged' ELSE 'confirmed' END
  )
  RETURNING id INTO v_new_tx_id;

  INSERT INTO public.captures (user_id, transaction_id, channel, reference_no, fingerprint)
  VALUES (v_uid, v_new_tx_id, 'screenshot', v_clean_ref, v_img_fp)
  RETURNING id INTO v_cap_id;

  -- 5. If user chose Merge, atomically merge into target (so Split/Undo works!)
  IF p_resolution = 'merge' AND p_merge_target_id IS NOT NULL THEN
    PERFORM public.merge_transactions(p_merge_target_id, v_new_tx_id);
    RETURN jsonb_build_object(
      'outcome', 'merged',
      'transaction_id', p_merge_target_id,
      'merged_from_id', v_new_tx_id,
      'capture_id', v_cap_id
    );
  END IF;

  RETURN jsonb_build_object(
    'outcome', CASE WHEN p_resolution = 'keep_both' THEN 'kept_both' ELSE 'saved' END,
    'transaction_id', v_new_tx_id
  );
END;
$$;

REVOKE ALL ON FUNCTION public.save_screenshot_capture(uuid, numeric, uuid, timestamptz, text, text, text, text, boolean, text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_screenshot_capture(uuid, numeric, uuid, timestamptz, text, text, text, text, boolean, text, uuid) TO authenticated;
