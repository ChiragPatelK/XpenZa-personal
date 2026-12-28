-- XpenZa V2 Final Phase 2: Family Expense Splitting Engine (transaction_shares)

ALTER TABLE public.transactions
  ADD COLUMN IF NOT EXISTS paid_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS split_method text NOT NULL DEFAULT 'none'
    CHECK (split_method IN ('none', 'equal', 'custom'));

-- Backfill paid_by for existing historical transactions safely
UPDATE public.transactions
SET paid_by = user_id
WHERE paid_by IS NULL;

CREATE TABLE IF NOT EXISTS public.transaction_shares (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  transaction_id uuid NOT NULL REFERENCES public.transactions(id) ON DELETE CASCADE,
  family_id uuid NOT NULL REFERENCES public.families(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  share_amount numeric(12,2) NOT NULL CHECK (share_amount > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (transaction_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_transaction_shares_tx
  ON public.transaction_shares(transaction_id);

CREATE INDEX IF NOT EXISTS idx_transaction_shares_fam_user
  ON public.transaction_shares(family_id, user_id);

ALTER TABLE public.transaction_shares ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS transaction_shares_select ON public.transaction_shares;
CREATE POLICY transaction_shares_select ON public.transaction_shares
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.transactions t
      WHERE t.id = transaction_shares.transaction_id
        AND t.deleted_at IS NULL
        AND NOT t.is_private
        AND public.can_view_family_entry(t.user_id, t.family_id)
    )
  );

GRANT SELECT ON public.transaction_shares TO authenticated;

-- Atomic shared/normal/private expense creation RPC with exact sum invariant & client_id idempotency
CREATE OR REPLACE FUNCTION public.save_shared_expense(
  p_client_id uuid,
  p_amount numeric(12,2),
  p_category_id uuid,
  p_occurred_at timestamptz,
  p_payer_id uuid DEFAULT NULL,
  p_split_method text DEFAULT 'none',
  p_shares jsonb DEFAULT '[]'::jsonb,
  p_payment_method text DEFAULT NULL,
  p_note text DEFAULT NULL,
  p_is_private boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_family_id uuid;
  v_payer uuid;
  v_existing public.transactions%ROWTYPE;
  v_tx public.transactions%ROWTYPE;
  v_share jsonb;
  v_part_uid uuid;
  v_part_amt numeric(12,2);
  v_share_sum numeric(12,2) := 0;
  v_share_count int := 0;
  v_seen_users uuid[] := ARRAY[]::uuid[];
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;
  IF p_amount IS NULL OR p_amount <= 0 OR p_amount > 99999999.99 THEN
    RAISE EXCEPTION 'Amount must be between 0.01 and 99,999,999.99';
  END IF;
  IF p_split_method NOT IN ('none', 'equal', 'custom') THEN
    RAISE EXCEPTION 'Invalid split_method';
  END IF;
  IF p_is_private AND p_split_method <> 'none' THEN
    RAISE EXCEPTION 'Private expenses cannot be split with family members';
  END IF;

  SELECT family_id INTO v_family_id
  FROM public.family_members
  WHERE user_id = v_uid AND left_at IS NULL
  LIMIT 1;
  IF v_family_id IS NULL THEN
    RAISE EXCEPTION 'Join or create a family first';
  END IF;

  v_payer := COALESCE(p_payer_id, v_uid);
  IF p_is_private AND v_payer <> v_uid THEN
    RAISE EXCEPTION 'Private expenses must be paid by the creator';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.family_members
    WHERE family_id = v_family_id AND user_id = v_payer AND left_at IS NULL
  ) THEN
    RAISE EXCEPTION 'Payer must be an active member of your family';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.categories
    WHERE id = p_category_id AND (family_id IS NULL OR family_id = v_family_id)
  ) THEN
    RAISE EXCEPTION 'Invalid category for your family';
  END IF;

  -- Idempotency check
  IF p_client_id IS NOT NULL THEN
    SELECT * INTO v_existing FROM public.transactions WHERE client_id = p_client_id;
    IF FOUND THEN
      RETURN jsonb_build_object(
        'transaction', to_jsonb(v_existing),
        'duplicate', true
      );
    END IF;
  END IF;

  IF p_split_method <> 'none' THEN
    IF p_shares IS NULL OR jsonb_typeof(p_shares) <> 'array' THEN
      RAISE EXCEPTION 'Shares array is required for split expenses';
    END IF;

    FOR v_share IN SELECT * FROM jsonb_array_elements(p_shares) LOOP
      v_part_uid := (v_share ->> 'user_id')::uuid;
      v_part_amt := (v_share ->> 'share_amount')::numeric(12,2);

      IF v_part_uid IS NULL OR v_part_amt IS NULL OR v_part_amt <= 0 THEN
        RAISE EXCEPTION 'Every participant share must be greater than 0';
      END IF;
      IF v_part_uid = ANY(v_seen_users) THEN
        RAISE EXCEPTION 'Duplicate participant in split shares';
      END IF;
      IF NOT EXISTS (
        SELECT 1 FROM public.family_members
        WHERE family_id = v_family_id AND user_id = v_part_uid AND left_at IS NULL
      ) THEN
        RAISE EXCEPTION 'All participants must be active members of your family';
      END IF;

      v_seen_users := array_append(v_seen_users, v_part_uid);
      v_share_sum := v_share_sum + v_part_amt;
      v_share_count := v_share_count + 1;
    END LOOP;

    IF v_share_count < 2 THEN
      RAISE EXCEPTION 'Select at least two participants for a shared expense';
    END IF;
    IF v_share_sum <> p_amount THEN
      RAISE EXCEPTION 'Split shares total (₹%) must equal expense amount (₹%)', v_share_sum, p_amount;
    END IF;
  END IF;

  INSERT INTO public.transactions (
    client_id, user_id, paid_by, family_id, type, amount, occurred_at,
    category_id, payment_method, note, is_private, status, split_method
  )
  VALUES (
    COALESCE(p_client_id, gen_random_uuid()),
    v_uid,
    v_payer,
    v_family_id,
    'expense',
    p_amount,
    COALESCE(p_occurred_at, now()),
    p_category_id,
    NULLIF(trim(COALESCE(p_payment_method, '')), ''),
    NULLIF(trim(COALESCE(p_note, '')), ''),
    COALESCE(p_is_private, false),
    'confirmed',
    p_split_method
  )
  RETURNING * INTO v_tx;

  INSERT INTO public.captures (user_id, transaction_id, channel)
  VALUES (v_uid, v_tx.id, 'manual');

  IF p_split_method <> 'none' THEN
    FOR v_share IN SELECT * FROM jsonb_array_elements(p_shares) LOOP
      INSERT INTO public.transaction_shares (transaction_id, family_id, user_id, share_amount)
      VALUES (
        v_tx.id,
        v_family_id,
        (v_share ->> 'user_id')::uuid,
        (v_share ->> 'share_amount')::numeric(12,2)
      );
    END LOOP;
  END IF;

  RETURN jsonb_build_object(
    'transaction', to_jsonb(v_tx),
    'duplicate', false
  );
END;
$$;

REVOKE ALL ON FUNCTION public.save_shared_expense(uuid, numeric, uuid, timestamptz, uuid, text, jsonb, text, text, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_shared_expense(uuid, numeric, uuid, timestamptz, uuid, text, jsonb, text, text, boolean) TO authenticated;
