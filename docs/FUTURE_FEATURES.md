# XpenZa — Future Features (Deferred Scope)

The following features have been moved out of active UI workflows in V2.3 to keep XpenZa focused exclusively on family expense tracking, splitting, budgets, and spending analytics. **No database tables, migrations, or historical records were deleted.**

## 1. Manual Income & Owner Monthly Income (`add_income`, `owner_monthly_incomes`)
- **Existing Implementation:**
  - `backend/supabase/migrations/0016_family_money_rpcs.sql` (`add_income` RPC)
  - `backend/supabase/migrations/0032_owner_monthly_income.sql` & `0033_grant_owner_monthly_income.sql` (`owner_monthly_incomes` table and RLS)
  - `frontend/mobile/src/money/familyMoney.ts` (`addIncome`), `frontend/mobile/src/money/ownerIncome.ts` (`fetchOwnerMonthlyIncomes`, `addOwnerMonthlyIncome`, `deleteOwnerMonthlyIncome`, `computeExpenseVsIncome`)
- **V2.3 Status:** All user-facing income UI (including `Expense vs Income`, `Add income source`, `Final monthly income`, and `Income` filters/summaries) has been removed from active screens, reports, and AI suggestions. Historical `type = 'income'` rows remain preserved in `public.transactions` and are excluded from active expense metrics.
- **Reactivation:** Re-enable a dedicated Income route/tab and wire `ownerIncome.ts` / `addIncome` behind feature flags when income tracking is prioritized.

## 2. Family Allowances (`send_allowance`, `transfers`)
- **Existing Implementation:** `backend/supabase/migrations/0016_family_money_rpcs.sql` (`send_allowance`), `public.transfers` (`kind = 'allowance'`).
- **V2.3 Status:** UI entry points removed from `Family`, `Activity`, and `Ask AI`. Historical transfer records remain intact in `public.transactions` & `public.transfers`.

## 3. In-Family Loans & Repayments (`loans`, `loan_repayments`)
- **Existing Implementation:** `backend/supabase/migrations/0001_schema.sql` (`loans`, `loan_repayments`), `0016_family_money_rpcs.sql` (`create_loan`, `respond_to_loan`, `remind_loan_borrower`), `0024_financial_idempotency.sql` (`record_loan_repayment`), `0019_account_deletion_retention.sql` (account deletion open-loan guard).
- **V2.3 Status:** UI forms removed from `Family` and `Ask AI` suggestions. Tables, RLS policies, and `delete_my_account()` loan-settlement guards remain preserved in PostgreSQL.
