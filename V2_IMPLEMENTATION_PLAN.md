# XpenZa V2 Stabilization — Implementation Plan

**Baseline Commit:** `cb968f5` (Phases 14 & 15)  
**Product Constraints:** Family-only app, one active family per user, no personal-only onboarding, no multiple-family switching, no mobile/OTP auth, preserve email/password + Google auth, preserve Primary Head / Co-head / Member roles, preserve all 6 capture methods, no major UI redesign during stabilization.

---

## Verified Audit Findings & Phase Plan

### Phase 0 — Baseline and Regression Protection
- **Verified Finding:** `phase4_family_tests.sql`, `phase6_history_tests.sql`, `phase8_text_vendor_tests.sql`, and `phase9_bill_tests.sql` had `RAISE EXCEPTION 'FAIL: ...'` inside `BEGIN ... EXCEPTION WHEN OTHERS THEN`, which would swallow the test's own failure if the expected rejection did not occur.
- **Fix:** Re-throw `IF SQLERRM LIKE 'FAIL:%' THEN RAISE; END IF;` in every `WHEN OTHERS` block.

### Phase 1 — Account Deletion and Data Preservation (P0)
- **Verified Finding:** In `0001_schema.sql`, `transactions.user_id` and `captures.user_id` have `ON DELETE CASCADE` referencing `public.profiles(id)`. In `0018_phase15_release_rpcs.sql`, `delete_my_account()` runs `DELETE FROM public.profiles WHERE id = v_uid`, which **cascade-deletes all historical family transactions and captures** of the deleted user!
- **Fix:** Create `0019_account_deletion_retention.sql`:
  - Add `deleted_at timestamptz` and `is_deleted boolean DEFAULT false` to `public.profiles` (and block re-creation in `handle_new_user()` if deleted/anonymized, or anonymize `profiles` row in place to `'Deleted Member'`, `phone = NULL`, `is_deleted = true`, `deleted_at = now()` instead of `DELETE FROM public.profiles`).
  - Block deletion if user has outstanding (`pending`/`accepted`) family loans (`lender_id = v_uid OR borrower_id = v_uid`), or if `primary_head` with other active members.
  - Handle last-remaining Primary Head cleanly (mark family inactive/archived or allow clean exit).
  - Clean up `device_tokens`, `bill_reminders`, `quick_templates`, `notifications`, `monthly_summaries`, and private receipt storage objects/paths.
  - Add explicit confirmation screen/sheet in `app/settings.tsx` explaining all consequences.

### Phase 2 — Offline Storage and Synchronization (P0)
- **Verified Finding:** `src/offline/offlineQueue.ts` stores all queued expenses in a single `SecureStore` JSON array (`xpenza_offline_expense_queue_v1`), with no per-user/family isolation, no concurrency lock between enqueue and flush, no exponential backoff/retry counter, and no edit/delete support for pending offline entries.
- **Fix:** Replace with durable transactional SQLite (`expo-sqlite`) storage (`src/offline/offlineDb.ts`) with per-user & per-family isolation, retry counts, exponential backoff, permanent vs transient error classification, mutex/lock around flush, edit/delete pending offline transactions, and safe preservation across logout/restart.

### Phase 3 — Demo Data Isolation (P0)
- **Verified Finding:** `app/settings.tsx` exposes `"Load 3-Month Demo Data"` (`seed_demo_data()`) in production builds, inserting directly into `public.transactions` without `is_demo` tagging, contaminating real family totals, budgets, reports, and AI summaries.
- **Fix:** Gate demo seeder behind `__DEV__`, add `is_demo boolean NOT NULL DEFAULT false` via `0020_demo_data_isolation.sql` (or isolated demo reset `reset_demo_data()`), exclude `is_demo = true` from genuine reports/budgets/forecasts/AI, and prevent repeated demo seeding duplicates.

### Phase 4 — Financial Correctness (P0/P1)
- **Verified Findings:**
  - `src/expenses/money.ts` already uses integer paise (`amountNumberToPaise`, `paiseToAmountString`).
  - `0016_family_money_rpcs.sql`: `record_loan_repayment(p_loan_id, p_amount)` lacks `p_client_id` idempotency; `updateExpense` does not block shrinking an expense below its existing linked refunds.
- **Fix:** Add forward migration `0021_financial_invariants.sql` adding `client_id` idempotency to `record_loan_repayment`, preventing expense updates below `SUM(linked refunds)`, and enforcing maximum amount bounds (`<= 99999999.99`) across client & server.

### Phase 5 — Budgets, Dates and Reporting (P1)
- **Verified Findings:**
  - `BudgetsProvider.tsx`: `selectedMonth` is shared across `Budget` tab and `Home` tab (`fetchBudgets(month)` overwrites `budgets` state!), so browsing another month in Budget changes Home's current-month budget!
  - Date helpers use mixed `new Date()` local vs `.toISOString().slice(0, 10)` UTC!
- **Fix:** Create centralized `src/utils/istDate.ts` (Asia/Kolkata start-inclusive, end-exclusive ranges, leap years), cache budgets by `(familyId, monthKey)` in `BudgetsProvider.tsx` so Home always reads `currentMonthKey`, and add report preview + period validation in `app/reports.tsx`.

### Phase 6 — Expense Capture and Reconciliation (P1)
- **Verified Findings:** `smsBridge.ts` hard-caps `readInboxSms` at `500` without pagination; `save_bill_scan` / `confirm_statement_import` / `save_sms_capture` can be unified with stronger pagination, mutexes, and partial-failure batch preservation for text drafts.
- **Fix:** Add cursor-based SMS pagination (`readInboxSmsPage`), prevent overlapping manual/auto SMS sync, preserve partial text-draft saves, and align statement password error handling.

### Phase 7 — AI Correctness and Reliability (P1)
- **Verified Findings:**
  - `0017_ai_chat_queries.sql`: Verify `ai_query_top_categories` (`ORDER BY 1` currently sorts alphabetically by JSON object instead of `net_spend DESC`!), verify `ai_query_budget_status` (`amount_limit` confirmed in `0001_schema.sql`), and `ask-ai.tsx` passes `reminders: []` to `computeMonthForecast` instead of real saved `bill_reminders`!
- **Fix:** `0022_ai_query_fixes.sql` fixing `ai_query_top_categories` `ORDER BY net_spend DESC`, explicit error propagation in `ask-ai/index.ts` (never representing failed DB queries as ₹0), and connecting real `bill_reminders` to `computeMonthForecast` in `ask-ai.tsx`.

### Phase 8 — Performance and Architecture (P1)
- Incremental refactoring: extract pure domain services/hooks, paginate Activity with `FlatList`, limit Home timeline rendering, cache reference data, prevent stale async overwrites, and benchmark 1,095 & 10,000 transactions.

### Phase 9 — Defensive Security and Privacy Engineering (P1)
- Audit & harden RLS, role matrix, storage signed links, temp file cleanup, log scrubbing, and `__DEV__` gating.

### Phase 10 — Functional UX Improvements (P1)
- Loading/empty/error states, preserve data on refresh failure, offline/pending indicators, duplicate submit guards, consistent signs (`-` expense, `+` income/refund, neutral transfer), persistent theme, accessibility labels.

### Phase 11 — Complete Partially Implemented Features
- Bill reminder & budget threshold notifications, persistent dark mode, vendor rule persistence, complete offline retry, statement password recovery, and distinguishing "Mark reminder paid" vs "Record expense".

### Phase 12 — Testing, CI and Release Readiness
- Expand Jest & SQL tests, remove machine-specific `D:/a` / `D:/x/cxx` hardcoding (make configurable via Gradle property), add `.github/workflows/ci.yml`, run all checks.

### Phase 13 — Documentation and V2 Preparation
- Create/update all 10 required markdown docs (`README.md`, `V2_IMPLEMENTATION_PLAN.md`, `V2_PROGRESS.md`, `CHANGELOG.md`, `DATABASE_MIGRATION_GUIDE.md`, `TESTING.md`, `RELEASE_CHECKLIST.md`, `ARCHITECTURE.md`, `BACKUP_AND_RECOVERY.md`, `V2_FEATURE_INVENTORY.md`).
