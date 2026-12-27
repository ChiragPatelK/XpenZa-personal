-- XpenZa Phase 7 Update: Member-Specific Budgets & Head-Only Family Budgets

-- 1. Add optional member_id to budgets (NULL = family-wide budget, visible only to heads)
ALTER TABLE public.budgets
  ADD COLUMN IF NOT EXISTS member_id uuid REFERENCES public.profiles(id) ON DELETE CASCADE;

ALTER TABLE public.budgets
  DROP CONSTRAINT IF EXISTS budgets_family_id_category_id_month_key;

CREATE UNIQUE INDEX IF NOT EXISTS idx_budgets_family_wide
  ON public.budgets(family_id, category_id, month)
  WHERE member_id IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_budgets_member_specific
  ON public.budgets(family_id, member_id, category_id, month)
  WHERE member_id IS NOT NULL;

-- 2. Update budgets SELECT RLS: family-wide budgets visible ONLY to Primary head & Co-head; member budgets visible to that member & heads
DROP POLICY IF EXISTS budgets_select ON public.budgets;
CREATE POLICY budgets_select ON public.budgets
  FOR SELECT USING (
    family_id = public.auth_active_family_id()
    AND (
      public.is_family_head(family_id)
      OR member_id = auth.uid()
    )
  );

-- 3. Update budget_alert_logs for optional member_id
ALTER TABLE public.budget_alert_logs
  ADD COLUMN IF NOT EXISTS member_id uuid REFERENCES public.profiles(id) ON DELETE CASCADE;

ALTER TABLE public.budget_alert_logs
  DROP CONSTRAINT IF EXISTS budget_alert_logs_family_id_category_id_month_threshold_key;

CREATE UNIQUE INDEX IF NOT EXISTS idx_budget_alert_logs_family
  ON public.budget_alert_logs(family_id, category_id, month, threshold)
  WHERE member_id IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_budget_alert_logs_member
  ON public.budget_alert_logs(family_id, member_id, category_id, month, threshold)
  WHERE member_id IS NOT NULL;

DROP POLICY IF EXISTS budget_alert_logs_select ON public.budget_alert_logs;
CREATE POLICY budget_alert_logs_select ON public.budget_alert_logs
  FOR SELECT USING (
    family_id = public.auth_active_family_id()
    AND (
      public.is_family_head(family_id)
      OR member_id = auth.uid()
    )
  );

-- 4. Update DB alert evaluator to handle both family-wide (heads only) and member-specific budgets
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
