-- XpenZa Phase 4: Family RPC & Role Tests (PASS/FAIL, rolled back)
-- Run in Supabase SQL Editor after 0006_family_rpcs.sql.

BEGIN;

DO $$
DECLARE
  v_head uuid := '11111111-1111-1111-1111-111111111111';
  v_cohead uuid := '22222222-2222-2222-2222-222222222222';
  v_member uuid := '33333333-3333-3333-3333-333333333333';
  v_outsider uuid := '44444444-4444-4444-4444-444444444444';
  v_res jsonb;
  v_family_id uuid;
  v_code text;
  v_expired_code text := 'EXPRD123';
  v_count int;
  v_note text;
  v_amount numeric(12,2);
  v_i int;
BEGIN
  INSERT INTO auth.users (id, email) VALUES
    (v_head, 'p4_head@test.local'),
    (v_cohead, 'p4_cohead@test.local'),
    (v_member, 'p4_member@test.local'),
    (v_outsider, 'p4_outsider@test.local')
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.profiles (id, name) VALUES
    (v_head, 'Head'),
    (v_cohead, 'CoHead'),
    (v_member, 'Member'),
    (v_outsider, 'Outsider')
  ON CONFLICT (id) DO NOTHING;

  SET LOCAL ROLE authenticated;

  -- 1. Head creates family
  PERFORM set_config('request.jwt.claim.sub', v_head::text, true);
  v_res := public.create_family('Sharma Family', 'Father');
  v_family_id := (v_res ->> 'family_id')::uuid;
  v_code := v_res ->> 'code';
  ASSERT v_family_id IS NOT NULL AND char_length(v_code) = 8, 'FAIL: create_family';
  RAISE NOTICE 'PASS: create_family';

  -- 2. Co-head & Member join via code
  PERFORM set_config('request.jwt.claim.sub', v_cohead::text, true);
  PERFORM public.join_family_by_code(v_code, 'Mother');
  PERFORM set_config('request.jwt.claim.sub', v_member::text, true);
  PERFORM public.join_family_by_code(v_code, 'Son');
  RAISE NOTICE 'PASS: join_family_by_code';

  -- 3. Head appoints Co-head; second co-head fails
  PERFORM set_config('request.jwt.claim.sub', v_head::text, true);
  PERFORM public.set_member_role(v_cohead, 'co_head');
  BEGIN
    PERFORM public.set_member_role(v_member, 'co_head');
    RAISE EXCEPTION 'FAIL: second co_head should be rejected';
  EXCEPTION WHEN unique_violation THEN
    RAISE NOTICE 'PASS: second co_head rejected';
  END;

  -- 4. Member & Co-head cannot reset invite or change visibility
  PERFORM set_config('request.jwt.claim.sub', v_member::text, true);
  BEGIN
    PERFORM public.reset_family_invite();
    RAISE EXCEPTION 'FAIL: member should not reset invite';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM LIKE 'FAIL:%' THEN RAISE; END IF;
    RAISE NOTICE 'PASS: member blocked from reset_family_invite';
  END;

  PERFORM set_config('request.jwt.claim.sub', v_cohead::text, true);
  BEGIN
    PERFORM public.set_family_visibility('everyone_sees_all');
    RAISE EXCEPTION 'FAIL: co_head should not change visibility';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM LIKE 'FAIL:%' THEN RAISE; END IF;
    RAISE NOTICE 'PASS: co_head blocked from set_family_visibility';
  END;

  -- 5. Outsider cannot manage family; expired code fails; 5 wrong attempts lock user
  PERFORM set_config('request.jwt.claim.sub', v_outsider::text, true);
  BEGIN
    PERFORM public.set_member_role(v_member, 'member');
    RAISE EXCEPTION 'FAIL: outsider should not manage roles';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM LIKE 'FAIL:%' THEN RAISE; END IF;
    RAISE NOTICE 'PASS: outsider blocked from set_member_role';
  END;

  RESET ROLE;
  INSERT INTO public.family_invites (family_id, code, expires_at)
  VALUES (v_family_id, v_expired_code, now() - interval '1 hour');
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claim.sub', v_outsider::text, true);

  v_res := public.join_family_by_code(v_expired_code, 'Guest');
  ASSERT (v_res ->> 'ok')::boolean = false AND (v_res ->> 'error') LIKE '%expired%',
    format('FAIL: expired code should fail, got %s', v_res);
  RAISE NOTICE 'PASS: expired invite code rejected';

  FOR v_i IN 1..4 LOOP
    v_res := public.join_family_by_code('BADCODE1', 'Guest');
    ASSERT (v_res ->> 'ok')::boolean = false, 'FAIL: bad code should return ok=false';
  END LOOP;

  v_res := public.join_family_by_code(v_code, 'Guest');
  ASSERT (v_res ->> 'ok')::boolean = false
    AND (v_res ->> 'error') LIKE '%Too many wrong invite code attempts%',
    format('FAIL: locked outsider should be rate limited, got %s', v_res);
  RAISE NOTICE 'PASS: rate limit triggered after 5 wrong attempts';

  -- 6. Member records a private expense, then leaves -> access ends, amount stays, note scrubbed
  PERFORM set_config('request.jwt.claim.sub', v_member::text, true);
  INSERT INTO public.transactions (user_id, family_id, type, amount, note, is_private)
  VALUES (v_member, v_family_id, 'expense', 750.00, 'Private gift', true);

  PERFORM public.leave_family();
  SELECT count(*) INTO v_count FROM public.families WHERE id = v_family_id;
  ASSERT v_count = 0, 'FAIL: left member still sees family';
  RAISE NOTICE 'PASS: leaving ends family access immediately';

  RESET ROLE;
  SELECT amount, note INTO v_amount, v_note
  FROM public.transactions
  WHERE user_id = v_member AND family_id = v_family_id;
  ASSERT v_amount = 750.00 AND v_note IS NULL, 'FAIL: private note not scrubbed or amount missing';
  RAISE NOTICE 'PASS: past expense amount preserved without private details';

  -- 7. Rejoining works after leaving
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claim.sub', v_member::text, true);
  PERFORM public.join_family_by_code(v_code, 'Son');
  SELECT count(*) INTO v_count FROM public.families WHERE id = v_family_id;
  ASSERT v_count = 1, 'FAIL: rejoining did not restore family membership';
  RAISE NOTICE 'PASS: rejoining works after leaving';

  RESET ROLE;
  RAISE NOTICE 'ALL PHASE 4 FAMILY TESTS PASSED';
END $$;

ROLLBACK;
