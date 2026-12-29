-- Phase 15 SQL PASS/FAIL Verification Tests (rolls back all changes)
BEGIN;

DO $$
DECLARE
  v_head uuid := gen_random_uuid();
  v_member uuid := gen_random_uuid();
  v_fam_id uuid := gen_random_uuid();
  v_res jsonb;
BEGIN
  INSERT INTO auth.users (id, email) VALUES (v_head, 'p15-head@xpenza.local'), (v_member, 'p15-mem@xpenza.local');
  INSERT INTO public.profiles (id, name) VALUES (v_head, 'Head15'), (v_member, 'Member15')
  ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name;
  INSERT INTO public.families (id, name) VALUES (v_fam_id, 'P15 Family');
  INSERT INTO public.family_members (family_id, user_id, role)
  VALUES (v_fam_id, v_head, 'primary_head'), (v_fam_id, v_member, 'member');

  -- 1. Head registers device token & seeds 3-month demo data
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_head::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('role', 'authenticated', true);

  PERFORM public.register_device_token('fcm-test-token-123', 'android');
  ASSERT EXISTS (SELECT 1 FROM public.device_tokens WHERE user_id = v_head AND token = 'fcm-test-token-123'), 'FAIL: device token missing';

  v_res := public.seed_demo_data();
  ASSERT (v_res->>'inserted')::int = 30, 'FAIL: expected 30 seeded demo rows';

  -- 2. Primary head with active member cannot delete account before transferring headship
  BEGIN
    PERFORM public.delete_my_account();
    RAISE EXCEPTION 'FAIL: head with other members should be blocked from deleting account';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM NOT LIKE '%Transfer Primary headship%' THEN RAISE; END IF;
  END;

  -- 3. Member can delete their own account cleanly
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_member::text, 'role', 'authenticated')::text, true);
  v_res := public.delete_my_account();
  ASSERT (v_res->>'deleted')::boolean = true, 'FAIL: member account deletion failed';

  RAISE NOTICE 'PASS: All Phase 15 Release SQL tests passed!';
END $$;

ROLLBACK;
