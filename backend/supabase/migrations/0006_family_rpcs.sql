-- XpenZa Phase 4: Family RPCs, Invite Rate Limiting, and Immediate Access Revocation

-- Table to track failed invite attempts per user (accessed only via SECURITY DEFINER RPC)
CREATE TABLE IF NOT EXISTS public.invite_attempts (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  failed_count int NOT NULL DEFAULT 0,
  locked_until timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.invite_attempts ENABLE ROW LEVEL SECURITY;

-- Helper: generate random 8-character uppercase alphanumeric code (avoiding ambiguous 0/O, 1/I)
CREATE OR REPLACE FUNCTION public.generate_invite_code()
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_chars text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_code text := '';
  v_i int;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;
  FOR v_i IN 1..8 LOOP
    v_code := v_code || substr(v_chars, 1 + floor(random() * length(v_chars))::int, 1);
  END LOOP;
  RETURN v_code;
END;
$$;

-- 1. Create family (creator becomes primary_head + creates 7-day invite code)
CREATE OR REPLACE FUNCTION public.create_family(
  p_name text,
  p_relation text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_family_id uuid;
  v_code text;
  v_expires timestamptz := now() + interval '7 days';
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;
  IF trim(COALESCE(p_name, '')) = '' THEN
    RAISE EXCEPTION 'Family name is required';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.family_members WHERE user_id = v_uid AND left_at IS NULL
  ) THEN
    RAISE EXCEPTION 'You are already in an active family. Leave it before creating another.';
  END IF;

  INSERT INTO public.families (name)
  VALUES (trim(p_name))
  RETURNING id INTO v_family_id;

  INSERT INTO public.family_members (user_id, family_id, role, relation)
  VALUES (v_uid, v_family_id, 'primary_head', NULLIF(trim(COALESCE(p_relation, '')), ''));

  v_code := public.generate_invite_code();
  INSERT INTO public.family_invites (family_id, code, expires_at)
  VALUES (v_family_id, v_code, v_expires);

  RETURN jsonb_build_object('family_id', v_family_id, 'code', v_code, 'expires_at', v_expires);
END;
$$;

-- 2. Join family by 8-char code (with persistent wrong-attempt rate limiting)
CREATE OR REPLACE FUNCTION public.join_family_by_code(
  p_code text,
  p_relation text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_clean_code text := upper(trim(COALESCE(p_code, '')));
  v_attempt public.invite_attempts%ROWTYPE;
  v_invite public.family_invites%ROWTYPE;
  v_family_name text;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Not authenticated');
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.family_members WHERE user_id = v_uid AND left_at IS NULL
  ) THEN
    RETURN jsonb_build_object(
      'ok', false,
      'error', 'You are already in an active family. Leave it before joining another.'
    );
  END IF;

  SELECT * INTO v_attempt FROM public.invite_attempts WHERE user_id = v_uid;
  IF FOUND AND v_attempt.locked_until IS NOT NULL AND v_attempt.locked_until > now() THEN
    RETURN jsonb_build_object(
      'ok', false,
      'error', 'Too many wrong invite code attempts. Please try again later.'
    );
  END IF;

  IF char_length(v_clean_code) <> 8 THEN
    INSERT INTO public.invite_attempts (user_id, failed_count, locked_until, updated_at)
    VALUES (v_uid, 1, NULL, now())
    ON CONFLICT (user_id) DO UPDATE
      SET failed_count = CASE
            WHEN invite_attempts.locked_until IS NOT NULL AND invite_attempts.locked_until <= now() THEN 1
            ELSE invite_attempts.failed_count + 1
          END,
          locked_until = CASE
            WHEN (CASE WHEN invite_attempts.locked_until IS NOT NULL AND invite_attempts.locked_until <= now() THEN 1 ELSE invite_attempts.failed_count + 1 END) >= 5
              THEN now() + interval '15 minutes'
            ELSE NULL
          END,
          updated_at = now();
    RETURN jsonb_build_object('ok', false, 'error', 'Invite code must be 8 characters');
  END IF;

  SELECT * INTO v_invite
  FROM public.family_invites
  WHERE code = v_clean_code
  ORDER BY created_at DESC
  LIMIT 1;

  IF NOT FOUND OR v_invite.expires_at <= now() THEN
    INSERT INTO public.invite_attempts (user_id, failed_count, locked_until, updated_at)
    VALUES (v_uid, 1, NULL, now())
    ON CONFLICT (user_id) DO UPDATE
      SET failed_count = CASE
            WHEN invite_attempts.locked_until IS NOT NULL AND invite_attempts.locked_until <= now() THEN 1
            ELSE invite_attempts.failed_count + 1
          END,
          locked_until = CASE
            WHEN (CASE WHEN invite_attempts.locked_until IS NOT NULL AND invite_attempts.locked_until <= now() THEN 1 ELSE invite_attempts.failed_count + 1 END) >= 5
              THEN now() + interval '15 minutes'
            ELSE NULL
          END,
          updated_at = now();

    IF FOUND AND v_invite.expires_at <= now() THEN
      RETURN jsonb_build_object('ok', false, 'error', 'This invite code has expired');
    END IF;
    RETURN jsonb_build_object('ok', false, 'error', 'Invalid invite code');
  END IF;

  -- Success: reset failed attempts and join as member
  DELETE FROM public.invite_attempts WHERE user_id = v_uid;

  INSERT INTO public.family_members (user_id, family_id, role, relation)
  VALUES (v_uid, v_invite.family_id, 'member', NULLIF(trim(COALESCE(p_relation, '')), ''));

  SELECT name INTO v_family_name FROM public.families WHERE id = v_invite.family_id;

  RETURN jsonb_build_object('ok', true, 'family_id', v_invite.family_id, 'family_name', v_family_name);
END;
$$;

-- 3. Reset invite code (primary_head only)
CREATE OR REPLACE FUNCTION public.reset_family_invite()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_family_id uuid;
  v_code text;
  v_expires timestamptz := now() + interval '7 days';
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  SELECT family_id INTO v_family_id
  FROM public.family_members
  WHERE user_id = v_uid AND left_at IS NULL AND role = 'primary_head'
  LIMIT 1;

  IF v_family_id IS NULL THEN
    RAISE EXCEPTION 'Only the primary head can reset the invite code';
  END IF;

  DELETE FROM public.family_invites WHERE family_id = v_family_id;
  v_code := public.generate_invite_code();
  INSERT INTO public.family_invites (family_id, code, expires_at)
  VALUES (v_family_id, v_code, v_expires);

  RETURN jsonb_build_object('code', v_code, 'expires_at', v_expires);
END;
$$;

-- 4. Set family visibility (primary_head only)
CREATE OR REPLACE FUNCTION public.set_family_visibility(p_visibility text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_family_id uuid;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;
  IF p_visibility NOT IN ('private_by_default', 'everyone_sees_all') THEN
    RAISE EXCEPTION 'Invalid visibility setting';
  END IF;

  SELECT family_id INTO v_family_id
  FROM public.family_members
  WHERE user_id = v_uid AND left_at IS NULL AND role = 'primary_head'
  LIMIT 1;

  IF v_family_id IS NULL THEN
    RAISE EXCEPTION 'Only the primary head can change family visibility';
  END IF;

  UPDATE public.families SET visibility = p_visibility WHERE id = v_family_id;
END;
$$;

-- 5. Appoint or remove co_head (primary_head only)
CREATE OR REPLACE FUNCTION public.set_member_role(
  p_target_user_id uuid,
  p_role text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_family_id uuid;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;
  IF p_role NOT IN ('co_head', 'member') THEN
    RAISE EXCEPTION 'Role must be co_head or member';
  END IF;
  IF p_target_user_id = v_uid THEN
    RAISE EXCEPTION 'Use transfer_primary_head to change your own primary head role';
  END IF;

  SELECT family_id INTO v_family_id
  FROM public.family_members
  WHERE user_id = v_uid AND left_at IS NULL AND role = 'primary_head'
  LIMIT 1;

  IF v_family_id IS NULL THEN
    RAISE EXCEPTION 'Only the primary head can manage roles';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.family_members
    WHERE user_id = p_target_user_id AND family_id = v_family_id AND left_at IS NULL
  ) THEN
    RAISE EXCEPTION 'Target user is not an active member of your family';
  END IF;

  UPDATE public.family_members
  SET role = p_role
  WHERE user_id = p_target_user_id
    AND family_id = v_family_id
    AND left_at IS NULL;
END;
$$;

-- 6. Transfer primary headship (primary_head only)
CREATE OR REPLACE FUNCTION public.transfer_primary_head(p_new_head_user_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_family_id uuid;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;
  IF p_new_head_user_id = v_uid THEN
    RAISE EXCEPTION 'You are already the primary head';
  END IF;

  SELECT family_id INTO v_family_id
  FROM public.family_members
  WHERE user_id = v_uid AND left_at IS NULL AND role = 'primary_head'
  LIMIT 1;

  IF v_family_id IS NULL THEN
    RAISE EXCEPTION 'Only the primary head can transfer headship';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.family_members
    WHERE user_id = p_new_head_user_id AND family_id = v_family_id AND left_at IS NULL
  ) THEN
    RAISE EXCEPTION 'New primary head must be an active member of your family';
  END IF;

  UPDATE public.family_members
  SET role = 'member'
  WHERE user_id = v_uid AND family_id = v_family_id AND left_at IS NULL;

  UPDATE public.family_members
  SET role = 'primary_head'
  WHERE user_id = p_new_head_user_id AND family_id = v_family_id AND left_at IS NULL;
END;
$$;

-- 7. Remove member (primary_head only; ends access immediately, scrubs private tx details)
CREATE OR REPLACE FUNCTION public.remove_family_member(p_target_user_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_family_id uuid;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;
  IF p_target_user_id = v_uid THEN
    RAISE EXCEPTION 'Use leave_family to leave the family yourself';
  END IF;

  SELECT family_id INTO v_family_id
  FROM public.family_members
  WHERE user_id = v_uid AND left_at IS NULL AND role = 'primary_head'
  LIMIT 1;

  IF v_family_id IS NULL THEN
    RAISE EXCEPTION 'Only the primary head can remove members';
  END IF;

  UPDATE public.family_members
  SET left_at = now()
  WHERE user_id = p_target_user_id
    AND family_id = v_family_id
    AND left_at IS NULL;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Target user is not an active member of your family';
  END IF;

  -- Keep past expenses in family history without private details
  UPDATE public.transactions
  SET vendor_id = NULL,
      category_id = NULL,
      payment_method = NULL,
      note = NULL,
      refund_of_id = NULL
  WHERE user_id = p_target_user_id
    AND family_id = v_family_id
    AND is_private = true;
END;
$$;

-- 8. Leave family (primary_head must transfer first unless alone; scrubs private tx details)
CREATE OR REPLACE FUNCTION public.leave_family()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_member public.family_members%ROWTYPE;
  v_other_count int;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  SELECT * INTO v_member
  FROM public.family_members
  WHERE user_id = v_uid AND left_at IS NULL
  LIMIT 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'You are not in an active family';
  END IF;

  IF v_member.role = 'primary_head' THEN
    SELECT count(*) INTO v_other_count
    FROM public.family_members
    WHERE family_id = v_member.family_id
      AND left_at IS NULL
      AND user_id <> v_uid;

    IF v_other_count > 0 THEN
      RAISE EXCEPTION 'Transfer primary headship to another member before leaving';
    END IF;
  END IF;

  UPDATE public.family_members
  SET left_at = now()
  WHERE id = v_member.id;

  -- Keep past expenses in family history without private details
  UPDATE public.transactions
  SET vendor_id = NULL,
      category_id = NULL,
      payment_method = NULL,
      note = NULL,
      refund_of_id = NULL
  WHERE user_id = v_uid
    AND family_id = v_member.family_id
    AND is_private = true;
END;
$$;

-- Revoke from PUBLIC and anon; grant only to authenticated
REVOKE ALL ON FUNCTION public.generate_invite_code() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.create_family(text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.join_family_by_code(text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.reset_family_invite() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.set_family_visibility(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.set_member_role(uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.transfer_primary_head(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.remove_family_member(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.leave_family() FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.generate_invite_code() TO authenticated;
GRANT EXECUTE ON FUNCTION public.create_family(text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.join_family_by_code(text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.reset_family_invite() TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_family_visibility(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_member_role(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.transfer_primary_head(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.remove_family_member(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.leave_family() TO authenticated;
