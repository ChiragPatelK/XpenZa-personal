# XpenZa — Future Features (Deferred Scope)

The following features have been moved out of active UI workflows in V2 to keep XpenZa focused on family expense tracking, splitting, budgets, and spending analytics. **No database tables or historical records were deleted.**

## 1. Manual Income Management (`add_income`)
- **Existing Implementation:** `supabase/migrations/0016_family_money_rpcs.sql` (`add_income` RPC), `src/money/familyMoney.ts` (`addIncome`).
- **V2 Status:** Active creation entry points removed from `Add entry`, `Family`, and `AskAISheet`. Historical income remains viewable read-only via the **Income** filter in `Activity` and included in historical reports.
- **Reactivation:** Re-enable the Income creation trigger or dedicated Income route and wire `addIncome` with `occurredAtIso`.

## 2. Family Allowances (`send_allowance`, `transfers`)
- **Existing Implementation:** `0016_family_money_rpcs.sql` (`send_allowance`), `public.transfers` (`kind = 'allowance'`).
- **V2 Status:** UI entry points removed from `Family`. Historical transfer records remain intact in `public.transactions` & `public.transfers`.

## 3. In-Family Loans & Repayments (`loans`, `loan_repayments`)
- **Existing Implementation:** `0001_schema.sql` (`loans`, `loan_repayments`), `0016_family_money_rpcs.sql` (`create_loan`, `respond_to_loan`, `remind_loan_borrower`), `0024_financial_idempotency.sql` (`record_loan_repayment`), `0019_account_deletion_retention.sql` (account deletion open-loan guard).
- **V2 Status:** UI forms removed from `Family` and `AskAISheet` suggestions. Tables, RLS policies, and `delete_my_account()` loan-settlement guards remain preserved in PostgreSQL.
