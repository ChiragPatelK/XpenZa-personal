-- XpenZa Phase 14: Permission-Checked Safe AI Query Functions (No Free-Form SQL)

-- 1. Net spend summary for a date range (optional category & scope)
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
  WHERE vt.deleted_at IS NULL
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

-- 2. Top categories (other users' private entries grouped as 'Private', never revealing category)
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

  SELECT COALESCE(jsonb_agg(row_obj), '[]'::jsonb) INTO v_rows
  FROM (
    SELECT jsonb_build_object(
      'category', CASE
        WHEN vt.is_private AND vt.user_id <> v_uid THEN 'Private'
        ELSE COALESCE(c.name, 'Other')
      END,
      'net_spend', GREATEST(0,
        SUM(CASE WHEN vt.type = 'expense' THEN vt.amount ELSE 0 END)
        - SUM(CASE WHEN vt.type = 'refund' THEN vt.amount ELSE 0 END)
      )
    ) AS row_obj
    FROM public.visible_transactions() vt
    LEFT JOIN public.categories c ON c.id = vt.category_id
    WHERE vt.deleted_at IS NULL
      AND vt.status = 'confirmed'
      AND vt.type IN ('expense', 'refund')
      AND vt.occurred_at >= p_start
      AND vt.occurred_at <= p_end
    GROUP BY 1
    ORDER BY 1
  ) sub
  LIMIT LEAST(GREATEST(p_limit, 1), 15);

  RETURN jsonb_build_object('categories', v_rows);
END;
$$;

-- 3. Vendor spend search (NEVER searches another user's private note/vendor)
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
  WHERE vt.deleted_at IS NULL
    AND vt.status = 'confirmed'
    AND vt.type = 'expense'
    AND vt.occurred_at >= p_start
    AND vt.occurred_at <= p_end
    AND (NOT vt.is_private OR vt.user_id = v_uid)
    AND lower(COALESCE(vt.note, '')) LIKE '%' || v_q || '%';

  RETURN jsonb_build_object('found', v_count > 0, 'vendor', p_vendor_query, 'total', v_total, 'count', v_count);
END;
$$;

-- 4. Budget status (members cannot see family-wide head-only budgets if restricted)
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
    'limit', b.amount_limit,
    'scope', CASE WHEN b.member_id IS NULL THEN 'family' ELSE 'member' END
  )), '[]'::jsonb) INTO v_rows
  FROM public.budgets b
  JOIN public.categories c ON c.id = b.category_id
  WHERE b.family_id = v_family_id
    AND b.month = p_month_key
    AND (v_is_head OR b.member_id = v_uid OR b.member_id IS NULL);

  RETURN jsonb_build_object('month', p_month_key, 'is_head', v_is_head, 'budgets', v_rows);
END;
$$;

-- 5. Loans summary (heads see all family loans; members see own only)
CREATE OR REPLACE FUNCTION public.ai_query_loans_summary()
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
    'status', l.status,
    'amount', l.amount,
    'paid', COALESCE((SELECT SUM(r.amount) FROM public.loan_repayments r WHERE r.loan_id = l.id), 0),
    'role', CASE WHEN l.lender_id = v_uid THEN 'lender' WHEN l.borrower_id = v_uid THEN 'borrower' ELSE 'family' END
  )), '[]'::jsonb) INTO v_rows
  FROM public.loans l
  WHERE l.family_id = v_family_id
    AND (v_is_head OR l.lender_id = v_uid OR l.borrower_id = v_uid);

  RETURN jsonb_build_object('loans', v_rows);
END;
$$;

-- 6. Upcoming personal bill reminders
CREATE OR REPLACE FUNCTION public.ai_query_upcoming_bills(p_days int DEFAULT 7)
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

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'name', r.name,
    'amount', r.amount,
    'frequency', r.frequency,
    'next_due', r.next_due
  )), '[]'::jsonb) INTO v_rows
  FROM public.bill_reminders r
  WHERE r.user_id = v_uid
    AND r.next_due <= (current_date + LEAST(GREATEST(p_days, 1), 90));

  RETURN jsonb_build_object('bills', v_rows);
END;
$$;

REVOKE ALL ON FUNCTION public.ai_query_spend_summary(timestamptz, timestamptz, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ai_query_spend_summary(timestamptz, timestamptz, text, text) TO authenticated;
REVOKE ALL ON FUNCTION public.ai_query_top_categories(timestamptz, timestamptz, int) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ai_query_top_categories(timestamptz, timestamptz, int) TO authenticated;
REVOKE ALL ON FUNCTION public.ai_query_vendor_spend(text, timestamptz, timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ai_query_vendor_spend(text, timestamptz, timestamptz) TO authenticated;
REVOKE ALL ON FUNCTION public.ai_query_budget_status(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ai_query_budget_status(text) TO authenticated;
REVOKE ALL ON FUNCTION public.ai_query_loans_summary() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ai_query_loans_summary() TO authenticated;
REVOKE ALL ON FUNCTION public.ai_query_upcoming_bills(int) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ai_query_upcoming_bills(int) TO authenticated;
