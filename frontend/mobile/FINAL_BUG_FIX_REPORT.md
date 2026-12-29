# XpenZa — Final Bug Fix Report

1. **Personal Merchant & Payment Method Analytics Over-Counting (`financialEngine.ts`):** Fixed via `resolvePersonalTxDeltaPaise()` with `allTxs` cross-period lookup (`allocated` vs `paid`).
2. **Private Expenses Leaking into Family AI Queries (`aiQueryEngine.ts`):** Fixed via `getScopedExpenseAmountPaise()`.
3. **Indian Currency Parsing Bug (`aiQueryEngine.ts`):** Fixed via `parseIndianQueryAmountPaise()` (`1,000`, `1,00,000`, `1.5 lakh`, `2k`).
4. **Bills Category Hijacked by Upcoming Reminders (`aiQueryEngine.ts`):** Fixed to require `upcoming|reminder|due` without spend verbs.
5. **Activity Treemap Ignoring Active Filters (`activity.tsx`):** Rebuilt directly from `filtered`.
6. **Personal Budget Drilldown Missing Shared Expenses (`activity.tsx`, `history.ts`):** Switched to `'has_share'` and allowed own private rows when `memberId === currentUserId`.
7. **AI Navigation Parameters Ignored (`activity.tsx`):** Wired `minAmount`, `maxAmount`, `strictMin`, `strictMax`, `privateOnly`, `paymentMethod`, and `search`.
8. **Negative Net Spending Clamped to Zero (`financialEngine.ts`):** Removed clamping on `calculateFamilySpendingPaise` and `calculatePersonalBreakdown`.
9. **Private Refunds Reducing Family Spending (`financialEngine.ts`):** Added `parent?.is_private` guard in `calculateFamilySpendingPaise`.
10. **Historical 7-Day Bar Graph Disconnected from `selectedDayKey` (`analytics.tsx`):** Anchored `getIstDaysBack(7, selectedDayKey, todayKey)` around the selected date.
11. **Category Icon & Colour Persistence (`activity.tsx`, `add.tsx`, `budget.tsx`):** Propagated `iconName` and `customColor` to `CategoryIconBadge`.
12. **Deferred Income UI Reintroduced (`family.tsx`, `reports.tsx`, `reportExport.ts`):** Removed `Expense vs Income`, `ownerIncome` UI, and report income lines; documented in `docs/FUTURE_FEATURES.md`.
13. **Floating TabBar Clipping Bottom Content (`index.tsx`, `activity.tsx`, `budget.tsx`, `family.tsx`, `analytics.tsx`):** Increased `paddingBottom` to `132` on tab screens and `96` on `analytics.tsx`.
14. **Family Name Change (`FamilyProvider.tsx`, `family.tsx`):** Added `renameFamily` for `primary_head` with bottom sheet UI.
