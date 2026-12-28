-- XpenZa V2 Phase 3 SQL Verification Tests (rolls back all changes)
BEGIN;

DO $$
DECLARE
  v_uid uuid := gen_random_uuid();
  v_fam_id uuid := gen_random_uuid();
  v_cat_id uuid;
  v_res jsonb;
BEGIN
  SELECT id INTO v_cat_id FROM public.categories WHERE family_id IS NULL LIMIT 1;

  INSERT INTO auth.users (id, email) VALUES (v_uid, 'v2p3-demo@xpenza.local');
  INSERT INTO public.profiles (id, name) VALUES (v_uid, 'Demo Tester')
  ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name;
  INSERT INTO public.families (id, name) VALUES (v_fam_id, 'V2 P3 Family');
  INSERT INTO public.family_members (family_id, user_id, role) VALUES (v_fam_id, v_uid, 'primary_head');

  -- Genuine expense
  INSERT INTO public.transactions (user_id, family_id, type, amount, occurred_at, category_id, note, is_demo)
  VALUES (v_uid, v_fam_id, 'expense', 250.00, now(), v_cat_id, 'Real Coffee', false);

  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_uid::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('role', 'authenticated', true);

  -- 1. Seed demo data -> inserts 30 rows with is_demo = true
  v_res := public.seed_demo_data();
  ASSERT (v_res->>'inserted')::int = 30, 'FAIL: expected 30 demo rows';

  -- 2. Repeated seeding -> inserts 0 duplicates
  v_res := public.seed_demo_data();
  ASSERT (v_res->>'inserted')::int = 0, 'FAIL: repeated seed must insert 0 duplicates';

  -- 3. Reset demo data -> deletes ONLY is_demo = true, keeps genuine expense
  v_res := public.reset_demo_data();
  ASSERT (v_res->>'deleted')::int = 30, 'FAIL: expected 30 demo rows deleted';
  ASSERT EXISTS (
    SELECT 1 FROM public.transactions WHERE user_id = v_uid AND note = 'Real Coffee' AND is_demo = false
  ), 'FAIL: genuine expense was deleted by reset_demo_data';

  RAISE NOTICE 'PASS: All V2 Phase 3 Demo Isolation SQL tests passed!';
END $$;

ROLLBACK;
