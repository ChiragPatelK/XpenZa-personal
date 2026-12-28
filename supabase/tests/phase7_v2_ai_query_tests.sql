-- Phase 7 (V2 Stabilization): AI Query RPC Contract & Permission Tests (Rollback safe)
BEGIN;

DO $$
DECLARE
  v_head uuid := gen_random_uuid();
  v_member uuid := gen_random_uuid();
  v_fam uuid := gen_random_uuid();
  v_cat_food uuid;
  v_cat_travel uuid;
  v_bud jsonb;
  v_top jsonb;
BEGIN
  INSERT INTO auth.users (id, email) VALUES (v_head, 'ai_head@test.local'), (v_member, 'ai_mem@test.local');
  INSERT INTO public.profiles (id, name) VALUES (v_head, 'AI Head'), (v_member, 'AI Member')
  ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name;
  INSERT INTO public.families (id, name) VALUES (v_fam, 'AI Test Fam');
  INSERT INTO public.family_members (family_id, user_id, role) VALUES
    (v_fam, v_head, 'primary_head'),
    (v_fam, v_member, 'member');

  SELECT id INTO v_cat_food FROM public.categories WHERE family_id IS NULL AND name = 'Food' LIMIT 1;
  SELECT id INTO v_cat_travel FROM public.categories WHERE family_id IS NULL AND name = 'Travel' LIMIT 1;

  -- Family-wide budget (member_id NULL) and member budget
  INSERT INTO public.budgets (family_id, category_id, month, amount, member_id) VALUES
    (v_fam, v_cat_food, '2026-12', 5000.00, NULL),
    (v_fam, v_cat_travel, '2026-12', 2000.00, v_member);

  INSERT INTO public.transactions (family_id, user_id, type, amount, category_id, occurred_at, status, is_demo) VALUES
    (v_fam, v_head, 'expense', 300.00, v_cat_travel, '2026-12-05T10:00:00+05:30', 'confirmed', false),
    (v_fam, v_head, 'expense', 1200.00, v_cat_food, '2026-12-05T12:00:00+05:30', 'confirmed', false),
    (v_fam, v_head, 'expense', 9999.00, v_cat_food, '2026-12-05T13:00:00+05:30', 'confirmed', true);

  -- Member sees only their own member budget, not family-wide budget
  PERFORM set_config('request.jwt.claim.sub', v_member::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  v_bud := public.ai_query_budget_status('2026-12');
  IF jsonb_array_length(v_bud->'budgets') <> 1 OR (v_bud->'budgets'->0->>'limit')::numeric <> 2000 THEN
    RAISE EXCEPTION 'FAIL: member should only see own member budget, got %', v_bud;
  END IF;

  -- Top categories sorted descending by net_spend and excludes demo (Food=1200, Travel=300)
  v_top := public.ai_query_top_categories('2026-12-01T00:00:00+05:30', '2026-12-31T23:59:59+05:30', 5);
  IF (v_top->'categories'->0->>'category') <> 'Food' OR (v_top->'categories'->0->>'net_spend')::numeric <> 1200 THEN
    RAISE EXCEPTION 'FAIL: top categories sorting/demo exclusion failed: %', v_top;
  END IF;

  RAISE NOTICE 'PASS: Phase 7 AI query contract tests passed';
END;
$$;

ROLLBACK;
