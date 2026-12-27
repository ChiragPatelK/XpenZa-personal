-- XpenZa Phase 5: Idempotent Manual Expense RPC, Owner Immutability, and Private Receipt Storage Reinforcement

-- 1. Prevent changing transaction ownership or family on UPDATE
CREATE OR REPLACE FUNCTION public.prevent_transaction_owner_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NEW.user_id <> OLD.user_id OR NEW.family_id <> OLD.family_id THEN
    RAISE EXCEPTION 'Cannot change transaction owner or family';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_prevent_transaction_owner_change ON public.transactions;
CREATE TRIGGER trg_prevent_transaction_owner_change
  BEFORE UPDATE ON public.transactions
  FOR EACH ROW EXECUTE FUNCTION public.prevent_transaction_owner_change();

-- 2. Idempotent manual expense creation (prevents duplicates on double-taps/retries via client_id)
CREATE OR REPLACE FUNCTION public.save_manual_expense(
  p_client_id uuid,
  p_amount numeric(12,2),
  p_category_id uuid,
  p_occurred_at timestamptz,
  p_payment_method text DEFAULT NULL,
  p_note text DEFAULT NULL,
  p_is_private boolean DEFAULT false
)
RETURNS public.transactions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_family_id uuid;
  v_existing public.transactions%ROWTYPE;
  v_inserted public.transactions%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;
  IF p_amount IS NULL OR p_amount <= 0 THEN
    RAISE EXCEPTION 'Amount must be greater than 0';
  END IF;

  SELECT family_id INTO v_family_id
  FROM public.family_members
  WHERE user_id = v_uid AND left_at IS NULL
  LIMIT 1;

  IF v_family_id IS NULL THEN
    RAISE EXCEPTION 'Join or create a family before adding expenses';
  END IF;

  -- If client_id already exists for this user, return it idempotently
  SELECT * INTO v_existing
  FROM public.transactions
  WHERE client_id = p_client_id;

  IF FOUND THEN
    IF v_existing.user_id <> v_uid THEN
      RAISE EXCEPTION 'Duplicate client_id conflict';
    END IF;
    RETURN v_existing;
  END IF;

  INSERT INTO public.transactions (
    client_id,
    user_id,
    family_id,
    type,
    amount,
    occurred_at,
    category_id,
    payment_method,
    note,
    is_private,
    status
  )
  VALUES (
    COALESCE(p_client_id, gen_random_uuid()),
    v_uid,
    v_family_id,
    'expense',
    p_amount,
    COALESCE(p_occurred_at, now()),
    p_category_id,
    NULLIF(trim(COALESCE(p_payment_method, '')), ''),
    NULLIF(trim(COALESCE(p_note, '')), ''),
    COALESCE(p_is_private, false),
    'confirmed'
  )
  ON CONFLICT (client_id) DO NOTHING
  RETURNING * INTO v_inserted;

  IF v_inserted.id IS NULL THEN
    SELECT * INTO v_inserted FROM public.transactions WHERE client_id = p_client_id;
    RETURN v_inserted;
  END IF;

  INSERT INTO public.captures (user_id, transaction_id, channel)
  VALUES (v_uid, v_inserted.id, 'manual');

  RETURN v_inserted;
END;
$$;

REVOKE ALL ON FUNCTION public.save_manual_expense(uuid, numeric, uuid, timestamptz, text, text, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_manual_expense(uuid, numeric, uuid, timestamptz, text, text, boolean) TO authenticated;

-- 3. Reinforce private storage bucket & policies (private receipts can NEVER be opened by others, heads included)
INSERT INTO storage.buckets (id, name, public)
VALUES ('documents', 'documents', false)
ON CONFLICT (id) DO UPDATE SET public = false;

DROP POLICY IF EXISTS documents_storage_select ON storage.objects;
DROP POLICY IF EXISTS documents_storage_insert ON storage.objects;
DROP POLICY IF EXISTS documents_storage_delete ON storage.objects;

CREATE POLICY documents_storage_select ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'documents'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

CREATE POLICY documents_storage_insert ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'documents'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

CREATE POLICY documents_storage_delete ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'documents'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );
