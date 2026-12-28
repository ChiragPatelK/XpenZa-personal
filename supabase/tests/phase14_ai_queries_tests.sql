-- Phase 14 SQL PASS/FAIL Verification Tests (rolls back all changes)
BEGIN;

DO $$
DECLARE
  v_head uuid := gen_random_uuid();
  v_member uuid := gen_random_uuid();
  v_fam_id uuid := gen_random_uuid();
  v_cat_food uuid;
  v_res jsonb;
BEGIN
  SELECT id INTO v_cat_food FROM public.categories WHERE family_id IS NULL AND lower(name) = 'food' LIMIT 1;

  INSERT INTO auth.users (id, email) VALUES (v_head, 'p14-head@xpenza.local'), (v_member, 'p14-mem@xpenza.local');
  INSERT INTO public.profiles (id, name) VALUES (v_head, 'Head'), (v_member, 'Member')
  ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name;
  INSERT INTO public.families (id, name) VALUES (v_fam_id, 'P14 Family');
  INSERT INTO public.family_members (family_id, user_id, role)
  VALUES (v_fam_id, v_head, 'primary_head'), (v_fam_id, v_member, 'member');

  -- Head creates a PRIVATE ₹777 Food expense at SecretCafe
  INSERT INTO public.transactions (user_id, family_id, type, amount, occurred_at, category_id, note, is_private)
  VALUES (v_head, v_fam_id, 'expense', 777.00, now(), v_cat_food, 'SecretCafe', true);

  -- Head creates a personal bill reminder
  INSERT INTO public.bill_reminders (user_id, name, amount, frequency, next_due)
  VALUES (v_head, 'SecretBill', 999.00, 'monthly', current_date + 2);

  -- Switch to Member
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_member::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('role', 'authenticated', true);

  -- 1. Member cannot search Head's private vendor
  v_res := public.ai_query_vendor_spend('SecretCafe', now() - interval '1 day', now() + interval '1 day');
  ASSERT (v_res->>'found')::boolean = false, 'FAIL: member must not find private vendor';

  -- 2. Member querying Food category must NOT include Head's private ₹777 Food expense
  v_res := public.ai_query_spend_summary(now() - interval '1 day', now() + interval '1 day', 'Food', 'family');
  ASSERT (v_res->>'net_spend')::numeric = 0, 'FAIL: member must not see private Food spend';

  -- 3. Member querying upcoming bills must NOT see Head's personal bill reminder
  v_res := public.ai_query_upcoming_bills(7);
  ASSERT jsonb_array_length(v_res->'bills') = 0, 'FAIL: member must not see head bill reminders';

  RAISE NOTICE 'PASS: All Phase 14 AI Query SQL tests passed!';
END $$;

ROLLBACK;
