-- Phase 9 (Final Stabilization): Complete AI Query RPC Contract, Visibility & Permission Tests (Rollback safe)
BEGIN;

DO $$
DECLARE
  v_head uuid := gen_random_uuid();
  v_cohead uuid := gen_random_uuid();
  v_member uuid := gen_random_uuid();
  v_fam uuid := gen_random_uuid();
  v_cat_food uuid;
  v_cat_travel uuid;
  v_cat_health uuid;
  v_bud jsonb;
  v_top jsonb;
  v_sum jsonb;
BEGIN
  INSERT INTO auth.users (id, email) VALUES
    (v_head, 'ai_head@test.local'),
    (v_cohead, 'ai_cohead@test.local'),
    (v_member, 'ai_mem@test.local');

  INSERT INTO public.profiles (id, name) VALUES
    (v_head, 'AI Head'),
    (v_cohead, 'AI CoHead'),
    (v_member, 'AI Member')
  ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name;

  INSERT INTO public.families (id, name, visibility) VALUES (v_fam, 'AI Test Fam', 'private_by_default');
  INSERT INTO public.family_members (family_id, user_id, role) VALUES
    (v_fam, v_head, 'primary_head'),
    (v_fam, v_cohead, 'co_head'),
    (v_fam, v_member, 'member');

  SELECT id INTO v_cat_food FROM public.categories WHERE family_id IS NULL AND name = 'Food' LIMIT 1;
  SELECT id INTO v_cat_travel FROM public.categories WHERE family_id IS NULL AND name = 'Travel' LIMIT 1;
  SELECT id INTO v_cat_health FROM public.categories WHERE family_id IS NULL AND name = 'Health' LIMIT 1;

  -- Family-wide budget (member_id NULL, head-only) and member budget
  INSERT INTO public.budgets (family_id, category_id, month, amount, member_id) VALUES
    (v_fam, v_cat_food, '2026-12', 5000.00, NULL),
    (v_fam, v_cat_travel, '2026-12', 2000.00, v_member);

  INSERT INTO public.transactions (family_id, user_id, type, amount, category_id, occurred_at, status, is_demo) VALUES
    (v_fam, v_head, 'expense', 1200.00, v_cat_food, '2026-12-05T12:00:00+05:30', 'confirmed', false),
    (v_fam, v_member, 'expense', 300.00, v_cat_travel, '2026-12-05T10:00:00+05:30', 'confirmed', false),
    (v_fam, v_head, 'refund', 200.00, v_cat_food, '2026-12-06T12:00:00+05:30', 'confirmed', false),
    (v_fam, v_head, 'expense', 9999.00, v_cat_food, '2026-12-05T13:00:00+05:30', 'confirmed', true);

  -- 1. Member under heads_only: sees ONLY own ₹300 Travel spend and own ₹2000 member budget
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_member::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('role', 'authenticated', true);

  v_bud := public.ai_query_budget_status('2026-12');
  IF jsonb_array_length(v_bud->'budgets') <> 1 OR (v_bud->'budgets'->0->>'limit')::numeric <> 2000 THEN
    RAISE EXCEPTION 'FAIL: member should only see own member budget, got %', v_bud;
  END IF;

  v_sum := public.ai_query_spend_summary('2026-12-01T00:00:00+05:30', '2026-12-31T23:59:59+05:30', NULL, 'family');
  IF (v_sum->>'net_spend')::numeric <> 300 THEN
    RAISE EXCEPTION 'FAIL: member under heads_only should see only own 300 spend, got %', v_sum;
  END IF;

  -- 2. Co-head sees all non-demo family spend (1200 - 200 + 300 = 1300) and both budgets
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_cohead::text, 'role', 'authenticated')::text, true);
  v_bud := public.ai_query_budget_status('2026-12');
  IF jsonb_array_length(v_bud->'budgets') <> 2 THEN
    RAISE EXCEPTION 'FAIL: co-head should see 2 budgets, got %', v_bud;
  END IF;

  v_top := public.ai_query_top_categories('2026-12-01T00:00:00+05:30', '2026-12-31T23:59:59+05:30', 5);
  IF jsonb_array_length(v_top->'categories') <> 2
     OR (v_top->'categories'->0->>'category') <> 'Food'
     OR (v_top->'categories'->0->>'net_spend')::numeric <> 1000
     OR (v_top->'categories'->1->>'category') <> 'Travel'
     OR (v_top->'categories'->1->>'net_spend')::numeric <> 300 THEN
    RAISE EXCEPTION 'FAIL: top categories sorting/refund/demo exclusion failed: %', v_top;
  END IF;

  -- 3. Empty category result returns found=false, net_spend=0
  v_sum := public.ai_query_spend_summary('2026-12-01T00:00:00+05:30', '2026-12-31T23:59:59+05:30', 'Health', 'family');
  IF (v_sum->>'found')::boolean <> false OR (v_sum->>'net_spend')::numeric <> 0 THEN
    RAISE EXCEPTION 'FAIL: empty category should return found=false and net_spend=0, got %', v_sum;
  END IF;

  -- 4. Everyone visibility ('everyone_sees_all'): primary_head updates visibility, member sees all 1300
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_head::text, 'role', 'authenticated')::text, true);
  UPDATE public.families SET visibility = 'everyone_sees_all' WHERE id = v_fam;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_member::text, 'role', 'authenticated')::text, true);
  v_sum := public.ai_query_spend_summary('2026-12-01T00:00:00+05:30', '2026-12-31T23:59:59+05:30', NULL, 'family');
  IF (v_sum->>'net_spend')::numeric <> 1300 THEN
    RAISE EXCEPTION 'FAIL: member under everyone visibility should see 1300, got %', v_sum;
  END IF;

  RAISE NOTICE 'PASS: Phase 9 complete AI query tests passed';
END;
$$;

ROLLBACK;
