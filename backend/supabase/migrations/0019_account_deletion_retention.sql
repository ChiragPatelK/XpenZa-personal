-- XpenZa V2 Phase 1: Account Deletion with Historical Financial Retention & Anonymization

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS is_deleted boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS deleted_at timestamptz;

-- Prevent handle_new_user() from recreating or overwriting a deleted profile
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, name)
  VALUES (
    NEW.id,
    COALESCE(
      NEW.raw_user_meta_data ->> 'full_name',
      NEW.raw_user_meta_data ->> 'name',
      split_part(COALESCE(NEW.email, ''), '@', 1),
      ''
    )
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

-- Safe account deletion: preserves historical family transactions under anonymized 'Deleted Member'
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
  v_open_loans int := 0;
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

  SELECT COUNT(*) INTO v_open_loans
  FROM public.loans
  WHERE (lender_id = v_uid OR borrower_id = v_uid)
    AND status IN ('pending', 'accepted');

  IF v_open_loans > 0 THEN
    RAISE EXCEPTION 'Settle or close all pending/accepted family loans before deleting your account';
  END IF;

  -- Clean up personal & ephemeral records
  DELETE FROM public.device_tokens WHERE user_id = v_uid;
  DELETE FROM public.bill_reminders WHERE user_id = v_uid;
  DELETE FROM public.quick_templates WHERE user_id = v_uid;
  DELETE FROM public.notifications WHERE user_id = v_uid;
  DELETE FROM public.monthly_summaries WHERE user_id = v_uid;

  UPDATE public.captures
  SET raw_text = NULL,
      document_id = NULL
  WHERE user_id = v_uid;

  DELETE FROM public.documents WHERE user_id = v_uid;

  -- End active family membership
  UPDATE public.family_members
  SET left_at = now()
  WHERE user_id = v_uid AND left_at IS NULL;

  -- Anonymize profile instead of DELETE so historical transactions/totals remain intact
  UPDATE public.profiles
  SET name = 'Deleted Member',
      phone = NULL,
      is_deleted = true,
      deleted_at = now()
  WHERE id = v_uid;

  RETURN jsonb_build_object('deleted', true, 'anonymized', true);
END;
$$;

REVOKE ALL ON FUNCTION public.delete_my_account() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_my_account() TO authenticated;
