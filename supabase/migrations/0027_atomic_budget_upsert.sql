-- XpenZa Final Stabilization Phase 8: Atomic Budget Upsert RPC

CREATE OR REPLACE FUNCTION public.upsert_budget(
  p_category_id uuid,
  p_amount numeric(12,2),
  p_month text,
  p_member_id uuid DEFAULT NULL
)
RETURNS public.budgets
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_family_id uuid;
  v_budget public.budgets%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;
  IF p_month IS NULL OR p_month !~ '^\d{4}-(0[1-9]|1[0-2])$' THEN
    RAISE EXCEPTION 'Invalid budget month (expected YYYY-MM)';
  END IF;
  IF p_amount IS NULL OR p_amount <= 0 OR p_amount > 99999999.99 THEN
    RAISE EXCEPTION 'Budget amount must be between 0.01 and 99,999,999.99';
  END IF;

  SELECT family_id INTO v_family_id
  FROM public.family_members
  WHERE user_id = v_uid AND left_at IS NULL
  LIMIT 1;
  IF v_family_id IS NULL THEN
    RAISE EXCEPTION 'Join or create a family first';
  END IF;

  IF NOT public.is_family_head(v_family_id) THEN
    RAISE EXCEPTION 'Only Primary Head or Co-head can manage budgets';
  END IF;

  IF p_member_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.family_members
    WHERE family_id = v_family_id AND user_id = p_member_id AND left_at IS NULL
  ) THEN
    RAISE EXCEPTION 'Target member is not active in your family';
  END IF;

  PERFORM pg_advisory_xact_lock(
    hashtext(v_family_id::text || ':' || p_category_id::text || ':' || p_month || ':' || COALESCE(p_member_id::text, 'family'))
  );

  IF p_member_id IS NULL THEN
    INSERT INTO public.budgets (family_id, member_id, category_id, month, amount)
    VALUES (v_family_id, NULL, p_category_id, p_month, p_amount)
    ON CONFLICT (family_id, category_id, month) WHERE member_id IS NULL
    DO UPDATE SET amount = EXCLUDED.amount
    RETURNING * INTO v_budget;
  ELSE
    INSERT INTO public.budgets (family_id, member_id, category_id, month, amount)
    VALUES (v_family_id, p_member_id, p_category_id, p_month, p_amount)
    ON CONFLICT (family_id, member_id, category_id, month) WHERE member_id IS NOT NULL
    DO UPDATE SET amount = EXCLUDED.amount
    RETURNING * INTO v_budget;
  END IF;

  PERFORM public.evaluate_category_budget_alerts(v_family_id, p_category_id, p_month);

  RETURN v_budget;
END;
$$;

REVOKE ALL ON FUNCTION public.upsert_budget(uuid, numeric, text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.upsert_budget(uuid, numeric, text, uuid) TO authenticated;
