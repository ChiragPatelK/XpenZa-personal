-- XpenZa Phase 2: Row Level Security, Helper Functions, Masked Private View & Storage Policies

-- Helper functions (SECURITY DEFINER with fixed search_path to prevent RLS recursion)
CREATE OR REPLACE FUNCTION public.auth_active_family_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT family_id
  FROM public.family_members
  WHERE user_id = auth.uid()
    AND left_at IS NULL
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.auth_family_role()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT role
  FROM public.family_members
  WHERE user_id = auth.uid()
    AND left_at IS NULL
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.is_family_head(fid uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.family_members
    WHERE user_id = auth.uid()
      AND family_id = fid
      AND left_at IS NULL
      AND role IN ('primary_head', 'co_head')
  );
$$;

CREATE OR REPLACE FUNCTION public.is_primary_head(fid uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.family_members
    WHERE user_id = auth.uid()
      AND family_id = fid
      AND left_at IS NULL
      AND role = 'primary_head'
  );
$$;

CREATE OR REPLACE FUNCTION public.can_view_family_entry(entry_user_id uuid, entry_family_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    entry_user_id = auth.uid()
    OR (
      public.auth_active_family_id() = entry_family_id
      AND (
        public.auth_family_role() IN ('primary_head', 'co_head')
        OR EXISTS (
          SELECT 1
          FROM public.families f
          WHERE f.id = entry_family_id
            AND f.visibility = 'everyone_sees_all'
        )
      )
    );
$$;

-- Enable RLS on every table
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.families ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.family_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.family_invites ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vendors ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vendor_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transfers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bill_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.captures ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.budgets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.loans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.loan_repayments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bill_reminders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quick_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.device_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.monthly_summaries ENABLE ROW LEVEL SECURITY;

-- 1. profiles: own profile full access; active family members can view basic profile
CREATE POLICY profiles_select ON public.profiles
  FOR SELECT USING (
    id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.family_members fm
      WHERE fm.user_id = profiles.id
        AND fm.family_id = public.auth_active_family_id()
        AND fm.left_at IS NULL
    )
  );

CREATE POLICY profiles_insert ON public.profiles
  FOR INSERT WITH CHECK (id = auth.uid());

CREATE POLICY profiles_update ON public.profiles
  FOR UPDATE USING (id = auth.uid()) WITH CHECK (id = auth.uid());

-- 2. families
CREATE POLICY families_select ON public.families
  FOR SELECT USING (id = public.auth_active_family_id());

CREATE POLICY families_insert ON public.families
  FOR INSERT WITH CHECK (
    auth.uid() IS NOT NULL
    AND public.auth_active_family_id() IS NULL
  );

CREATE POLICY families_update ON public.families
  FOR UPDATE USING (public.is_primary_head(id))
  WITH CHECK (public.is_primary_head(id));

CREATE POLICY families_delete ON public.families
  FOR DELETE USING (public.is_primary_head(id));

-- 3. family_members
CREATE POLICY family_members_select ON public.family_members
  FOR SELECT USING (
    user_id = auth.uid()
    OR (family_id = public.auth_active_family_id() AND left_at IS NULL)
  );

CREATE POLICY family_members_insert ON public.family_members
  FOR INSERT WITH CHECK (
    public.is_primary_head(family_id)
    OR (
      user_id = auth.uid()
      AND role = 'primary_head'
      AND public.auth_active_family_id() IS NULL
    )
  );

CREATE POLICY family_members_update ON public.family_members
  FOR UPDATE USING (
    public.is_primary_head(family_id)
    OR (user_id = auth.uid() AND left_at IS NULL)
  )
  WITH CHECK (
    public.is_primary_head(family_id)
    OR (user_id = auth.uid() AND role = public.auth_family_role())
  );

-- 4. family_invites (primary_head only)
CREATE POLICY family_invites_all ON public.family_invites
  FOR ALL USING (public.is_primary_head(family_id))
  WITH CHECK (public.is_primary_head(family_id));

-- 5. categories
CREATE POLICY categories_select ON public.categories
  FOR SELECT USING (
    family_id IS NULL
    OR family_id = public.auth_active_family_id()
  );

CREATE POLICY categories_insert ON public.categories
  FOR INSERT WITH CHECK (
    family_id IS NOT NULL
    AND family_id = public.auth_active_family_id()
  );

CREATE POLICY categories_update ON public.categories
  FOR UPDATE USING (
    family_id IS NOT NULL
    AND public.is_family_head(family_id)
  )
  WITH CHECK (
    family_id IS NOT NULL
    AND public.is_family_head(family_id)
  );

CREATE POLICY categories_delete ON public.categories
  FOR DELETE USING (
    family_id IS NOT NULL
    AND public.is_family_head(family_id)
  );

-- 6. vendors (global read for authenticated users)
CREATE POLICY vendors_select ON public.vendors
  FOR SELECT USING (auth.uid() IS NOT NULL);

-- 7. vendor_rules (family scoped)
CREATE POLICY vendor_rules_select ON public.vendor_rules
  FOR SELECT USING (family_id = public.auth_active_family_id());

CREATE POLICY vendor_rules_write ON public.vendor_rules
  FOR ALL USING (family_id = public.auth_active_family_id())
  WITH CHECK (family_id = public.auth_active_family_id());

-- 8. transactions (private entries from other users are hidden here; use visible_transactions() for amount-only access)
CREATE POLICY transactions_select ON public.transactions
  FOR SELECT USING (
    user_id = auth.uid()
    OR (
      is_private = false
      AND public.can_view_family_entry(user_id, family_id)
    )
  );

CREATE POLICY transactions_insert ON public.transactions
  FOR INSERT WITH CHECK (
    user_id = auth.uid()
    AND family_id = public.auth_active_family_id()
  );

CREATE POLICY transactions_update ON public.transactions
  FOR UPDATE USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

CREATE POLICY transactions_delete ON public.transactions
  FOR DELETE USING (user_id = auth.uid());

-- Masked private-expense RPC (returns amount-only when is_private = true and user_id <> auth.uid())
CREATE OR REPLACE FUNCTION public.visible_transactions()
RETURNS TABLE (
  id uuid,
  client_id uuid,
  user_id uuid,
  family_id uuid,
  type text,
  amount numeric(12,2),
  occurred_at timestamptz,
  vendor_id uuid,
  category_id uuid,
  payment_method text,
  note text,
  is_private boolean,
  status text,
  refund_of_id uuid,
  deleted_at timestamptz,
  created_at timestamptz
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    t.id,
    t.client_id,
    t.user_id,
    t.family_id,
    t.type,
    t.amount,
    t.occurred_at,
    CASE WHEN t.is_private AND t.user_id <> auth.uid() THEN NULL ELSE t.vendor_id END AS vendor_id,
    CASE WHEN t.is_private AND t.user_id <> auth.uid() THEN NULL ELSE t.category_id END AS category_id,
    CASE WHEN t.is_private AND t.user_id <> auth.uid() THEN NULL ELSE t.payment_method END AS payment_method,
    CASE WHEN t.is_private AND t.user_id <> auth.uid() THEN NULL ELSE t.note END AS note,
    t.is_private,
    t.status,
    CASE WHEN t.is_private AND t.user_id <> auth.uid() THEN NULL ELSE t.refund_of_id END AS refund_of_id,
    t.deleted_at,
    t.created_at
  FROM public.transactions t
  WHERE public.can_view_family_entry(t.user_id, t.family_id);
$$;

-- 9. transfers (mirrors non-private transaction visibility or own)
CREATE POLICY transfers_select ON public.transfers
  FOR SELECT USING (
    recipient_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.transactions t
      WHERE t.id = transfers.transaction_id
        AND (
          t.user_id = auth.uid()
          OR (t.is_private = false AND public.can_view_family_entry(t.user_id, t.family_id))
        )
    )
  );

CREATE POLICY transfers_insert ON public.transfers
  FOR INSERT WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.transactions t
      WHERE t.id = transfers.transaction_id AND t.user_id = auth.uid()
    )
  );

CREATE POLICY transfers_update ON public.transfers
  FOR UPDATE USING (
    EXISTS (
      SELECT 1 FROM public.transactions t
      WHERE t.id = transfers.transaction_id AND t.user_id = auth.uid()
    )
  );

-- 10. documents (owner only)
CREATE POLICY documents_all ON public.documents
  FOR ALL USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

-- 11. bill_items (owner of parent document)
CREATE POLICY bill_items_all ON public.bill_items
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM public.documents d
      WHERE d.id = bill_items.document_id AND d.user_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.documents d
      WHERE d.id = bill_items.document_id AND d.user_id = auth.uid()
    )
  );

-- 12. captures (owner only)
CREATE POLICY captures_all ON public.captures
  FOR ALL USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

-- 13. budgets (family members view; primary_head and co_head manage)
CREATE POLICY budgets_select ON public.budgets
  FOR SELECT USING (family_id = public.auth_active_family_id());

CREATE POLICY budgets_insert ON public.budgets
  FOR INSERT WITH CHECK (public.is_family_head(family_id));

CREATE POLICY budgets_update ON public.budgets
  FOR UPDATE USING (public.is_family_head(family_id))
  WITH CHECK (public.is_family_head(family_id));

CREATE POLICY budgets_delete ON public.budgets
  FOR DELETE USING (public.is_family_head(family_id));

-- 14. loans (heads view all in family; members view own; lender creates; borrower accepts/rejects)
CREATE POLICY loans_select ON public.loans
  FOR SELECT USING (
    lender_id = auth.uid()
    OR borrower_id = auth.uid()
    OR public.is_family_head(family_id)
  );

CREATE POLICY loans_insert ON public.loans
  FOR INSERT WITH CHECK (
    lender_id = auth.uid()
    AND family_id = public.auth_active_family_id()
    AND status = 'pending'
    AND EXISTS (
      SELECT 1 FROM public.family_members fm
      WHERE fm.user_id = borrower_id
        AND fm.family_id = loans.family_id
        AND fm.left_at IS NULL
    )
  );

CREATE POLICY loans_update ON public.loans
  FOR UPDATE USING (
    borrower_id = auth.uid()
    OR lender_id = auth.uid()
  )
  WITH CHECK (
    (borrower_id = auth.uid() AND status IN ('accepted', 'rejected', 'repaid'))
    OR (lender_id = auth.uid() AND status IN ('pending', 'repaid'))
  );

-- 15. loan_repayments
CREATE POLICY loan_repayments_select ON public.loan_repayments
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.loans l
      WHERE l.id = loan_repayments.loan_id
        AND (
          l.lender_id = auth.uid()
          OR l.borrower_id = auth.uid()
          OR public.is_family_head(l.family_id)
        )
    )
  );

CREATE POLICY loan_repayments_insert ON public.loan_repayments
  FOR INSERT WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.loans l
      WHERE l.id = loan_repayments.loan_id
        AND (l.lender_id = auth.uid() OR l.borrower_id = auth.uid())
        AND l.status = 'accepted'
    )
  );

-- 16. bill_reminders (personal)
CREATE POLICY bill_reminders_all ON public.bill_reminders
  FOR ALL USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

-- 17. quick_templates (personal)
CREATE POLICY quick_templates_all ON public.quick_templates
  FOR ALL USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

-- 18. notifications (personal)
CREATE POLICY notifications_all ON public.notifications
  FOR ALL USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

-- 19. device_tokens (personal)
CREATE POLICY device_tokens_all ON public.device_tokens
  FOR ALL USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

-- 20. monthly_summaries (personal)
CREATE POLICY monthly_summaries_all ON public.monthly_summaries
  FOR ALL USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

-- Private storage bucket for receipts, screenshots, and statements
INSERT INTO storage.buckets (id, name, public)
VALUES ('documents', 'documents', false)
ON CONFLICT (id) DO NOTHING;

CREATE POLICY documents_storage_select ON storage.objects
  FOR SELECT USING (
    bucket_id = 'documents'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

CREATE POLICY documents_storage_insert ON storage.objects
  FOR INSERT WITH CHECK (
    bucket_id = 'documents'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

CREATE POLICY documents_storage_delete ON storage.objects
  FOR DELETE USING (
    bucket_id = 'documents'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );
