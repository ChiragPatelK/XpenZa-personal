# Phase 2 Manual Test Script — Database & Security

**Where to run:** Supabase Dashboard → **SQL Editor** (in your XpenZa project).  
**Preconditions:** Logged into your Supabase account; project is empty or safe to apply initial migrations.

---

### P2-01: Apply Schema Migration (Normal)
- **Setup:** Open Supabase Dashboard → **SQL Editor → New query**.
- **Steps:**
  1. Paste the entire contents of `supabase/migrations/0001_schema.sql` and click **Run**.
  2. Open **Table Editor** in the left sidebar.
- **Test Data:** `supabase/migrations/0001_schema.sql`
- **Expected Result:** Query succeeds with no errors; all 20 tables (`profiles`, `families`, `family_members`, `family_invites`, `categories`, `vendors`, `vendor_rules`, `transactions`, `transfers`, `documents`, `bill_items`, `captures`, `budgets`, `loans`, `loan_repayments`, `bill_reminders`, `quick_templates`, `notifications`, `device_tokens`, `monthly_summaries`) appear in Table Editor.
- **Actual Result:** 
- **Pass/Fail:** 

---

### P2-02: Apply RLS, Masked View & Storage Bucket Migration (Normal)
- **Setup:** SQL Editor → New query.
- **Steps:**
  1. Paste `supabase/migrations/0002_rls_and_masked_views.sql` and click **Run**.
  2. Check **Authentication → Policies** (or Table Editor → RLS badge on tables) and **Storage → Buckets**.
- **Test Data:** `supabase/migrations/0002_rls_and_masked_views.sql`
- **Expected Result:** Query succeeds; every table shows **RLS Enabled**; `documents` bucket exists and is **Private** (`public = false`).
- **Actual Result:** 
- **Pass/Fail:** 

---

### P2-03: Seed Default Categories & Vendors (Normal)
- **Setup:** SQL Editor → New query.
- **Steps:**
  1. Paste `supabase/migrations/0003_seed_defaults.sql` and click **Run**.
  2. Run `SELECT name FROM public.categories WHERE family_id IS NULL ORDER BY name;`.
- **Test Data:** `supabase/migrations/0003_seed_defaults.sql`
- **Expected Result:** Returns all 12 default categories (`Bills`, `Clothing`, `Education`, `Entertainment`, `Food`, `Fuel`, `Groceries`, `Health`, `Household`, `Other`, `Shopping`, `Travel`) and 20 seeded vendors.
- **Actual Result:** 
- **Pass/Fail:** 

---

### P2-04: Apply Grants for `authenticated` Role (Normal)
- **Setup:** SQL Editor → New query.
- **Steps:**
  1. Paste `supabase/migrations/0004_grants.sql` and click **Run**.
- **Test Data:** `supabase/migrations/0004_grants.sql`
- **Expected Result:** Query succeeds with no errors.
- **Actual Result:** 
- **Pass/Fail:** 

---

### P2-05: Run Automated SQL Role & Privacy Tests (Role / Permission-denied / Wrong-input)
- **Setup:** SQL Editor → New query.
- **Steps:**
  1. Paste `supabase/tests/rls_role_tests.sql` and click **Run**.
  2. Check the **Messages / Results** panel.
- **Test Data:** `supabase/tests/rls_role_tests.sql` (wrapped in `BEGIN ... ROLLBACK`)
- **Expected Result:** Completes cleanly and prints `NOTICE: ALL RLS ROLE TESTS PASSED`, confirming:
  - Duplicate active `co_head` is rejected (`unique_violation`).
  - `Member` cannot insert budgets or view `family_invites`, and only sees own transactions.
  - `Co-head` sees `amount` only (`note IS NULL`) on Head's `is_private = true` entry via `visible_transactions()`, can manage budgets, and can view all family loans.
  - `Outsider` sees 0 transactions and 0 loans.
  - No test rows remain after `ROLLBACK`.
- **Actual Result:** 
- **Pass/Fail:** 

---

### P2-05: Phase 1 Phone Recheck (Regression)
- **Setup:** Open **XpenZa** on your Android phone (`10BG6R07KG0092R`).
- **Steps:**
  1. Confirm the app still launches on **Home**, toggles Light/Dark mode, and opens the `+` capture sheet.
- **Test Data:** N/A
- **Expected Result:** All Phase 1 UI components and tabs continue working with zero regressions.
- **Actual Result:** 
- **Pass/Fail:** 
