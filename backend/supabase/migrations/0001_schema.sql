-- XpenZa Phase 2: Core 3NF PostgreSQL Schema
-- Currency: INR numeric(12,2) | Times: UTC timestamptz (displayed in Asia/Kolkata)

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. profiles
CREATE TABLE public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL DEFAULT '',
  phone text,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 2. families
CREATE TABLE public.families (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  visibility text NOT NULL DEFAULT 'private_by_default'
    CHECK (visibility IN ('private_by_default', 'everyone_sees_all')),
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 3. family_members (one active family per user; at most one co_head & primary_head per family)
CREATE TABLE public.family_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  family_id uuid NOT NULL REFERENCES public.families(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('primary_head', 'co_head', 'member')),
  relation text,
  joined_at timestamptz NOT NULL DEFAULT now(),
  left_at timestamptz
);

CREATE UNIQUE INDEX idx_family_members_one_active_per_user
  ON public.family_members(user_id)
  WHERE left_at IS NULL;

CREATE UNIQUE INDEX idx_family_members_one_primary_head
  ON public.family_members(family_id)
  WHERE role = 'primary_head' AND left_at IS NULL;

CREATE UNIQUE INDEX idx_family_members_one_co_head
  ON public.family_members(family_id)
  WHERE role = 'co_head' AND left_at IS NULL;

CREATE INDEX idx_family_members_family_active
  ON public.family_members(family_id)
  WHERE left_at IS NULL;

-- 4. family_invites
CREATE TABLE public.family_invites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  family_id uuid NOT NULL REFERENCES public.families(id) ON DELETE CASCADE,
  code text NOT NULL UNIQUE CHECK (char_length(code) = 8),
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 5. categories (family_id NULL = system default)
CREATE TABLE public.categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  family_id uuid REFERENCES public.families(id) ON DELETE CASCADE,
  name text NOT NULL
);

CREATE UNIQUE INDEX idx_categories_default_name
  ON public.categories(lower(name))
  WHERE family_id IS NULL;

CREATE UNIQUE INDEX idx_categories_family_name
  ON public.categories(family_id, lower(name))
  WHERE family_id IS NOT NULL;

-- 6. vendors
CREATE TABLE public.vendors (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE,
  default_category_id uuid REFERENCES public.categories(id) ON DELETE SET NULL
);

-- 7. vendor_rules
CREATE TABLE public.vendor_rules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  family_id uuid NOT NULL REFERENCES public.families(id) ON DELETE CASCADE,
  match_text text NOT NULL,
  vendor_id uuid REFERENCES public.vendors(id) ON DELETE SET NULL,
  category_id uuid NOT NULL REFERENCES public.categories(id) ON DELETE CASCADE,
  UNIQUE (family_id, match_text)
);

-- 8. transactions
CREATE TABLE public.transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  family_id uuid NOT NULL REFERENCES public.families(id) ON DELETE CASCADE,
  type text NOT NULL CHECK (type IN ('expense', 'income', 'refund', 'transfer')),
  amount numeric(12,2) NOT NULL CHECK (amount > 0),
  occurred_at timestamptz NOT NULL DEFAULT now(),
  vendor_id uuid REFERENCES public.vendors(id) ON DELETE SET NULL,
  category_id uuid REFERENCES public.categories(id) ON DELETE SET NULL,
  payment_method text,
  note text,
  is_private boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'confirmed'
    CHECK (status IN ('confirmed', 'flagged', 'pending_sync')),
  refund_of_id uuid REFERENCES public.transactions(id) ON DELETE SET NULL,
  deleted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_transactions_family_occurred
  ON public.transactions(family_id, occurred_at DESC)
  WHERE deleted_at IS NULL;

CREATE INDEX idx_transactions_user_occurred
  ON public.transactions(user_id, occurred_at DESC)
  WHERE deleted_at IS NULL;

-- 9. transfers
CREATE TABLE public.transfers (
  transaction_id uuid PRIMARY KEY REFERENCES public.transactions(id) ON DELETE CASCADE,
  recipient_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  kind text NOT NULL CHECK (kind IN ('allowance', 'self', 'card_bill'))
);

-- 10. documents
CREATE TABLE public.documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  type text NOT NULL CHECK (type IN ('receipt', 'screenshot', 'statement')),
  file_path text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 11. bill_items
CREATE TABLE public.bill_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id uuid NOT NULL REFERENCES public.documents(id) ON DELETE CASCADE,
  transaction_id uuid REFERENCES public.transactions(id) ON DELETE SET NULL,
  name text NOT NULL,
  amount numeric(12,2) NOT NULL CHECK (amount >= 0)
);

-- 12. captures
CREATE TABLE public.captures (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  transaction_id uuid REFERENCES public.transactions(id) ON DELETE SET NULL,
  document_id uuid REFERENCES public.documents(id) ON DELETE SET NULL,
  channel text NOT NULL CHECK (channel IN ('manual', 'text', 'sms', 'screenshot', 'bill_scan', 'statement')),
  raw_text text,
  reference_no text,
  fingerprint text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_captures_user_ref
  ON public.captures(user_id, reference_no)
  WHERE reference_no IS NOT NULL;

CREATE INDEX idx_captures_user_fingerprint
  ON public.captures(user_id, fingerprint)
  WHERE fingerprint IS NOT NULL;

-- 13. budgets (one per family, category, calendar month YYYY-MM in Asia/Kolkata)
CREATE TABLE public.budgets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  family_id uuid NOT NULL REFERENCES public.families(id) ON DELETE CASCADE,
  category_id uuid NOT NULL REFERENCES public.categories(id) ON DELETE CASCADE,
  month text NOT NULL CHECK (month ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  amount numeric(12,2) NOT NULL CHECK (amount >= 0),
  UNIQUE (family_id, category_id, month)
);

-- 14. loans (in-family only)
CREATE TABLE public.loans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  family_id uuid NOT NULL REFERENCES public.families(id) ON DELETE CASCADE,
  lender_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  borrower_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  amount numeric(12,2) NOT NULL CHECK (amount > 0),
  reason text,
  due_date date,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'accepted', 'rejected', 'repaid')),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (lender_id <> borrower_id)
);

-- 15. loan_repayments
CREATE TABLE public.loan_repayments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  loan_id uuid NOT NULL REFERENCES public.loans(id) ON DELETE CASCADE,
  transaction_id uuid REFERENCES public.transactions(id) ON DELETE SET NULL,
  amount numeric(12,2) NOT NULL CHECK (amount > 0),
  paid_at timestamptz NOT NULL DEFAULT now()
);

-- 16. bill_reminders (personal)
CREATE TABLE public.bill_reminders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  name text NOT NULL,
  amount numeric(12,2) NOT NULL CHECK (amount > 0),
  frequency text NOT NULL CHECK (frequency IN ('weekly', 'monthly', 'yearly')),
  next_due date NOT NULL
);

-- 17. quick_templates
CREATE TABLE public.quick_templates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  category_id uuid REFERENCES public.categories(id) ON DELETE SET NULL,
  label text NOT NULL,
  amount numeric(12,2) NOT NULL CHECK (amount > 0)
);

-- 18. notifications
CREATE TABLE public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  message text NOT NULL,
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 19. device_tokens
CREATE TABLE public.device_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  token text NOT NULL,
  UNIQUE (user_id, token)
);

-- 20. monthly_summaries
CREATE TABLE public.monthly_summaries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  month text NOT NULL CHECK (month ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  content text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, month)
);
