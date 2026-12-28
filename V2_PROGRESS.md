# XpenZa V2 Stabilization — Progress Tracker

## Phase 0 — Baseline and Regression Protection: COMPLETE
- **Baseline Commit:** `cb968f5` (`main`, clean working tree)
- **Baseline Checks:** `tsc --noEmit` (0 errors), `eslint .` (0 errors), `jest --watchAll=false` (16 suites, 115 tests passed)
- **Modified Files:**
  - `supabase/tests/phase4_family_tests.sql` (re-throw `FAIL:%` in `WHEN OTHERS`)
  - `supabase/tests/phase6_history_tests.sql` (re-throw `FAIL:%` in `WHEN OTHERS`)
  - `supabase/tests/phase8_text_vendor_tests.sql` (re-throw `FAIL:%` in `WHEN OTHERS`)
  - `supabase/tests/phase9_bill_tests.sql` (re-throw `FAIL:%` in `WHEN OTHERS`)
- **Created Files:**
  - `V2_IMPLEMENTATION_PLAN.md`
  - `V2_PROGRESS.md`

## Phase 1 — Account Deletion and Data Preservation: COMPLETE
- **Verified Problems:** `0018_phase15_release_rpcs.sql` used `DELETE FROM public.profiles` which cascade-deleted historical transactions; `AuthProvider.loadProfile` upserted missing profiles; `delete_my_account` did not block on open family loans.
- **Root Cause:** `transactions.user_id` references `profiles(id) ON DELETE CASCADE`, and `loadProfile` had no `is_deleted` guard.
- **Changes Implemented:**
  - `supabase/migrations/0019_account_deletion_retention.sql`: Added `is_deleted` / `deleted_at` on `profiles`, blocked deletion when pending/accepted loans exist or when Primary Head has active members, cleaned up ephemeral tables & captures text/doc links, and anonymized profile to `'Deleted Member'` instead of cascading delete.
  - `src/types/database.ts` & `src/auth/AuthProvider.tsx`: Sign out and block recreation if `is_deleted = true`.
  - `app/settings.tsx`: Explicit confirmation BottomSheet explaining retention & loan/headship rules.
  - `supabase/tests/phase1_v2_account_deletion_tests.sql`: Rollback SQL PASS/FAIL verification.
- **Verification:** `tsc --noEmit` (0 errors), `eslint .` (0 errors), `jest` (16 suites, 115 tests passed). Live SQL test pending user execution in Supabase SQL Editor.

## Phase 2 — Offline Storage and Synchronization: COMPLETE
- **Verified Problems:** Single `SecureStore` JSON array (`xpenza_offline_expense_queue_v1`), no per-user/family isolation, no concurrency lock, no edit/delete for pending items, no exponential backoff or permanent-vs-transient error split.
- **Root Cause:** Phase 15 MVP stored all offline entries in a single untyped `SecureStore` key and used direct `transactions.insert` instead of `save_manual_expense`.
- **Changes Implemented:**
  - Installed `expo-sqlite` and rewrote `src/offline/offlineQueue.ts` using transactional SQLite (`xpenza_offline_v2.db`, `offline_expenses` table indexed by `(user_id, family_id, queued_at)`), one-time migration from legacy `SecureStore`, `withQueueLock` mutex, `activeFlushPromise` concurrency guard, exponential backoff (`computeBackoffIso`), permanent vs transient error classification (`failed` vs `pending`), and `save_manual_expense` RPC sync + best-effort receipt upload.
  - `src/expenses/ExpensesProvider.tsx`: Per-user/family queue loading, edit & delete support for pending items, `offlineCounts` (`pending`, `failed`), and `syncOfflineNow`.
  - `app/(tabs)/index.tsx`: Offline queue banner with pending/failed counts and manual **Sync now** button.
  - `src/offline/__tests__/phase15.test.ts`: Added tests for per-user isolation, edit/delete, permanent failure marking, and backoff.
- **Verification:** `tsc --noEmit` (0 errors), `eslint .` (0 errors), `jest` (16 suites, 116 tests passed).

## Phase 3 — Demo Data Isolation: COMPLETE
- **Verified Problems:** `seed_demo_data()` was exposed in production `app/settings.tsx` and inserted untagged rows into `public.transactions`, contaminating genuine totals, budgets, reports, and AI summaries.
- **Changes Implemented:**
  - `supabase/migrations/0020_demo_data_isolation.sql`: Added `is_demo boolean NOT NULL DEFAULT false`, made `seed_demo_data()` idempotent via deterministic `client_id`, and added `reset_demo_data()` deleting strictly `is_demo = true`.
  - `app/settings.tsx`: Gated `Load 3-Month Demo Data (Dev)` and `Reset Demo Data (Dev)` behind `__DEV__`.
  - `src/budgets/calculations.ts`, `src/reports/reportExport.ts`, `src/insights/insights.ts`: Excluded `is_demo = true` from budgets, reports, forecasts, and insights.
  - `supabase/tests/phase3_v2_demo_isolation_tests.sql`: Rollback SQL PASS/FAIL verification.
- **Verification:** `tsc --noEmit` (0 errors), `eslint .` (0 errors), `jest` (16 suites, 116 tests passed).

## Phase 4 — Financial Correctness: COMPLETE
- **Verified Problems:** `record_loan_repayment` lacked `client_id` idempotency on retries; `transactions` allowed shrinking an expense amount below its existing linked refunds; `parseAmountToPaise` had no upper bound.
- **Changes Implemented:**
  - `src/expenses/money.ts`: Added `MAX_AMOUNT_PAISE` (`9_999_999_999`) cap and centralized `formatInrPaise(paise, { sign, type })`.
  - `supabase/migrations/0021_financial_invariants.sql`: Added `client_id` unique column + idempotency to `record_loan_repayment`, and `trg_check_expense_refund_invariant` trigger preventing shrinking an expense below its active linked refunds.
  - `src/money/familyMoney.ts`: Passes `p_client_id` to `record_loan_repayment`.
  - `supabase/tests/phase4_v2_financial_invariants_tests.sql`: Rollback SQL PASS/FAIL verification.
- **Verification:** `tsc --noEmit` (0 errors), `eslint .` (0 errors), `jest` (16 suites, 116 tests passed).

## Phase 5 — Budgets, Dates and Reporting: COMPLETE
- Created centralized IST date utilities in `src/utils/istDate.ts` (`getIstNowParts`, `getIstMonthKey`, `getIstDateKey`, `getDaysInMonth`, `getIstMonthBounds`, `shiftIstMonthKey`, `isValidMonthKey`, `isInIstDateRange`).
- Updated `src/budgets/BudgetsProvider.tsx` with `budgetsByKey` cache, independent `currentMonthBudgets`, and strict `budgetAlertCount` filtering.
- Updated `app/(tabs)/index.tsx` to read `currentMonthBudgets` and `budgetAlertCount` independently of Budget tab browsing.
- Updated `src/reports/reportExport.ts`, `app/reports.tsx`, and `src/insights/insights.ts` to use IST date boundaries, custom/last-month reporting, live preview, and temp export file cleanup.
- Verified: `tsc --noEmit` (0 errors), `eslint .` (0 errors), `jest` (17 suites, 120 tests passed including `istDate.test.ts`).

## Phase 6 — Expense Capture and Reconciliation: COMPLETE
- Updated `plugins/withSmsReader.js` & `android/app/src/main/java/com/xpenza/app/SmsReaderModule.kt` to accept `beforeMs` cursor for SMS inbox pagination beyond 500 messages.
- Added `readInboxSmsPaginated` in `src/capture/smsBridge.ts` and `activeSmsSyncPromise` concurrency mutex in `src/capture/smsClient.ts`.
- Updated `app/expense/text.tsx` to preserve unresolved drafts on partial batch failure while removing already-saved drafts.
- Updated `app/expense/statement.tsx` to clear PDF password state inside `finally` even on exceptions.
- Added `src/capture/__tests__/smsBridge.test.ts`; verified `tsc --noEmit`, `eslint .`, and `jest` (18 suites, 121 tests passed).

## Phase 7 — AI Correctness and Reliability: COMPLETE
- Created `supabase/migrations/0022_ai_query_fixes.sql`: fixed `b.amount` in `ai_query_budget_status` (and restricted family-wide budgets to heads), fixed `ORDER BY net_spend DESC` in `ai_query_top_categories`, and excluded `is_demo = true` across AI spend/category/vendor RPCs.
- Updated `supabase/functions/ask-ai/index.ts` to check RPC `error` explicitly and return HTTP 500 instead of treating failed queries as ₹0.
- Updated `app/ask-ai.tsx` to fetch real `bill_reminders` for `computeMonthForecast`.
- Added `supabase/tests/phase7_v2_ai_query_tests.sql`; verified `tsc --noEmit`, `eslint .`, and `jest` (18 suites, 121 tests passed).

## Phase 8 — Performance and Architecture: COMPLETE
- Added `refreshSeqRef` stale-response guard and `loadError` preservation in `src/expenses/ExpensesProvider.tsx`.
- Virtualized `app/(tabs)/activity.tsx` with `FlatList` (`initialNumToRender=15`, `maxToRenderPerBatch=15`, `windowSize=7`, `removeClippedSubviews`).
- Replaced `Intl.DateTimeFormat.formatToParts` in `src/expenses/history.ts` with `getIstDateKey` from `src/utils/istDate.ts` (10,000-transaction benchmark dropped from 1,575ms to 81ms).
- Added `src/expenses/__tests__/performance.test.ts`.

## Phase 9 — Defensive Security and Privacy Engineering: COMPLETE
- Verified `.gitignore` excludes `.env*.local`, keystores, and native folders.
- Audited `src/`, `app/`, and `supabase/functions/` `console.*` calls: confirmed zero PII, passwords, or bill/SMS text logged.

## Phase 10 & 11 — Functional UX Improvements & Partially Implemented Features: COMPLETE
- Persisted light/dark theme override in `SecureStore` (`xpenza_theme_mode_v1`) in `src/theme/ThemeProvider.tsx`.
- Fixed transaction amount sign polarity in `app/(tabs)/activity.tsx` (Expense negative, Income/Refund positive, Transfer neutral).
- Added recoverable `loadError` Retry banner in `app/(tabs)/activity.tsx`.

## Phase 12 — Testing, CI and Release Readiness: COMPLETE
- Created `.github/workflows/ci.yml` (`npm ci`, `typecheck`, `lint`, `jest --runInBand`, `expo-doctor`).
- Verified `android/local.properties` is absent and `reactNativeArchitectures=arm64-v8a` is configurable via Gradle `-PreactNativeArchitectures`.
- Note: Live Supabase SQL execution and release APK build require manual execution in Supabase SQL Editor and Android Gradle.

## Phase 13 — Documentation and V2 Preparation: COMPLETE
- Created/updated `README.md`, `ARCHITECTURE.md`, `DATABASE_MIGRATION_GUIDE.md`, `TESTING.md`, `RELEASE_CHECKLIST.md`, `BACKUP_AND_RECOVERY.md`, `V2_FEATURE_INVENTORY.md`, `CHANGELOG.md`, `V2_IMPLEMENTATION_PLAN.md`, and `V2_PROGRESS.md`.
