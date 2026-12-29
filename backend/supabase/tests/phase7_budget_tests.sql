-- XpenZa Phase 7: Budget Roles, Member Budgets, Privacy & DB Alert Tests (PASS/FAIL, rolled back)
-- Run in Supabase SQL Editor after 0010_member_budgets.sql.

BEGIN;

DO $$
DECLARE
  v_head uuid := '11111111-1111-1111-1111-111111111111';
  v_cohead uuid := '22222222-2222-2222-2222-222222222222';
  v_member uuid := '33333333-3333-3333-3333-333333333333';
  v_family uuid := 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
  v_cat_fuel uuid;
  v_cat_food uuid;
  v_month text := to_char(now() AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM');
  v_count int;
BEGIN
  INSERT INTO auth.users (id, email) VALUES
    (v_head, 'p7_head@test.local'),
    (v_cohead, 'p7_cohead@test.local'),
    (v_member, 'p7_member@test.local')
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.profiles (id, name) VALUES
    (v_head, 'Head'),
    (v_cohead, 'CoHead'),
    (v_member, 'Member')
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.families (id, name, visibility)
  VALUES (v_family, 'Phase 7 Family', 'everyone_sees_all');

  INSERT INTO public.family_members (user_id, family_id, role) VALUES
    (v_head, v_family, 'primary_head'),
    (v_cohead, v_family, 'co_head'),
    (v_member, v_family, 'member');

  SELECT id INTO v_cat_fuel FROM public.categories WHERE family_id IS NULL AND name = 'Fuel' LIMIT 1;
  SELECT id INTO v_cat_food FROM public.categories WHERE family_id IS NULL AND name = 'Food' LIMIT 1;

  SET LOCAL ROLE authenticated;

  -- 1. Member CANNOT insert budgets; Co-head CAN create family-wide & member-specific budgets
  PERFORM set_config('request.jwt.claim.sub', v_member::text, true);
  BEGIN
    INSERT INTO public.budgets (family_id, member_id, category_id, month, amount)
    VALUES (v_family, NULL, v_cat_fuel, v_month, 1000.00);
    RAISE EXCEPTION 'FAIL: Member should not be able to create budget';
  EXCEPTION WHEN insufficient_privilege THEN
    RAISE NOTICE 'PASS: Member blocked from managing budgets';
  END;

  PERFORM set_config('request.jwt.claim.sub', v_cohead::text, true);
  INSERT INTO public.budgets (family_id, member_id, category_id, month, amount)
  VALUES (v_family, NULL, v_cat_fuel, v_month, 1000.00);
  INSERT INTO public.budgets (family_id, member_id, category_id, month, amount)
  VALUES (v_family, v_member, v_cat_food, v_month, 500.00);
  RAISE NOTICE 'PASS: Co-head created family-wide and member-specific budgets';

  -- 2. Member CANNOT see family-wide budgets (member_id IS NULL), ONLY sees own member budget
  PERFORM set_config('request.jwt.claim.sub', v_member::text, true);
  SELECT count(*) INTO v_count FROM public.budgets WHERE member_id IS NULL;
  ASSERT v_count = 0, format('FAIL: Member saw %s family-wide budgets', v_count);
  SELECT count(*) INTO v_count FROM public.budgets WHERE member_id = v_member;
  ASSERT v_count = 1, format('FAIL: Member should see 1 own budget, saw %s', v_count);
  RAISE NOTICE 'PASS: Family-wide budgets hidden from Member; member budget visible to Member';

  -- 3. Private expense does NOT trigger category budget alerts
  PERFORM public.save_manual_expense(
    gen_random_uuid(), 950.00, v_cat_fuel, now(), 'UPI', 'Private fuel', true
  );
  SELECT count(*) INTO v_count
  FROM public.budget_alert_logs
  WHERE family_id = v_family AND category_id = v_cat_fuel AND month = v_month;
  ASSERT v_count = 0, format('FAIL: Private expense triggered %s category alerts', v_count);
  RAISE NOTICE 'PASS: Private expense excluded from category alerts';

  -- 4. Transfer & flagged entries do NOT trigger category alerts
  INSERT INTO public.transactions (user_id, family_id, type, amount, category_id, status, is_private)
  VALUES
    (v_member, v_family, 'transfer', 900.00, v_cat_fuel, 'confirmed', false),
    (v_member, v_family, 'expense', 900.00, v_cat_fuel, 'flagged', false);
  SELECT count(*) INTO v_count
  FROM public.budget_alert_logs
  WHERE family_id = v_family AND category_id = v_cat_fuel AND month = v_month;
  ASSERT v_count = 0, 'FAIL: Transfer or flagged entry triggered budget alert';
  RAISE NOTICE 'PASS: Transfers and flagged entries excluded from budget alerts';

  -- 5. Non-private expense at 85% triggers 80% alert ONCE; second expense to 110% triggers 100% alert ONCE
  PERFORM public.save_manual_expense(
    gen_random_uuid(), 850.00, v_cat_fuel, now(), 'UPI', 'Petrol 1', false
  );
  -- Member cannot see family-wide alert log; Co-head sees 1 (80%)
  SELECT count(*) INTO v_count
  FROM public.budget_alert_logs
  WHERE family_id = v_family AND category_id = v_cat_fuel AND month = v_month AND member_id IS NULL;
  ASSERT v_count = 0, 'FAIL: Member should not see family-wide alert logs';

  PERFORM set_config('request.jwt.claim.sub', v_cohead::text, true);
  SELECT count(*) INTO v_count
  FROM public.budget_alert_logs
  WHERE family_id = v_family AND category_id = v_cat_fuel AND month = v_month AND member_id IS NULL AND threshold = 80;
  ASSERT v_count = 1, 'FAIL: 80% alert should fire once';

  PERFORM set_config('request.jwt.claim.sub', v_member::text, true);
  PERFORM public.save_manual_expense(
    gen_random_uuid(), 250.00, v_cat_fuel, now(), 'UPI', 'Petrol 2', false
  );
  PERFORM set_config('request.jwt.claim.sub', v_cohead::text, true);
  SELECT count(*) INTO v_count
  FROM public.budget_alert_logs
  WHERE family_id = v_family AND category_id = v_cat_fuel AND month = v_month AND member_id IS NULL;
  ASSERT v_count = 2, format('FAIL: Expected 2 alerts (80 and 100), got %s', v_count);
  RAISE NOTICE 'PASS: DB calculated 80%% and 100%% alerts once each (visible to heads only)';

  RESET ROLE;
  RAISE NOTICE 'ALL PHASE 7 BUDGET TESTS PASSED';
END $$;

ROLLBACK;
