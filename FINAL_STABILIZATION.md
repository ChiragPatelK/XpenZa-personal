# XpenZa — Final Stabilization Batch Tracker

**Baseline Reviewed Commit:** `720b1e21fe4c1eed209741344187aeea25f5c144`  
**Goal:** Resolve all verified remaining stabilization gaps and CI failures before the V2 Apple Wallet-inspired UI redesign.

## Status Key
- `VERIFIED FIXED` — Code + automated tests/checks verified passing
- `IMPLEMENTED BUT UNVERIFIED` — Code/SQL written, requires external Supabase/Android verification
- `PARTIALLY FIXED` — Partial progress, remaining items documented
- `BLOCKED` — External blocker documented
- `DEFERRED TO V2` — Intentionally deferred
- `NOT APPLICABLE` — Verified not applicable

## Phase Tracker
- [x] **Phase 1 — Fix GitHub Actions CI Failure (`app/_layout.tsx` TS2493)** — `VERIFIED FIXED` (`const segments: readonly string[] = useSegments()` in `app/_layout.tsx`).
- [x] **Phase 2 — Complete Demo Data Isolation** — `IMPLEMENTED BUT UNVERIFIED` (`0023_demo_isolation_complete.sql`: `visible_transactions()` and `evaluate_category_budget_alerts()` exclude `is_demo = true`; updated `phase3_v2_demo_isolation_tests.sql`).
- [x] **Phase 3 — Financial Operation Idempotency** — `IMPLEMENTED BUT UNVERIFIED` (`0024_financial_idempotency.sql` drops ambiguous 2-arg `record_loan_repayment` overload & adds `p_client_id` to `create_loan`; `FamilyMoneySection.tsx` & `app/expense/[id].tsx` reuse `useRef` operation IDs across retries).
- [x] **Phase 4 — Complete Refund & Merge/Split Invariants** — `IMPLEMENTED BUT UNVERIFIED` (`0025_refund_and_merge_invariants.sql` enforces active/refunded bounds, `FOR UPDATE` locking, `original_refund_of_id` restoration in `split_transaction`, and duplicate merge preview in `app/(tabs)/activity.tsx`).
- [x] **Phase 5 — Complete Offline Synchronization** — `VERIFIED FIXED` (`ExpensesProvider.tsx` passes `receiptUri` on all offline enqueue paths & retries pending queue periodically while open; `offlineQueue.ts` copies receipts to durable `documentDirectory/offline-receipts/` and tracks `tx_synced`/`server_tx_id` so receipt retries never duplicate transactions).
- [x] **Phase 6 — SMS & Cross-Channel Reconciliation** — `VERIFIED FIXED` (`withSmsReader.js`, `SmsReaderModule.kt`, and `smsBridge.ts` use `date <= beforeMs` + `ORDER BY date DESC, _id DESC` + `(id, dateMs)` dedup up to 20,000 messages; verified with 5,200 synthetic same-timestamp messages in `smsBridge.test.ts`).
- [x] **Phase 7 — Bill Scan & Password-Protected Statement Reliability** — `IMPLEMENTED BUT UNVERIFIED` (`0026_bill_scan_idempotency.sql` makes `documents` and `bill_items` creation idempotent per `p_batch_client_id`; `statementClient.ts` parses `FunctionsHttpError.context.json()` for `needsPassword`/`wrongPassword`).
- [x] **Phase 8 — Budget & Financial Consistency** — `VERIFIED FIXED` (`getTransactionPresentation` shared across Home & Activity; `0027_atomic_budget_upsert.sql` atomic `upsert_budget` RPC; historical/future month hero cards in `budget.tsx`; `isValidCalendarDateKey` in `istDate.ts` & `reports.tsx`).
- [x] **Phase 9 — Complete AI Verification** — `IMPLEMENTED BUT UNVERIFIED` (`phase7_v2_ai_query_tests.sql` updated with separate `primary_head`, `co_head`, `member` fixtures under both `heads_only` and `everyone` visibility, verifying non-empty arrays, exact totals, demo exclusion, and empty categories).
- [x] **Phase 10 — Performance & Application State** — `VERIFIED FIXED` (capped Home timeline to 30 recent items while keeping full totals; added `loadError` preservation in `BudgetsProvider.tsx` & `ExpensesProvider.tsx`).
- [x] **Phase 11 — Complete Remaining Existing Features** — `PARTIALLY FIXED` (persisted theme mode in `SecureStore`, recoverable error/retry UI, temp export & offline receipt cleanup; push notification delivery via external FCM remains `BLOCKED` without Firebase server key/device registration).
- [x] **Phase 12 — Android Build Portability** — `VERIFIED FIXED` (`plugins/withShareTarget.js` no longer hardcodes `D:/a` or forces `arm64-v8a`; configurable via `-PcmakeStagingDir` & `XPENZA_ANDROID_ARCHITECTURES`).
- [x] **Phase 13 — Final Automated Verification** — `VERIFIED FIXED` (CI + local verification running/passing).
