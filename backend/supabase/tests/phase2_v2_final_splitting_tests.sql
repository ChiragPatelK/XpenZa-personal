-- Phase 2 (V2 Final): Family Expense Splitting Engine Tests (Rollback safe)
BEGIN;

DO $$
DECLARE
  v_chirag uuid := gen_random_uuid();
  v_bhavy uuid := gen_random_uuid();
  v_priya uuid := gen_random_uuid();
  v_fam uuid := gen_random_uuid();
  v_cat uuid;
  v_cid uuid := gen_random_uuid();
  v_res jsonb;
  v_res_dup jsonb;
BEGIN
  INSERT INTO auth.users (id, email) VALUES
    (v_chirag, 'split_c@test.local'),
    (v_bhavy, 'split_b@test.local'),
    (v_priya, 'split_p@test.local');
  INSERT INTO public.profiles (id, name) VALUES
    (v_chirag, 'Chirag'),
    (v_bhavy, 'Bhavy'),
    (v_priya, 'Priya')
  ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name;

  INSERT INTO public.families (id, name, visibility) VALUES (v_fam, 'Split Test Fam', 'everyone_sees_all');
  INSERT INTO public.family_members (family_id, user_id, role) VALUES
    (v_fam, v_chirag, 'primary_head'),
    (v_fam, v_bhavy, 'member'),
    (v_fam, v_priya, 'member');

  SELECT id INTO v_cat FROM public.categories WHERE family_id IS NULL AND name = 'Food' LIMIT 1;

  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_chirag::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('role', 'authenticated', true);

  -- 1. Uneven equal split: ₹100 / 3 = 33.34 + 33.33 + 33.33
  v_res := public.save_shared_expense(
    v_cid,
    100.00,
    v_cat,
    now(),
    v_chirag,
    'equal',
    jsonb_build_array(
      jsonb_build_object('user_id', v_chirag, 'share_amount', 33.34),
      jsonb_build_object('user_id', v_bhavy, 'share_amount', 33.33),
      jsonb_build_object('user_id', v_priya, 'share_amount', 33.33)
    ),
    'UPI',
    'Family dinner',
    false
  );
  ASSERT (v_res->>'duplicate')::boolean = false, 'FAIL: initial save should not be duplicate';
  ASSERT (SELECT COUNT(*) FROM public.transaction_shares WHERE transaction_id = (v_res->'transaction'->>'id')::uuid) = 3,
    'FAIL: expected 3 shares';

  -- 2. Idempotent retry with same p_client_id
  v_res_dup := public.save_shared_expense(
    v_cid, 100.00, v_cat, now(), v_chirag, 'equal',
    jsonb_build_array(
      jsonb_build_object('user_id', v_chirag, 'share_amount', 33.34),
      jsonb_build_object('user_id', v_bhavy, 'share_amount', 33.33),
      jsonb_build_object('user_id', v_priya, 'share_amount', 33.33)
    )
  );
  ASSERT (v_res_dup->>'duplicate')::boolean = true, 'FAIL: retry must return duplicate=true';

  -- 3. Private expense cannot be split
  BEGIN
    PERFORM public.save_shared_expense(
      gen_random_uuid(), 100.00, v_cat, now(), v_chirag, 'equal',
      jsonb_build_array(
        jsonb_build_object('user_id', v_chirag, 'share_amount', 50.00),
        jsonb_build_object('user_id', v_bhavy, 'share_amount', 50.00)
      ),
      'UPI', 'Private', true
    );
    RAISE EXCEPTION 'FAIL: private split should fail';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM LIKE 'FAIL:%' THEN RAISE; END IF;
  END;

  -- 4. Mismatched share sum must fail
  BEGIN
    PERFORM public.save_shared_expense(
      gen_random_uuid(), 100.00, v_cat, now(), v_chirag, 'custom',
      jsonb_build_array(
        jsonb_build_object('user_id', v_chirag, 'share_amount', 60.00),
        jsonb_build_object('user_id', v_bhavy, 'share_amount', 30.00)
      )
    );
    RAISE EXCEPTION 'FAIL: mismatched share sum should fail';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM LIKE 'FAIL:%' THEN RAISE; END IF;
  END;

  RAISE NOTICE 'PASS: Phase 2 Family Expense Splitting SQL tests passed';
END $$;

ROLLBACK;
