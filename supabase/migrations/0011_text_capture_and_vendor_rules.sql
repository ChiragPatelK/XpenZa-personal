-- XpenZa Phase 8: Server-Validated Text Capture & Head-Protected Vendor Rules

-- 1. Restrict vendor_rules UPDATE/DELETE to family heads only (members can only INSERT new rules)
DROP POLICY IF EXISTS vendor_rules_write ON public.vendor_rules;

CREATE POLICY vendor_rules_insert ON public.vendor_rules
  FOR INSERT WITH CHECK (family_id = public.auth_active_family_id());

CREATE POLICY vendor_rules_update ON public.vendor_rules
  FOR UPDATE USING (public.is_family_head(family_id))
  WITH CHECK (public.is_family_head(family_id));

CREATE POLICY vendor_rules_delete ON public.vendor_rules
  FOR DELETE USING (public.is_family_head(family_id));

-- 2. Save or update family vendor rule (only heads can modify an existing rule)
CREATE OR REPLACE FUNCTION public.save_vendor_rule(
  p_match_text text,
  p_vendor_id uuid,
  p_category_id uuid
)
RETURNS public.vendor_rules
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_family_id uuid;
  v_clean_match text := lower(trim(COALESCE(p_match_text, '')));
  v_existing public.vendor_rules%ROWTYPE;
  v_saved public.vendor_rules%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;
  IF v_clean_match = '' THEN
    RAISE EXCEPTION 'Match text is required';
  END IF;

  SELECT family_id INTO v_family_id
  FROM public.family_members
  WHERE user_id = v_uid AND left_at IS NULL
  LIMIT 1;

  IF v_family_id IS NULL THEN
    RAISE EXCEPTION 'Join or create a family first';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.categories
    WHERE id = p_category_id
      AND (family_id IS NULL OR family_id = v_family_id)
  ) THEN
    RAISE EXCEPTION 'Invalid category for your family';
  END IF;

  IF p_vendor_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.vendors WHERE id = p_vendor_id
  ) THEN
    RAISE EXCEPTION 'Invalid vendor';
  END IF;

  SELECT * INTO v_existing
  FROM public.vendor_rules
  WHERE family_id = v_family_id
    AND lower(match_text) = v_clean_match
  LIMIT 1;

  IF FOUND THEN
    IF NOT public.is_family_head(v_family_id) THEN
      RAISE EXCEPTION 'Only family heads can change an existing vendor rule';
    END IF;

    UPDATE public.vendor_rules
    SET vendor_id = p_vendor_id,
        category_id = p_category_id
    WHERE id = v_existing.id
    RETURNING * INTO v_saved;
    RETURN v_saved;
  END IF;

  INSERT INTO public.vendor_rules (family_id, match_text, vendor_id, category_id)
  VALUES (v_family_id, v_clean_match, p_vendor_id, p_category_id)
  RETURNING * INTO v_saved;
  RETURN v_saved;
END;
$$;

-- 3. Server-validated, idempotent captured expense save (rechecks user, family, amount, category, vendor)
CREATE OR REPLACE FUNCTION public.save_captured_expense(
  p_client_id uuid,
  p_amount numeric(12,2),
  p_category_id uuid,
  p_vendor_id uuid DEFAULT NULL,
  p_occurred_at timestamptz DEFAULT now(),
  p_payment_method text DEFAULT NULL,
  p_note text DEFAULT NULL,
  p_is_private boolean DEFAULT false,
  p_status text DEFAULT 'confirmed',
  p_channel text DEFAULT 'text'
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
  v_inserted public.transactions%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  IF p_amount IS NULL OR p_amount <= 0 THEN
    RAISE EXCEPTION 'Amount must be greater than 0';
  END IF;

  IF p_status NOT IN ('confirmed', 'flagged') THEN
    RAISE EXCEPTION 'Invalid status';
  END IF;

  IF p_channel NOT IN ('manual', 'text', 'sms', 'screenshot', 'bill_scan', 'statement') THEN
    RAISE EXCEPTION 'Invalid capture channel';
  END IF;

  SELECT family_id INTO v_family_id
  FROM public.family_members
  WHERE user_id = v_uid AND left_at IS NULL
  LIMIT 1;

  IF v_family_id IS NULL THEN
    RAISE EXCEPTION 'Join or create a family before saving expenses';
  END IF;

  IF p_category_id IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.categories
    WHERE id = p_category_id
      AND (family_id IS NULL OR family_id = v_family_id)
  ) THEN
    RAISE EXCEPTION 'Invalid category for your family';
  END IF;

  IF p_vendor_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.vendors WHERE id = p_vendor_id
  ) THEN
    RAISE EXCEPTION 'Invalid vendor';
  END IF;

  -- Idempotent client_id check
  SELECT * INTO v_existing
  FROM public.transactions
  WHERE client_id = p_client_id;

  IF FOUND THEN
    IF v_existing.user_id <> v_uid THEN
      RAISE EXCEPTION 'Duplicate client_id conflict';
    END IF;
    RETURN v_existing;
  END IF;

  INSERT INTO public.transactions (
    client_id,
    user_id,
    family_id,
    type,
    amount,
    occurred_at,
    vendor_id,
    category_id,
    payment_method,
    note,
    is_private,
    status
  )
  VALUES (
    COALESCE(p_client_id, gen_random_uuid()),
    v_uid,
    v_family_id,
    'expense',
    p_amount,
    COALESCE(p_occurred_at, now()),
    p_vendor_id,
    p_category_id,
    NULLIF(trim(COALESCE(p_payment_method, '')), ''),
    NULLIF(trim(COALESCE(p_note, '')), ''),
    COALESCE(p_is_private, false),
    p_status
  )
  ON CONFLICT (client_id) DO NOTHING
  RETURNING * INTO v_inserted;

  IF v_inserted.id IS NULL THEN
    SELECT * INTO v_inserted FROM public.transactions WHERE client_id = p_client_id;
    RETURN v_inserted;
  END IF;

  INSERT INTO public.captures (user_id, transaction_id, channel)
  VALUES (v_uid, v_inserted.id, p_channel);

  RETURN v_inserted;
END;
$$;

REVOKE ALL ON FUNCTION public.save_vendor_rule(text, uuid, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.save_captured_expense(uuid, numeric, uuid, uuid, timestamptz, text, text, boolean, text, text) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.save_vendor_rule(text, uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.save_captured_expense(uuid, numeric, uuid, uuid, timestamptz, text, text, boolean, text, text) TO authenticated;
