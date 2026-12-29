# XpenZa — Final Bug Fix Report

1. **Personal Merchant & Payment Method Analytics Over-Counting (`financialEngine.ts`):** Used `paid_by` / `user_id` and full `tx.amount` instead of `sharesByTxId` allocated shares and refunds. Fixed via `resolvePersonalTxDeltaPaise()` with `allTxs` cross-period lookup.
2. **Private Expenses Leaking into Family AI Queries (`aiQueryEngine.ts`):** `aboveMatch` and `biggest` allowed `t.user_id === snap.userId` private rows even in `family` scope. Fixed via `getScopedExpenseAmountPaise()`.
3. **Indian Currency Parsing Bug (`aiQueryEngine.ts`):** `"above ₹1,000"` parsed as `₹1`. Fixed via `parseIndianQueryAmountPaise()`.
4. **Bills Category Hijacked by Upcoming Reminders (`aiQueryEngine.ts`):** `"How much did we spend on Bills?"` matched `bill|bills` and returned upcoming reminders. Fixed to require `upcoming|reminder|due` without spend verbs.
5. **Activity Treemap Ignoring Active Filters (`activity.tsx`):** `treemapBlocks` read unfiltered `expenses` for `getIstMonthKey()`. Rebuilt directly from `filtered`.
6. **Personal Budget Drilldown Missing Shared Expenses (`activity.tsx`, `history.ts`):** `budgetDrilldown` used `memberMatchMode: 'owner'` and blocked own private rows. Switched to `'has_share'` and allowed own private rows when `memberId === currentUserId`.
7. **AI Navigation Parameters Ignored (`activity.tsx`):** `minAmount`, `maxAmount`, `strictMin`, `strictMax`, `privateOnly`, `paymentMethod`, and `search` were not consumed from `useLocalSearchParams`. Wired all parameters and stale-filter reset.
8. **Negative Net Spending Clamped to Zero (`financialEngine.ts`):** `Math.max(0, ...)` hid net refund months (`-₹500`). Removed clamping on `calculateFamilySpendingPaise` and `calculatePersonalBreakdown`.
9. **Private Refunds Reducing Family Spending (`financialEngine.ts`):** Added `parent?.is_private` guard in `calculateFamilySpendingPaise`.
10. **Historical 7-Day Bar Graph Disconnected from `selectedDayKey` (`analytics.tsx`):** Anchored `getIstDaysBack(7, selectedDayKey, todayKey)` around the selected date.
11. **Category Icon & Colour Persistence (`activity.tsx`, `add.tsx`, `budget.tsx`):** Propagated `iconName` and `customColor` to `CategoryIconBadge`.
12. **Deferred Income UI Reintroduced (`family.tsx`, `reports.tsx`, `reportExport.ts`):** Removed `Expense vs Income`, `ownerIncome` UI, and report income lines; documented in `docs/FUTURE_FEATURES.md`.
13. **Floating TabBar Clipping Bottom Content (`index.tsx`, `activity.tsx`, `budget.tsx`, `family.tsx`, `analytics.tsx`):** Increased `paddingBottom` to `132` on tab screens and `96` on `analytics.tsx`.
14. **Family Name Change (`FamilyProvider.tsx`, `family.tsx`):** Added `renameFamily` for `primary_head` with bottom sheet UI.
