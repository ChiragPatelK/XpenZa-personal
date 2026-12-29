# Changelog

## V2 Stabilization (Phases 0–13)
- **Phase 0**: Fixed SQL test exception-swallowing in `phase4`, `phase6`, `phase8`, and `phase9` test scripts; established baseline verification.
- **Phase 1**: Added `0019_account_deletion_retention.sql` and explicit confirmation UI to anonymize deleted users while preserving historical family totals.
- **Phase 2**: Replaced single-array SecureStore offline queue with transactional SQLite (`xpenza_offline_v2.db`), per-(user, family) isolation, mutex locking, backoff, and edit/delete support.
- **Phase 3**: Added `0020_demo_data_isolation.sql` (`is_demo` flag), gated demo seeding behind `__DEV__`, and excluded demo records from budgets/reports/insights/AI.
- **Phase 4**: Added `0021_financial_invariants.sql` for idempotent loan repayments (`client_id`) and refund-over-expense database triggers; centralized paise/INR formatting.
- **Phase 5**: Added `src/utils/istDate.ts`, month-keyed budget caching (`BudgetsProvider`), independent Home current-month budget slice, and IST report previews with temp-file cleanup.
- **Phase 6**: Added cursor-paginated Android SMS reading (>500 messages), SMS sync concurrency guard, partial-failure draft preservation in Text entry, and exception-safe PDF password clearing.
- **Phase 7**: Added `0022_ai_query_fixes.sql` (`b.amount`, `ORDER BY net_spend DESC`, member budget privacy, `is_demo = false`), explicit RPC error handling in `ask-ai`, and real `bill_reminders` in `AskAiScreen`.
- **Phase 8**: Added stale-response sequence guard and `loadError` preservation in `ExpensesProvider`, virtualized `ActivityTabScreen` with `FlatList`, and eliminated O(N) `Intl.DateTimeFormat` overhead in `history.ts` (10k benchmark: 1,575ms → 81ms).
- **Phase 9–11**: Verified zero PII logging, persisted theme mode in `SecureStore`, fixed refund/transfer amount sign polarity, and added recoverable error UI.
- **Phase 12–13**: Added `.github/workflows/ci.yml` and complete architecture, migration, backup, testing, release, and V2 inventory documentation.
