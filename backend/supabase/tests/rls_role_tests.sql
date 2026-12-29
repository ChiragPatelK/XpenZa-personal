-- XpenZa Phase 2: RLS & Role Verification Script
-- Run in Supabase SQL Editor. Wrapped in BEGIN/ROLLBACK so no test rows persist.

BEGIN;

DO $$
DECLARE
  v_head uuid := '11111111-1111-1111-1111-111111111111';
  v_cohead uuid := '22222222-2222-2222-2222-222222222222';
  v_member uuid := '33333333-3333-3333-3333-333333333333';
  v_outsider uuid := '44444444-4444-4444-4444-444444444444';
  v_family uuid := 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
  v_cat_fuel uuid;
  v_count int;
  v_note text;
  v_amount numeric(12,2);
BEGIN
  -- 1. Verify 12 default categories exist
  SELECT count(*) INTO v_count FROM public.categories WHERE family_id IS NULL;
  ASSERT v_count >= 12, format('Expected >= 12 default categories, got %s', v_count);

  -- Seed auth.users + profiles + family + members as postgres
  INSERT INTO auth.users (id, email) VALUES
    (v_head, 'head@test.local'),
    (v_cohead, 'cohead@test.local'),
    (v_member, 'member@test.local'),
    (v_outsider, 'outsider@test.local')
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.profiles (id, name) VALUES
    (v_head, 'Primary Head'),
    (v_cohead, 'Co Head'),
    (v_member, 'Family Member'),
    (v_outsider, 'Outsider')
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.families (id, name, visibility)
  VALUES (v_family, 'Test Family', 'private_by_default');

  INSERT INTO public.family_members (user_id, family_id, role, relation) VALUES
    (v_head, v_family, 'primary_head', 'Parent'),
    (v_cohead, v_family, 'co_head', 'Parent'),
    (v_member, v_family, 'member', 'Child');

  SELECT id INTO v_cat_fuel FROM public.categories WHERE family_id IS NULL AND name = 'Fuel' LIMIT 1;

  -- Seed a private transaction by Primary Head and a public transaction by Member
  INSERT INTO public.transactions (id, user_id, family_id, type, amount, category_id, note, is_private)
  VALUES
    ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', v_head, v_family, 'expense', 500.00, v_cat_fuel, 'Secret gift', true),
    ('cccccccc-cccc-cccc-cccc-cccccccccccc', v_member, v_family, 'expense', 200.00, v_cat_fuel, 'Petrol', false);

  -- Seed an in-family loan between Head and Member
  INSERT INTO public.loans (id, family_id, lender_id, borrower_id, amount, reason, status)
  VALUES ('dddddddd-dddd-dddd-dddd-dddddddddddd', v_family, v_head, v_member, 1000.00, 'Books', 'pending');

  -- 2. Verify partial unique index prevents second active co_head
  BEGIN
    INSERT INTO public.family_members (user_id, family_id, role)
    VALUES (v_outsider, v_family, 'co_head');
    RAISE EXCEPTION 'Should not allow a second active co_head';
  EXCEPTION WHEN unique_violation THEN
    -- expected
  END;

  -- Switch to authenticated role for RLS checks
  SET LOCAL ROLE authenticated;

  -- 3. Test Member permissions (private_by_default)
  PERFORM set_config('request.jwt.claim.sub', v_member::text, true);
  SELECT count(*) INTO v_count FROM public.transactions;
  ASSERT v_count = 1, format('Member should see only 1 own tx, saw %s', v_count);

  -- Member cannot insert a budget
  BEGIN
    INSERT INTO public.budgets (family_id, category_id, month, amount)
    VALUES (v_family, v_cat_fuel, '2026-12', 3000);
    RAISE EXCEPTION 'Member should not be able to create budget';
  EXCEPTION WHEN insufficient_privilege THEN
    -- expected
  END;

  -- Member cannot view family_invites
  SELECT count(*) INTO v_count FROM public.family_invites;
  ASSERT v_count = 0, 'Member should not see family_invites';

  -- 4. Test Co-head permissions
  PERFORM set_config('request.jwt.claim.sub', v_cohead::text, true);
  -- Direct transactions table hides Head's private row
  SELECT count(*) INTO v_count FROM public.transactions;
  ASSERT v_count = 1, format('Co-head direct transactions should hide private row, saw %s', v_count);

  -- visible_transactions() returns Head's private row with amount ONLY (note = NULL)
  SELECT amount, note INTO v_amount, v_note
  FROM public.visible_transactions()
  WHERE id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
  ASSERT v_amount = 500.00 AND v_note IS NULL, 'Co-head should see amount=500 and note=NULL on private tx';

  -- Co-head CAN manage budgets
  INSERT INTO public.budgets (family_id, category_id, month, amount)
  VALUES (v_family, v_cat_fuel, '2026-12', 3000);

  -- Co-head CAN view all family loans
  SELECT count(*) INTO v_count FROM public.loans;
  ASSERT v_count = 1, format('Co-head should view all family loans, saw %s', v_count);

  -- 5. Test Outsider permissions (sees nothing)
  PERFORM set_config('request.jwt.claim.sub', v_outsider::text, true);
  SELECT count(*) INTO v_count FROM public.visible_transactions();
  ASSERT v_count = 0, 'Outsider should see 0 transactions';
  SELECT count(*) INTO v_count FROM public.loans;
  ASSERT v_count = 0, 'Outsider should see 0 loans';

  RESET ROLE;
  RAISE NOTICE 'ALL RLS ROLE TESTS PASSED';
END $$;

ROLLBACK;
