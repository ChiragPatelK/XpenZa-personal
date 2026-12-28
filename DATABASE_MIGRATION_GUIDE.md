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
