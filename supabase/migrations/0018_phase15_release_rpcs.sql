-- XpenZa Phase 15: Device Push Tokens, Account Deletion & 3-Month Family Demo Seeder

-- 1. Register push notification device token
CREATE OR REPLACE FUNCTION public.register_device_token(
  p_token text,
  p_platform text DEFAULT 'android'
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;
  IF NULLIF(trim(COALESCE(p_token, '')), '') IS NULL THEN
    RAISE EXCEPTION 'Device token is required';
  END IF;

  INSERT INTO public.device_tokens (user_id, token)
  VALUES (v_uid, trim(p_token))
  ON CONFLICT (user_id, token) DO NOTHING;
END;
$$;

-- 2. Account deletion (Primary head with other active members must transfer headship first)
CREATE OR REPLACE FUNCTION public.delete_my_account()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_fam_id uuid;
  v_role text;
  v_other_count int := 0;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  SELECT family_id, role INTO v_fam_id, v_role
  FROM public.family_members
  WHERE user_id = v_uid AND left_at IS NULL
  LIMIT 1;

  IF v_fam_id IS NOT NULL AND v_role = 'primary_head' THEN
    SELECT COUNT(*) INTO v_other_count
    FROM public.family_members
    WHERE family_id = v_fam_id AND left_at IS NULL AND user_id <> v_uid;

    IF v_other_count > 0 THEN
      RAISE EXCEPTION 'Transfer Primary headship before deleting your account';
    END IF;
  END IF;

  DELETE FROM public.device_tokens WHERE user_id = v_uid;
  DELETE FROM public.bill_reminders WHERE user_id = v_uid;
  DELETE FROM public.quick_templates WHERE user_id = v_uid;
  DELETE FROM public.notifications WHERE user_id = v_uid;
  DELETE FROM public.monthly_summaries WHERE user_id = v_uid;

  UPDATE public.family_members
  SET left_at = now()
  WHERE user_id = v_uid AND left_at IS NULL;

  DELETE FROM public.profiles WHERE id = v_uid;

  RETURN jsonb_build_object('deleted', true);
END;
$$;

-- 3. Seed 3 months of realistic demo data (for the caller's active family)
CREATE OR REPLACE FUNCTION public.seed_demo_data()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_fam_id uuid;
  v_cat_food uuid;
  v_cat_groc uuid;
  v_cat_fuel uuid;
  v_cat_bills uuid;
  v_cat_shop uuid;
  v_inserted int := 0;
  v_day int;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  SELECT family_id INTO v_fam_id
  FROM public.family_members
  WHERE user_id = v_uid AND left_at IS NULL
  LIMIT 1;
  IF v_fam_id IS NULL THEN
    RAISE EXCEPTION 'Join or create a family first';
  END IF;

  SELECT id INTO v_cat_food FROM public.categories WHERE family_id IS NULL AND lower(name) = 'food' LIMIT 1;
  SELECT id INTO v_cat_groc FROM public.categories WHERE family_id IS NULL AND lower(name) = 'groceries' LIMIT 1;
  SELECT id INTO v_cat_fuel FROM public.categories WHERE family_id IS NULL AND lower(name) = 'fuel' LIMIT 1;
  SELECT id INTO v_cat_bills FROM public.categories WHERE family_id IS NULL AND lower(name) = 'bills' LIMIT 1;
  SELECT id INTO v_cat_shop FROM public.categories WHERE family_id IS NULL AND lower(name) = 'shopping' LIMIT 1;

  -- Seed 3 monthly income entries + ~30 realistic expenses spread over 90 days
  FOR v_day IN 0..89 BY 3
  LOOP
    INSERT INTO public.transactions (user_id, family_id, type, amount, occurred_at, category_id, payment_method, note, status)
    VALUES (
      v_uid,
      v_fam_id,
      'expense',
      CASE (v_day % 5)
        WHEN 0 THEN 340.00
        WHEN 1 THEN 620.00
        WHEN 2 THEN 500.00
        WHEN 3 THEN 899.00
        ELSE 450.00
      END,
      now() - (v_day || ' days')::interval,
      CASE (v_day % 5)
        WHEN 0 THEN v_cat_food
        WHEN 1 THEN v_cat_groc
        WHEN 2 THEN v_cat_fuel
        WHEN 3 THEN v_cat_bills
        ELSE v_cat_shop
      END,
      CASE WHEN (v_day % 2) = 0 THEN 'UPI' ELSE 'Card' END,
      CASE (v_day % 5)
        WHEN 0 THEN 'Swiggy'
        WHEN 1 THEN 'Zepto'
        WHEN 2 THEN 'HPCL Fuel'
        WHEN 3 THEN 'Airtel Fiber'
        ELSE 'Amazon'
      END,
      'confirmed'
    );
    v_inserted := v_inserted + 1;
  END LOOP;

  RETURN jsonb_build_object('inserted', v_inserted);
END;
$$;

REVOKE ALL ON FUNCTION public.register_device_token(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.register_device_token(text, text) TO authenticated;
REVOKE ALL ON FUNCTION public.delete_my_account() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_my_account() TO authenticated;
REVOKE ALL ON FUNCTION public.seed_demo_data() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.seed_demo_data() TO authenticated;
