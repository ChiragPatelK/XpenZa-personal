-- Phase 7 (V2 Stabilization): Fix AI Query RPC contracts, sorting, permissions, and demo isolation

-- 1. Net spend summary: exclude demo transactions
CREATE OR REPLACE FUNCTION public.ai_query_spend_summary(
  p_start timestamptz,
  p_end timestamptz,
  p_category_name text DEFAULT NULL,
  p_scope text DEFAULT 'family'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_family_id uuid;
  v_cat_id uuid;
  v_gross numeric(12,2) := 0;
  v_refunds numeric(12,2) := 0;
  v_tx_count int := 0;
  v_income numeric(12,2) := 0;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  SELECT family_id INTO v_family_id
  FROM public.family_members
  WHERE user_id = v_uid AND left_at IS NULL
  LIMIT 1;
  IF v_family_id IS NULL THEN
    RAISE EXCEPTION 'Active family membership required';
  END IF;

  IF NULLIF(trim(COALESCE(p_category_name, '')), '') IS NOT NULL THEN
    SELECT id INTO v_cat_id
    FROM public.categories
    WHERE (family_id IS NULL OR family_id = v_family_id)
      AND lower(name) = lower(trim(p_category_name))
    LIMIT 1;

    IF v_cat_id IS NULL THEN
      RETURN jsonb_build_object('found', false, 'reason', 'Category not found');
    END IF;
  END IF;

  SELECT
    COALESCE(SUM(CASE WHEN vt.type = 'expense' THEN vt.amount ELSE 0 END), 0),
    COALESCE(SUM(CASE WHEN vt.type = 'refund' THEN vt.amount ELSE 0 END), 0),
    COUNT(*) FILTER (WHERE vt.type = 'expense'),
    COALESCE(SUM(CASE WHEN vt.type = 'income' THEN vt.amount ELSE 0 END), 0)
  INTO v_gross, v_refunds, v_tx_count, v_income
  FROM public.visible_transactions() vt
  JOIN public.transactions t ON t.id = vt.id
  WHERE vt.deleted_at IS NULL
    AND t.is_demo = false
    AND vt.status = 'confirmed'
    AND vt.occurred_at >= p_start
    AND vt.occurred_at <= p_end
    AND (p_scope <> 'personal' OR vt.user_id = v_uid)
    AND (v_cat_id IS NULL OR vt.category_id = v_cat_id);

  RETURN jsonb_build_object(
    'found', (v_tx_count > 0 OR v_income > 0),
    'net_spend', GREATEST(0, v_gross - v_refunds),
    'gross_spend', v_gross,
    'refunds', v_refunds,
    'expense_count', v_tx_count,
    'income', v_income
  );
END;
$$;

-- 2. Top categories: fix aggregation, sort by net_spend DESC, limit properly, exclude demo
CREATE OR REPLACE FUNCTION public.ai_query_top_categories(
  p_start timestamptz,
  p_end timestamptz,
  p_limit int DEFAULT 5
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_rows jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  SELECT COALESCE(jsonb_agg(jsonb_build_object('category', sub.category, 'net_spend', sub.net_spend) ORDER BY sub.net_spend DESC), '[]'::jsonb)
  INTO v_rows
  FROM (
    SELECT
      CASE
        WHEN vt.is_private AND vt.user_id <> v_uid THEN 'Private'
        ELSE COALESCE(c.name, 'Other')
      END AS category,
      GREATEST(
        0,
        SUM(CASE WHEN vt.type = 'expense' THEN vt.amount ELSE 0 END)
          - SUM(CASE WHEN vt.type = 'refund' THEN vt.amount ELSE 0 END)
      ) AS net_spend
    FROM public.visible_transactions() vt
    JOIN public.transactions t ON t.id = vt.id
    LEFT JOIN public.categories c ON c.id = vt.category_id
    WHERE vt.deleted_at IS NULL
      AND t.is_demo = false
      AND vt.status = 'confirmed'
      AND vt.type IN ('expense', 'refund')
      AND vt.occurred_at >= p_start
      AND vt.occurred_at <= p_end
    GROUP BY 1
    ORDER BY net_spend DESC
    LIMIT LEAST(GREATEST(p_limit, 1), 15)
  ) sub;

  RETURN jsonb_build_object('categories', v_rows);
END;
$$;

-- 3. Vendor spend search: exclude demo, preserve privacy
CREATE OR REPLACE FUNCTION public.ai_query_vendor_spend(
  p_vendor_query text,
  p_start timestamptz,
  p_end timestamptz
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_q text := lower(trim(COALESCE(p_vendor_query, '')));
  v_total numeric(12,2) := 0;
  v_count int := 0;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;
  IF v_q = '' THEN
    RETURN jsonb_build_object('found', false, 'total', 0, 'count', 0);
  END IF;

  SELECT COALESCE(SUM(vt.amount), 0), COUNT(*)
  INTO v_total, v_count
  FROM public.visible_transactions() vt
  JOIN public.transactions t ON t.id = vt.id
  WHERE vt.deleted_at IS NULL
    AND t.is_demo = false
    AND vt.status = 'confirmed'
    AND vt.type = 'expense'
    AND vt.occurred_at >= p_start
    AND vt.occurred_at <= p_end
    AND (NOT vt.is_private OR vt.user_id = v_uid)
    AND lower(COALESCE(vt.note, '')) LIKE '%' || v_q || '%';

  RETURN jsonb_build_object('found', v_count > 0, 'vendor', p_vendor_query, 'total', v_total, 'count', v_count);
END;
$$;

-- 4. Budget status: fix b.amount column name and restrict family-wide budgets to heads
CREATE OR REPLACE FUNCTION public.ai_query_budget_status(p_month_key text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_family_id uuid;
  v_is_head boolean := false;
  v_rows jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  SELECT family_id, (role IN ('primary_head', 'co_head'))
  INTO v_family_id, v_is_head
  FROM public.family_members
  WHERE user_id = v_uid AND left_at IS NULL
  LIMIT 1;
  IF v_family_id IS NULL THEN
    RAISE EXCEPTION 'Active family membership required';
  END IF;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'category', c.name,
    'limit', b.amount,
    'scope', CASE WHEN b.member_id IS NULL THEN 'family' ELSE 'member' END
  )), '[]'::jsonb) INTO v_rows
  FROM public.budgets b
  JOIN public.categories c ON c.id = b.category_id
  WHERE b.family_id = v_family_id
    AND b.month = p_month_key
    AND (v_is_head OR b.member_id = v_uid);

  RETURN jsonb_build_object('month', p_month_key, 'is_head', v_is_head, 'budgets', v_rows);
END;
$$;
