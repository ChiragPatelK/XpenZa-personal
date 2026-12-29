# Database Migration Guide

## Rules
1. Never modify previously applied migrations (`0001` through `0018`).
2. Always add forward-compatible migrations (`0019+`) with `CREATE OR REPLACE FUNCTION`, `IF NOT EXISTS`, and explicit `REVOKE ALL ... FROM PUBLIC, anon; GRANT EXECUTE ... TO authenticated;`.
3. Run migrations in exact numerical order in the **Supabase SQL Editor**.

## V2 Stabilization Migrations
- `supabase/migrations/0019_account_deletion_retention.sql`: Soft-anonymizes deleted profiles (`Deleted Member`), blocks deletion with open family loans or Primary Head with active members, cleans ephemeral tables/tokens, preserves historical family totals.
- `supabase/migrations/0020_demo_data_isolation.sql`: Adds `is_demo boolean NOT NULL DEFAULT false` on `transactions`, idempotent `seed_demo_data()`, and `reset_demo_data()`.
- `supabase/migrations/0021_financial_invariants.sql`: Adds `client_id` idempotency to `record_loan_repayment` and `trg_check_expense_refund_invariant` preventing shrinking expenses below linked refunds.
- `supabase/migrations/0022_ai_query_fixes.sql`: Fixes `b.amount` in `ai_query_budget_status`, restricts family-wide budgets to heads, fixes `ORDER BY net_spend DESC` in `ai_query_top_categories`, and excludes `is_demo = true` from AI RPCs.
- `supabase/migrations/0023_demo_isolation_complete.sql`: Filters `t.is_demo = false` inside `visible_transactions()` and `evaluate_category_budget_alerts()`.
- `supabase/migrations/0024_financial_idempotency.sql`: Drops ambiguous 2-arg `record_loan_repayment` overload and adds `client_id` idempotency to `loans` & `create_loan`.
- `supabase/migrations/0025_refund_and_merge_invariants.sql`: Enforces refund/expense/delete/restore invariants, deterministic `FOR UPDATE` locking, and `original_refund_of_id` restoration in `split_transaction`.
- `supabase/migrations/0026_bill_scan_idempotency.sql`: Makes `save_bill_scan` idempotent for `documents` and `bill_items` per `p_batch_client_id`.
- `supabase/migrations/0027_atomic_budget_upsert.sql`: Adds atomic `upsert_budget` RPC with advisory locking and budget alert evaluation.
- `supabase/migrations/0028_fix_bill_scan_doc_lookup.sql`: Fixes deterministic UUID lookup in `save_bill_scan` replacing `max(uuid)`.
- `supabase/migrations/0029_family_expense_splitting.sql`: Adds `paid_by` and `split_method` on `transactions`, creates `public.transaction_shares` with RLS, and adds atomic/idempotent `save_shared_expense` RPC.
- `supabase/migrations/0030_category_icon_color.sql`: Adds `icon` and `color` columns on `public.categories` and updates `create_custom_category(p_name, p_icon, p_color)`.
- `supabase/migrations/0031_split_existing_expense.sql`: Adds atomic `split_existing_expense` RPC so any existing non-private expense can be split with family members.
- `supabase/migrations/0032_owner_monthly_income.sql`: Adds `family_monthly_incomes` table with strict `primary_head`-only RLS for owner monthly income sources and Expense vs Income comparison.
- `supabase/migrations/0033_grant_owner_monthly_income.sql`: Grants `SELECT, INSERT, DELETE` on `public.family_monthly_incomes` to `authenticated` (fixing `permission denied` error).
