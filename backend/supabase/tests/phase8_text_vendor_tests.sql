-- XpenZa Phase 8: Server Validation & Vendor Rule Permission Tests (PASS/FAIL, rolled back)
-- Run in Supabase SQL Editor after 0011_text_capture_and_vendor_rules.sql.

BEGIN;

DO $$
DECLARE
  v_head uuid := '11111111-1111-1111-1111-111111111111';
  v_member uuid := '33333333-3333-3333-3333-333333333333';
  v_family uuid := 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
  v_other_family uuid := 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
  v_cat_fuel uuid;
  v_cat_food uuid;
  v_other_cat uuid := 'cccccccc-cccc-cccc-cccc-cccccccccccc';
  v_tx1 public.transactions%ROWTYPE;
  v_tx2 public.transactions%ROWTYPE;
  v_cid uuid := gen_random_uuid();
BEGIN
  INSERT INTO auth.users (id, email) VALUES
    (v_head, 'p8_head@test.local'),
    (v_member, 'p8_member@test.local')
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.profiles (id, name) VALUES
    (v_head, 'Head'),
    (v_member, 'Member')
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.families (id, name) VALUES
    (v_family, 'Phase 8 Family'),
    (v_other_family, 'Other Family');

  INSERT INTO public.family_members (user_id, family_id, role) VALUES
    (v_head, v_family, 'primary_head'),
    (v_member, v_family, 'member');

  INSERT INTO public.categories (id, family_id, name)
  VALUES (v_other_cat, v_other_family, 'SecretOtherCat');

  SELECT id INTO v_cat_fuel FROM public.categories WHERE family_id IS NULL AND name = 'Fuel' LIMIT 1;
  SELECT id INTO v_cat_food FROM public.categories WHERE family_id IS NULL AND name = 'Food' LIMIT 1;

  SET LOCAL ROLE authenticated;

  -- 3. save_captured_expense rechecks category, vendor, amount, and client_id
  PERFORM set_config('request.jwt.claim.sub', v_member::text, true);

  BEGIN
    PERFORM public.save_captured_expense(
      gen_random_uuid(), 200.00, v_other_cat, NULL, now(), 'UPI', 'Bad cat', false, 'confirmed', 'text'
    );
    RAISE EXCEPTION 'FAIL: should reject category from another family';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM LIKE 'FAIL:%' THEN RAISE; END IF;
    RAISE NOTICE 'PASS: save_captured_expense rejected foreign category';
  END;

  BEGIN
    PERFORM public.save_captured_expense(
      gen_random_uuid(), 200.00, v_cat_fuel, gen_random_uuid(), now(), 'UPI', 'Bad vendor', false, 'confirmed', 'text'
    );
    RAISE EXCEPTION 'FAIL: should reject unknown vendor_id';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM LIKE 'FAIL:%' THEN RAISE; END IF;
    RAISE NOTICE 'PASS: save_captured_expense rejected invalid vendor_id';
  END;

  v_tx1 := public.save_captured_expense(
    v_cid, 200.00, v_cat_fuel, NULL, now(), 'UPI', 'Petrol', false, 'confirmed', 'text'
  );
  v_tx2 := public.save_captured_expense(
    v_cid, 200.00, v_cat_fuel, NULL, now(), 'UPI', 'Petrol', false, 'confirmed', 'text'
  );
  ASSERT v_tx1.id = v_tx2.id, 'FAIL: duplicate client_id saved twice';
  RAISE NOTICE 'PASS: save_captured_expense validated inputs and prevented duplicate save';

  -- 6. Member can create a NEW vendor rule, but CANNOT change an EXISTING vendor rule
  PERFORM public.save_vendor_rule('raju chai', NULL, v_cat_food);
  RAISE NOTICE 'PASS: Member created new vendor rule';

  BEGIN
    PERFORM public.save_vendor_rule('raju chai', NULL, v_cat_fuel);
    RAISE EXCEPTION 'FAIL: Member should not be able to update existing vendor rule';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM NOT LIKE '%Only family heads can change an existing vendor rule%' THEN
      RAISE EXCEPTION 'FAIL: unexpected error %', SQLERRM;
    END IF;
    RAISE NOTICE 'PASS: Member blocked from changing existing vendor rule';
  END;

  -- Head CAN update an existing vendor rule
  PERFORM set_config('request.jwt.claim.sub', v_head::text, true);
  PERFORM public.save_vendor_rule('raju chai', NULL, v_cat_fuel);
  RAISE NOTICE 'PASS: Primary head updated existing vendor rule';

  RESET ROLE;
  RAISE NOTICE 'ALL PHASE 8 TEXT & VENDOR TESTS PASSED';
END $$;

ROLLBACK;
