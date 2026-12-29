-- Phase 9 (V2.1): Category icon & color persistence
ALTER TABLE public.categories
  ADD COLUMN IF NOT EXISTS icon TEXT,
  ADD COLUMN IF NOT EXISTS color TEXT;

CREATE OR REPLACE FUNCTION public.create_custom_category(
  p_name TEXT,
  p_icon TEXT DEFAULT NULL,
  p_color TEXT DEFAULT NULL
)
RETURNS public.categories
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_fam_id UUID;
  v_clean TEXT := trim(COALESCE(p_name, ''));
  v_existing public.categories;
  v_created public.categories;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;
  IF length(v_clean) < 1 OR length(v_clean) > 40 THEN
    RAISE EXCEPTION 'Category name must be between 1 and 40 characters';
  END IF;

  SELECT family_id INTO v_fam_id
  FROM public.family_members
  WHERE user_id = v_uid
  LIMIT 1;

  IF v_fam_id IS NULL THEN
    RAISE EXCEPTION 'Join or create a family first';
  END IF;

  SELECT * INTO v_existing
  FROM public.categories c
  WHERE (c.family_id IS NULL OR c.family_id = v_fam_id)
    AND lower(c.name) = lower(v_clean)
  LIMIT 1;

  IF v_existing.id IS NOT NULL THEN
    RETURN v_existing;
  END IF;

  INSERT INTO public.categories (family_id, name, icon, color)
  VALUES (v_fam_id, v_clean, NULLIF(trim(COALESCE(p_icon, '')), ''), NULLIF(trim(COALESCE(p_color, '')), ''))
  RETURNING * INTO v_created;

  RETURN v_created;
END;
$$;

REVOKE ALL ON FUNCTION public.create_custom_category(TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_custom_category(TEXT, TEXT, TEXT) TO authenticated;
