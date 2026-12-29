-- XpenZa V2 Phase 3: Demo Data Isolation

ALTER TABLE public.transactions
  ADD COLUMN IF NOT EXISTS is_demo boolean NOT NULL DEFAULT false;

-- Replace seed_demo_data() so all demo rows are tagged is_demo = true and idempotent (no duplicates on repeat)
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
  v_cid uuid;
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

  FOR v_day IN 0..89 BY 3
  LOOP
    -- Deterministic UUID per (user, family, day) so repeated seeding never duplicates
    v_cid := md5(v_uid::text || ':' || v_fam_id::text || ':demo:' || v_day::text)::uuid;
    IF NOT EXISTS (SELECT 1 FROM public.transactions WHERE client_id = v_cid) THEN
      INSERT INTO public.transactions (
        client_id, user_id, family_id, type, amount, occurred_at,
        category_id, payment_method, note, status, is_demo
      )
      VALUES (
        v_cid,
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
          WHEN 0 THEN 'Swiggy (Demo)'
          WHEN 1 THEN 'Zepto (Demo)'
          WHEN 2 THEN 'HPCL Fuel (Demo)'
          WHEN 3 THEN 'Airtel Fiber (Demo)'
          ELSE 'Amazon (Demo)'
        END,
        'confirmed',
        true
      );
      v_inserted := v_inserted + 1;
    END IF;
  END LOOP;

  RETURN jsonb_build_object('inserted', v_inserted);
END;
$$;

-- Explicit reset limited strictly to tagged demo records (never touches genuine or ambiguous history)
CREATE OR REPLACE FUNCTION public.reset_demo_data()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_deleted int := 0;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  DELETE FROM public.transactions
  WHERE user_id = v_uid
    AND is_demo = true;
  GET DIAGNOSTICS v_deleted = ROW_COUNT;

  RETURN jsonb_build_object('deleted', v_deleted);
END;
$$;

REVOKE ALL ON FUNCTION public.seed_demo_data() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.seed_demo_data() TO authenticated;
REVOKE ALL ON FUNCTION public.reset_demo_data() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reset_demo_data() TO authenticated;
