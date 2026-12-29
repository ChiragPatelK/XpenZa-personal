-- XpenZa Phase 7: Database-Calculated 80% and 100% Budget Alerts

CREATE TABLE IF NOT EXISTS public.budget_alert_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  family_id uuid NOT NULL REFERENCES public.families(id) ON DELETE CASCADE,
  category_id uuid NOT NULL REFERENCES public.categories(id) ON DELETE CASCADE,
  month text NOT NULL CHECK (month ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  threshold int NOT NULL CHECK (threshold IN (80, 100)),
  triggered_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (family_id, category_id, month, threshold)
);

ALTER TABLE public.budget_alert_logs ENABLE ROW LEVEL SECURITY;

CREATE POLICY budget_alert_logs_select ON public.budget_alert_logs
  FOR SELECT USING (family_id = public.auth_active_family_id());

GRANT SELECT ON public.budget_alert_logs TO authenticated;

-- Helper: evaluate 80% and 100% thresholds for one (family_id, category_id, month)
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
  v_budget_amount numeric(12,2);
  v_net_spend numeric(12,2);
  v_cat_name text;
  v_inserted_id uuid;
BEGIN
  IF p_family_id IS NULL OR p_category_id IS NULL OR p_month IS NULL THEN
    RETURN;
  END IF;

  SELECT amount INTO v_budget_amount
  FROM public.budgets
  WHERE family_id = p_family_id
    AND category_id = p_category_id
    AND month = p_month
  LIMIT 1;

  IF NOT FOUND OR v_budget_amount <= 0 THEN
    RETURN;
  END IF;

  -- Exclude private entries, transfers, flagged, and soft-deleted entries; subtract refunds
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
    AND to_char(t.occurred_at AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM') = p_month;

  SELECT name INTO v_cat_name FROM public.categories WHERE id = p_category_id;

  IF v_net_spend * 100 >= v_budget_amount * 80 THEN
    INSERT INTO public.budget_alert_logs (family_id, category_id, month, threshold)
    VALUES (p_family_id, p_category_id, p_month, 80)
    ON CONFLICT (family_id, category_id, month, threshold) DO NOTHING
    RETURNING id INTO v_inserted_id;

    IF v_inserted_id IS NOT NULL THEN
      INSERT INTO public.notifications (user_id, message)
      SELECT fm.user_id,
             format('%s budget reached 80%% for %s', COALESCE(v_cat_name, 'Category'), p_month)
      FROM public.family_members fm
      WHERE fm.family_id = p_family_id
        AND fm.left_at IS NULL;
    END IF;
  END IF;

  v_inserted_id := NULL;
  IF v_net_spend * 100 >= v_budget_amount * 100 THEN
    INSERT INTO public.budget_alert_logs (family_id, category_id, month, threshold)
    VALUES (p_family_id, p_category_id, p_month, 100)
    ON CONFLICT (family_id, category_id, month, threshold) DO NOTHING
    RETURNING id INTO v_inserted_id;

    IF v_inserted_id IS NOT NULL THEN
      INSERT INTO public.notifications (user_id, message)
      SELECT fm.user_id,
             format('%s budget reached 100%% for %s', COALESCE(v_cat_name, 'Category'), p_month)
      FROM public.family_members fm
      WHERE fm.family_id = p_family_id
        AND fm.left_at IS NULL;
    END IF;
  END IF;
END;
$$;

-- Trigger on transactions: recheck on add, edit, delete, merge, and split
CREATE OR REPLACE FUNCTION public.trg_transactions_budget_alerts()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF TG_OP = 'INSERT' OR TG_OP = 'UPDATE' THEN
    IF NEW.category_id IS NOT NULL THEN
      PERFORM public.evaluate_category_budget_alerts(
        NEW.family_id,
        NEW.category_id,
        to_char(NEW.occurred_at AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM')
      );
    END IF;
  END IF;

  IF TG_OP = 'UPDATE' OR TG_OP = 'DELETE' THEN
    IF OLD.category_id IS NOT NULL THEN
      PERFORM public.evaluate_category_budget_alerts(
        OLD.family_id,
        OLD.category_id,
        to_char(OLD.occurred_at AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM')
      );
    END IF;
  END IF;

  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_transactions_budget_alerts ON public.transactions;
CREATE TRIGGER trg_transactions_budget_alerts
  AFTER INSERT OR UPDATE OR DELETE ON public.transactions
  FOR EACH ROW EXECUTE FUNCTION public.trg_transactions_budget_alerts();

-- Also recheck when a budget is created or updated
CREATE OR REPLACE FUNCTION public.trg_budgets_recheck_alerts()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  PERFORM public.evaluate_category_budget_alerts(NEW.family_id, NEW.category_id, NEW.month);
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_budgets_recheck_alerts ON public.budgets;
CREATE TRIGGER trg_budgets_recheck_alerts
  AFTER INSERT OR UPDATE ON public.budgets
  FOR EACH ROW EXECUTE FUNCTION public.trg_budgets_recheck_alerts();

REVOKE ALL ON FUNCTION public.evaluate_category_budget_alerts(uuid, uuid, text) FROM PUBLIC, anon, authenticated;
