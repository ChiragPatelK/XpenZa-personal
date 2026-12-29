# XpenZa V2.3 — Financial Audit & Reconciliation

## 1. Defects Identified & Fixed

1. **Personal Merchant Analytics (`getMerchantSpending` in `src/expenses/financialEngine.ts`)**
   - **Root Cause:** Filtered by `paid_by === userId` and summed full `tx.amount`, ignoring `sharesByTxId` split allocations and refunds.
   - **Fix:** Unified on `resolvePersonalTxDeltaPaise()` with `sharesByTxId` and cross-period `allTxs` parent lookup. Chirag paying ₹900 split 3 ways now reports ₹900 in Family scope and ₹300 in Chirag's Personal scope.

2. **Personal Payment Method Analytics (`getPaymentMethodSpending` in `src/expenses/financialEngine.ts`)**
   - **Root Cause:** Filtered by creator `tx.user_id === userId` and summed full `tx.amount`, ignoring `paid_by`, `sharesByTxId`, and refunds.
   - **Fix:** Added `allocated` (default) vs `paid` mode using `resolvePersonalTxDeltaPaise()` and `getTxPayer()` with refund support.

3. **Personal Category Analytics (`getCategorySpending` in `src/expenses/financialEngine.ts`)**
   - **Root Cause:** Masked the owner's own private expense category to `'Private'` in Personal mode.
   - **Fix:** In `personal` scope, preserves `tx.category_id` and `tx.category_name` for the authorized owner while keeping `family` scope private-free.

4. **Cross-Period Refunds (`resolvePersonalTxDeltaPaise`)**
   - **Root Cause:** Filtered period slices lost `refund_of_id` parent lookup when the original shared expense occurred in a prior month.
   - **Fix:** Added optional `allTxs` parent-lookup parameter across `calculatePersonalBreakdown`, `calculatePersonalSpendingPaise`, `calculateMemberContributions`, `getCategorySpending`, `getDailySpending`, `getMerchantSpending`, `getPaymentMethodSpending`, and `computeBudgetDashboard`.

5. **Personal Budgets & Family Treemap (`src/budgets/calculations.ts`)**
   - **Root Cause:** `computeBudgetDashboard` filtered personal budgets by `tx.user_id` instead of `sharesByTxId` and emitted a `'Private'` block in Family treemaps.
   - **Fix:** Uses `resolvePersonalTxDeltaPaise()` for personal budgets and removes private blocks from Family treemaps.

6. **AI Query Scope & Indian Currency Parsing (`src/insights/aiQueryEngine.ts`)**
   - **Root Cause:** `aboveMatch` and `biggest` used `(!t.is_private || t.user_id === snap.userId)` even in `family` scope, and parsed `"₹1,000"` as `1`.
   - **Fix:** Unified on `getScopedExpenseAmountPaise()` (zero private leakage in Family scope; allocated share in Personal scope) and added `parseIndianQueryAmountPaise()` (`1,000`, `1,00,000`, `1.5 lakh`, `2k`).

7. **Activity Treemap Filter Parity (`app/(tabs)/activity.tsx`)**
   - **Root Cause:** `treemapBlocks` used unfiltered `expenses` and `getIstMonthKey()`.
   - **Fix:** Recomputes `treemapBlocks` directly from `filtered`.

8. **Heatmap Performance (`getMonthlyDailyHeatmap` in `src/expenses/financialEngine.ts`)**
   - **Root Cause:** `analytics.tsx` scanned `expenses` 28–31 times per render via `getDailySpending()`.
   - **Fix:** Single O(N) pass `getMonthlyDailyHeatmap()`.

## 2. Controlled Financial Reconciliation Fixture (Verified by Jest)
- **Setup:** Chirag pays ₹900 (split 3 ways: Chirag/Bhavy/Priya ₹300 each), Bhavy pays ₹600 (normal family), Priya records ₹400 private.
- **Verified Outputs:**
  - Family spending: `₹1,500`
  - Chirag personal: `₹300` | Bhavy personal: `₹900` | Priya personal: `₹700`
  - Paid for family: Chirag `₹900`, Bhavy `₹600`, Priya `₹0`
  - After ₹300 refund on ₹900 split: Family `₹1,200`, Chirag `₹200`, Bhavy `₹800`, Priya `₹600`
  - Cross-period Dec refund on Nov ₹900 split: Chirag Dec refund reduction `₹100`
