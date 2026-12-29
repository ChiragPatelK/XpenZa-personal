-- XpenZa Final Stabilization Phase 2: Complete Demo Data Isolation at Database Source

-- 1. Exclude is_demo = true from visible_transactions() while preserving its exact return signature
CREATE OR REPLACE FUNCTION public.visible_transactions()
RETURNS TABLE (
  id uuid,
  client_id uuid,
  user_id uuid,
  family_id uuid,
  type text,
  amount numeric(12,2),
  occurred_at timestamptz,
  vendor_id uuid,
  category_id uuid,
  payment_method text,
  note text,
  is_private boolean,
  status text,
  refund_of_id uuid,
  deleted_at timestamptz,
  created_at timestamptz
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    t.id,
    t.client_id,
    t.user_id,
    t.family_id,
    t.type,
    t.amount,
    t.occurred_at,
    CASE WHEN t.is_private AND t.user_id <> auth.uid() THEN NULL ELSE t.vendor_id END AS vendor_id,
    CASE WHEN t.is_private AND t.user_id <> auth.uid() THEN NULL ELSE t.category_id END AS category_id,
    CASE WHEN t.is_private AND t.user_id <> auth.uid() THEN NULL ELSE t.payment_method END AS payment_method,
    CASE WHEN t.is_private AND t.user_id <> auth.uid() THEN NULL ELSE t.note END AS note,
    t.is_private,
    t.status,
    CASE WHEN t.is_private AND t.user_id <> auth.uid() THEN NULL ELSE t.refund_of_id END AS refund_of_id,
    t.deleted_at,
    t.created_at
  FROM public.transactions t
  WHERE public.can_view_family_entry(t.user_id, t.family_id)
    AND t.is_demo = false;
$$;

-- 2. Exclude is_demo = true from database budget alert evaluation
CREATE OR REPLACE FUNCTION public.evaluate_category_budget_alerts(
  p_family_id uuid,
  p_category_id uuid,
  p_month text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_b public.budgets%ROWTYPE;
  v_net_spend numeric(12,2);
  v_cat_name text;
  v_inserted_id uuid;
BEGIN
  IF p_family_id IS NULL OR p_category_id IS NULL OR p_month IS NULL THEN
    RETURN;
  END IF;

  SELECT name INTO v_cat_name FROM public.categories WHERE id = p_category_id;

  FOR v_b IN
    SELECT *
    FROM public.budgets
    WHERE family_id = p_family_id
      AND category_id = p_category_id
      AND month = p_month
      AND amount > 0
  LOOP
    SELECT COALESCE(SUM(
      CASE
        WHEN t.type = 'expense' THEN t.amount
        WHEN t.type = 'refund' THEN -t.amount
        ELSE 0
      END
    ), 0)
    INTO v_net_spend
    FROM public.transactions t
    WHERE t.family_id = p_family_id
      AND t.category_id = p_category_id
      AND t.is_private = false
      AND t.is_demo = false
      AND t.deleted_at IS NULL
      AND t.status <> 'flagged'
      AND t.type IN ('expense', 'refund')
      AND to_char(t.occurred_at AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM') = p_month
      AND (v_b.member_id IS NULL OR t.user_id = v_b.member_id);

    IF v_net_spend * 100 >= v_b.amount * 80 THEN
      v_inserted_id := NULL;
      IF v_b.member_id IS NULL THEN
        INSERT INTO public.budget_alert_logs (family_id, member_id, category_id, month, threshold)
        VALUES (p_family_id, NULL, p_category_id, p_month, 80)
        ON CONFLICT (family_id, category_id, month, threshold) WHERE member_id IS NULL DO NOTHING
        RETURNING id INTO v_inserted_id;
      ELSE
        INSERT INTO public.budget_alert_logs (family_id, member_id, category_id, month, threshold)
        VALUES (p_family_id, v_b.member_id, p_category_id, p_month, 80)
        ON CONFLICT (family_id, member_id, category_id, month, threshold) WHERE member_id IS NOT NULL DO NOTHING
        RETURNING id INTO v_inserted_id;
      END IF;

      IF v_inserted_id IS NOT NULL THEN
        INSERT INTO public.notifications (user_id, message)
        SELECT fm.user_id,
               format('%s budget reached 80%% for %s', COALESCE(v_cat_name, 'Category'), p_month)
        FROM public.family_members fm
        WHERE fm.family_id = p_family_id
          AND fm.left_at IS NULL
          AND (
            fm.role IN ('primary_head', 'co_head')
            OR (v_b.member_id IS NOT NULL AND fm.user_id = v_b.member_id)
          );
      END IF;
    END IF;

    IF v_net_spend * 100 >= v_b.amount * 100 THEN
      v_inserted_id := NULL;
      IF v_b.member_id IS NULL THEN
        INSERT INTO public.budget_alert_logs (family_id, member_id, category_id, month, threshold)
        VALUES (p_family_id, NULL, p_category_id, p_month, 100)
        ON CONFLICT (family_id, category_id, month, threshold) WHERE member_id IS NULL DO NOTHING
        RETURNING id INTO v_inserted_id;
      ELSE
        INSERT INTO public.budget_alert_logs (family_id, member_id, category_id, month, threshold)
        VALUES (p_family_id, v_b.member_id, p_category_id, p_month, 100)
        ON CONFLICT (family_id, member_id, category_id, month, threshold) WHERE member_id IS NOT NULL DO NOTHING
        RETURNING id INTO v_inserted_id;
      END IF;

      IF v_inserted_id IS NOT NULL THEN
        INSERT INTO public.notifications (user_id, message)
        SELECT fm.user_id,
               format('%s budget reached 100%% for %s', COALESCE(v_cat_name, 'Category'), p_month)
        FROM public.family_members fm
        WHERE fm.family_id = p_family_id
          AND fm.left_at IS NULL
          AND (
            fm.role IN ('primary_head', 'co_head')
            OR (v_b.member_id IS NOT NULL AND fm.user_id = v_b.member_id)
          );
      END IF;
    END IF;
  END LOOP;
END;
$$;
