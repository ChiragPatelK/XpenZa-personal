-- XpenZa Phase 12: One-to-One Statement Matching & Atomic Import RPC

CREATE UNIQUE INDEX IF NOT EXISTS idx_captures_user_stmt_fp
  ON public.captures(user_id, fingerprint)
  WHERE fingerprint LIKE 'stmt:%';

-- 1. Match parsed statement rows one-to-one against existing transactions/captures
CREATE OR REPLACE FUNCTION public.match_statement_rows(p_rows jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_family_id uuid;
  v_row jsonb;
  v_claimed uuid[] := '{}';
  v_results jsonb := '[]'::jsonb;
  v_fp text;
  v_ref text;
  v_amt numeric(12,2);
  v_dir text;
  v_occ timestamptz;
  v_kind text;
  v_match record;
  v_existing_cap uuid;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  SELECT family_id INTO v_family_id
  FROM public.family_members
  WHERE user_id = v_uid AND left_at IS NULL
  LIMIT 1;

  IF v_family_id IS NULL THEN
    RAISE EXCEPTION 'Join or create a family first';
  END IF;

  IF jsonb_typeof(p_rows) <> 'array' THEN
    RAISE EXCEPTION 'p_rows must be a JSON array';
  END IF;

  FOR v_row IN SELECT * FROM jsonb_array_elements(p_rows)
  LOOP
    v_fp := NULLIF(lower(trim(COALESCE(v_row->>'fingerprint', ''))), '');
    v_ref := NULLIF(upper(trim(COALESCE(v_row->>'referenceNo', ''))), '');
    v_amt := (v_row->>'amount')::numeric(12,2);
    v_dir := COALESCE(v_row->>'direction', 'debit');
    v_occ := (v_row->>'occurredAtIso')::timestamptz;
    v_kind := COALESCE(v_row->>'rowKind', 'expense');

    -- A. Cross-statement / CSV-vs-PDF fingerprint check
    IF v_fp IS NOT NULL THEN
      SELECT c.transaction_id INTO v_existing_cap
      FROM public.captures c
      LEFT JOIN public.transactions t ON t.id = c.transaction_id
      WHERE c.user_id = v_uid
        AND c.fingerprint = v_fp
        AND (c.transaction_id IS NULL OR t.deleted_at IS NULL)
      LIMIT 1;

      IF FOUND THEN
        v_results := v_results || jsonb_build_object(
          'fingerprint', v_fp,
          'matchStatus', 'already_imported',
          'matchedTransactionId', v_existing_cap
        );
        CONTINUE;
      END IF;
    END IF;

    -- B. Reference match (must ALSO match amount AND debit/credit direction, 1-to-1)
    IF v_ref IS NOT NULL THEN
      SELECT t.id, t.note, t.occurred_at
      INTO v_match
      FROM public.transactions t
      JOIN public.captures c ON c.transaction_id = t.id
      WHERE t.user_id = v_uid
        AND t.family_id = v_family_id
        AND t.deleted_at IS NULL
        AND NOT (t.id = ANY(v_claimed))
        AND upper(c.reference_no) = v_ref
        AND t.amount = v_amt
        AND (
          (v_dir = 'debit' AND t.type IN ('expense', 'transfer'))
          OR (v_dir = 'credit' AND t.type = 'refund')
        )
      ORDER BY t.occurred_at DESC
      LIMIT 1;

      IF FOUND THEN
        v_claimed := array_append(v_claimed, v_match.id);
        v_results := v_results || jsonb_build_object(
          'fingerprint', v_fp,
          'matchStatus', 'matched',
          'matchedTransactionId', v_match.id,
          'matchedNote', v_match.note,
          'matchedOccurredAt', v_match.occurred_at
        );
        CONTINUE;
      END IF;
    END IF;

    -- C. Possible match within +/- 3 days (same amount & direction, no conflicting ref, 1-to-1)
    SELECT t.id, t.note, t.occurred_at
    INTO v_match
    FROM public.transactions t
    LEFT JOIN public.captures c ON c.transaction_id = t.id
    WHERE t.user_id = v_uid
      AND t.family_id = v_family_id
      AND t.deleted_at IS NULL
      AND NOT (t.id = ANY(v_claimed))
      AND t.amount = v_amt
      AND ABS(EXTRACT(EPOCH FROM (t.occurred_at - v_occ))) <= 259200
      AND (
        (v_dir = 'debit' AND t.type IN ('expense', 'transfer'))
        OR (v_dir = 'credit' AND t.type = 'refund')
      )
      AND (v_ref IS NULL OR c.reference_no IS NULL OR upper(c.reference_no) = v_ref)
    ORDER BY ABS(EXTRACT(EPOCH FROM (t.occurred_at - v_occ))) ASC
    LIMIT 1;

    IF FOUND THEN
      v_claimed := array_append(v_claimed, v_match.id);
      v_results := v_results || jsonb_build_object(
        'fingerprint', v_fp,
        'matchStatus', 'possible',
        'matchedTransactionId', v_match.id,
        'matchedNote', v_match.note,
        'matchedOccurredAt', v_match.occurred_at
      );
      CONTINUE;
    END IF;

    -- D. Missing / Refund / Ignored
    v_results := v_results || jsonb_build_object(
      'fingerprint', v_fp,
      'matchStatus', CASE
        WHEN v_kind = 'refund' THEN 'refund_review'
        WHEN v_kind = 'ignored_credit' THEN 'ignored'
        ELSE 'missing'
      END
    );
  END LOOP;

  RETURN v_results;
END;
$$;

-- 2. Atomic, idempotent statement import (all selected or none)
CREATE OR REPLACE FUNCTION public.confirm_statement_import(p_items jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_family_id uuid;
  v_other_cat uuid;
  v_item jsonb;
  v_client_id uuid;
  v_amt numeric(12,2);
  v_occ timestamptz;
  v_cat_id uuid;
  v_payee text;
  v_ref text;
  v_fp text;
  v_action text;
  v_uncertain boolean;
  v_new_tx_id uuid;
  v_merge_target uuid;
  v_refund_of uuid;
  v_imported int := 0;
  v_skipped int := 0;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext(v_uid::text || ':statement'));

  SELECT family_id INTO v_family_id
  FROM public.family_members
  WHERE user_id = v_uid AND left_at IS NULL
  LIMIT 1;

  IF v_family_id IS NULL THEN
    RAISE EXCEPTION 'Join or create a family first';
  END IF;

  SELECT id INTO v_other_cat
  FROM public.categories
  WHERE (family_id IS NULL OR family_id = v_family_id) AND lower(name) = 'other'
  LIMIT 1;

  IF jsonb_typeof(p_items) <> 'array' THEN
    RAISE EXCEPTION 'p_items must be a JSON array';
  END IF;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_client_id := COALESCE(NULLIF(v_item->>'clientId', '')::uuid, gen_random_uuid());
    v_amt := (v_item->>'amount')::numeric(12,2);
    v_occ := (v_item->>'occurredAtIso')::timestamptz;
    v_cat_id := COALESCE(NULLIF(v_item->>'categoryId', '')::uuid, v_other_cat);
    v_payee := NULLIF(trim(COALESCE(v_item->>'payee', '')), '');
    v_ref := NULLIF(upper(trim(COALESCE(v_item->>'referenceNo', ''))), '');
    v_fp := NULLIF(lower(trim(COALESCE(v_item->>'fingerprint', ''))), '');
    v_action := COALESCE(v_item->>'action', 'import_expense');
    v_uncertain := COALESCE((v_item->>'uncertain')::boolean, false);
    v_merge_target := NULLIF(v_item->>'mergeTargetId', '')::uuid;
    v_refund_of := NULLIF(v_item->>'refundOfId', '')::uuid;

    IF v_amt IS NULL OR v_amt <= 0 THEN
      RAISE EXCEPTION 'Every imported row must have amount > 0';
    END IF;
    IF v_occ IS NULL THEN
      RAISE EXCEPTION 'Every imported row must have a valid date';
    END IF;
    IF v_cat_id IS NULL OR NOT EXISTS (
      SELECT 1 FROM public.categories
      WHERE id = v_cat_id AND (family_id IS NULL OR family_id = v_family_id)
    ) THEN
      RAISE EXCEPTION 'Invalid category in statement import';
    END IF;

    -- Idempotency check by client_id or stmt: fingerprint
    IF EXISTS (SELECT 1 FROM public.transactions WHERE client_id = v_client_id)
       OR (v_fp IS NOT NULL AND EXISTS (
         SELECT 1 FROM public.captures c
         LEFT JOIN public.transactions t ON t.id = c.transaction_id
         WHERE c.user_id = v_uid AND c.fingerprint = v_fp AND (c.transaction_id IS NULL OR t.deleted_at IS NULL)
       )) THEN
      v_skipped := v_skipped + 1;
      CONTINUE;
    END IF;

    INSERT INTO public.transactions (
      client_id, user_id, family_id, type, amount, occurred_at,
      category_id, payment_method, note, is_private, status, refund_of_id
    )
    VALUES (
      v_client_id,
      v_uid,
      v_family_id,
      CASE
        WHEN v_action = 'import_transfer' THEN 'transfer'
        WHEN v_action = 'import_refund' THEN 'refund'
        ELSE 'expense'
      END,
      v_amt,
      v_occ,
      v_cat_id,
      'Bank',
      v_payee,
      false,
      CASE WHEN v_uncertain THEN 'flagged' ELSE 'confirmed' END,
      v_refund_of
    )
    RETURNING id INTO v_new_tx_id;

    INSERT INTO public.captures (user_id, transaction_id, channel, reference_no, fingerprint)
    VALUES (v_uid, v_new_tx_id, 'statement', v_ref, v_fp);

    IF v_action = 'merge_existing' AND v_merge_target IS NOT NULL THEN
      PERFORM public.merge_transactions(v_merge_target, v_new_tx_id);
    END IF;

    v_imported := v_imported + 1;
  END LOOP;

  RETURN jsonb_build_object('imported', v_imported, 'skipped', v_skipped);
END;
$$;

REVOKE ALL ON FUNCTION public.match_statement_rows(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.match_statement_rows(jsonb) TO authenticated;
REVOKE ALL ON FUNCTION public.confirm_statement_import(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.confirm_statement_import(jsonb) TO authenticated;
