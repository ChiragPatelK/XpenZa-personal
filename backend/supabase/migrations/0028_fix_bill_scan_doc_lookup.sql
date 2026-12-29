-- XpenZa V2 Corrective Migration: Fix max(uuid) in save_bill_scan()

CREATE OR REPLACE FUNCTION public.save_bill_scan(
  p_batch_client_id uuid,
  p_document_path text,
  p_occurred_at timestamptz,
  p_bill_total numeric(12,2),
  p_computed_total numeric(12,2),
  p_is_private boolean,
  p_fingerprint text,
  p_groups jsonb,
  p_items jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_family_id uuid;
  v_doc_id uuid;
  v_status text;
  v_sum_groups numeric(12,2) := 0;
  v_group jsonb;
  v_idx int := 0;
  v_client_id uuid;
  v_first_cid uuid;
  v_existing_tx_ids uuid[];
  v_existing_doc_id uuid;
  v_existing_status text;
  v_cat_id uuid;
  v_grp_amt numeric(12,2);
  v_grp_note text;
  v_tx_id uuid;
  v_tx_ids uuid[] := ARRAY[]::uuid[];
  v_cat_to_tx jsonb := '{}'::jsonb;
  v_item jsonb;
  v_item_cat_id uuid;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  IF p_batch_client_id IS NOT NULL THEN
    PERFORM pg_advisory_xact_lock(hashtext('bill:' || p_batch_client_id::text));
    v_first_cid := md5(p_batch_client_id::text || ':1')::uuid;
    SELECT status INTO v_existing_status FROM public.transactions WHERE client_id = v_first_cid;
    IF FOUND THEN
      SELECT array_agg(t.id ORDER BY t.created_at)
      INTO v_existing_tx_ids
      FROM public.transactions t
      WHERE t.user_id = v_uid
        AND t.client_id IN (
          SELECT md5(p_batch_client_id::text || ':' || gs::text)::uuid
          FROM generate_series(1, GREATEST(1, COALESCE(jsonb_array_length(p_groups), 1))) gs
        );

      SELECT c.document_id
      INTO v_existing_doc_id
      FROM public.captures c
      WHERE c.transaction_id = ANY(v_existing_tx_ids)
        AND c.document_id IS NOT NULL
      ORDER BY c.created_at ASC
      LIMIT 1;

      RETURN jsonb_build_object(
        'status', v_existing_status,
        'transaction_ids', COALESCE(to_jsonb(v_existing_tx_ids), '[]'::jsonb),
        'document_id', v_existing_doc_id,
        'duplicate', true
      );
    END IF;
  END IF;

  SELECT family_id INTO v_family_id
  FROM public.family_members
  WHERE user_id = v_uid AND left_at IS NULL
  LIMIT 1;

  IF v_family_id IS NULL THEN
    RAISE EXCEPTION 'Join or create a family first';
  END IF;

  IF p_groups IS NULL OR jsonb_typeof(p_groups) <> 'array' OR jsonb_array_length(p_groups) = 0 THEN
    RAISE EXCEPTION 'At least one category group is required';
  END IF;

  FOR v_group IN SELECT * FROM jsonb_array_elements(p_groups) LOOP
    v_grp_amt := (v_group ->> 'amount')::numeric(12,2);
    v_cat_id := (v_group ->> 'category_id')::uuid;

    IF v_grp_amt IS NULL OR v_grp_amt <= 0 THEN
      RAISE EXCEPTION 'Every category group amount must be greater than 0';
    END IF;

    IF NOT EXISTS (
      SELECT 1 FROM public.categories
      WHERE id = v_cat_id AND (family_id IS NULL OR family_id = v_family_id)
    ) THEN
      RAISE EXCEPTION 'Invalid category for your family';
    END IF;

    v_sum_groups := v_sum_groups + v_grp_amt;
  END LOOP;

  IF p_computed_total IS NULL OR ABS(v_sum_groups - p_computed_total) > 0.01 THEN
    RAISE EXCEPTION 'Category totals (%) do not match computed bill total (%)', v_sum_groups, p_computed_total;
  END IF;

  v_status := CASE
    WHEN p_bill_total IS NULL OR ABS(p_bill_total - v_sum_groups) > 0.01 THEN 'flagged'
    ELSE 'confirmed'
  END;

  IF NULLIF(trim(COALESCE(p_document_path, '')), '') IS NOT NULL THEN
    SELECT id INTO v_doc_id
    FROM public.documents
    WHERE user_id = v_uid AND file_path = trim(p_document_path)
    LIMIT 1;

    IF NOT FOUND THEN
      INSERT INTO public.documents (user_id, type, file_path)
      VALUES (v_uid, 'receipt', trim(p_document_path))
      RETURNING id INTO v_doc_id;
    END IF;
  END IF;

  FOR v_group IN SELECT * FROM jsonb_array_elements(p_groups) LOOP
    v_idx := v_idx + 1;
    v_cat_id := (v_group ->> 'category_id')::uuid;
    v_grp_amt := (v_group ->> 'amount')::numeric(12,2);
    v_grp_note := NULLIF(trim(COALESCE(v_group ->> 'note', '')), '');
    v_client_id := md5(p_batch_client_id::text || ':' || v_idx::text)::uuid;

    SELECT id INTO v_tx_id FROM public.transactions WHERE client_id = v_client_id;
    IF NOT FOUND THEN
      INSERT INTO public.transactions (
        client_id, user_id, family_id, type, amount, occurred_at,
        category_id, note, is_private, status
      )
      VALUES (
        v_client_id, v_uid, v_family_id, 'expense', v_grp_amt, COALESCE(p_occurred_at, now()),
        v_cat_id, v_grp_note, COALESCE(p_is_private, false), v_status
      )
      RETURNING id INTO v_tx_id;

      INSERT INTO public.captures (user_id, transaction_id, document_id, channel, fingerprint)
      VALUES (v_uid, v_tx_id, v_doc_id, 'bill_scan', NULLIF(trim(COALESCE(p_fingerprint, '')), ''));
    END IF;

    v_tx_ids := array_append(v_tx_ids, v_tx_id);
    v_cat_to_tx := jsonb_set(v_cat_to_tx, ARRAY[v_cat_id::text], to_jsonb(v_tx_id::text));
  END LOOP;

  IF v_doc_id IS NOT NULL AND p_items IS NOT NULL AND jsonb_typeof(p_items) = 'array' THEN
    IF NOT EXISTS (SELECT 1 FROM public.bill_items WHERE document_id = v_doc_id) THEN
      FOR v_item IN SELECT * FROM jsonb_array_elements(p_items) LOOP
        v_item_cat_id := (v_item ->> 'category_id')::uuid;
        INSERT INTO public.bill_items (document_id, transaction_id, name, amount)
        VALUES (
          v_doc_id,
          (v_cat_to_tx ->> v_item_cat_id::text)::uuid,
          COALESCE(NULLIF(trim(v_item ->> 'name'), ''), 'Item'),
          GREATEST(0, COALESCE((v_item ->> 'amount')::numeric(12,2), 0))
        );
      END LOOP;
    END IF;
  END IF;

  RETURN jsonb_build_object('status', v_status, 'transaction_ids', to_jsonb(v_tx_ids), 'document_id', v_doc_id);
END;
$$;
