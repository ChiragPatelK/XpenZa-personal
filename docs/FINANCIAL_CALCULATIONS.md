# Financial Calculations — XpenZa V2

All monetary arithmetic in `src/expenses/financialEngine.ts` uses **integer paise** (`100 paise = ₹1`) to prevent IEEE-754 floating-point drift.

## 1. Family Spending (`calculateFamilySpendingPaise`)
- **Included:** Confirmed/active `expense` transactions in the active family (`is_demo = false`, `deleted_at IS NULL`, `status !== 'flagged'`).
- **Private entries:** Included at face amount; category/note/receipt remain masked for non-owners.
- **Refunds:** Linked/unlinked `refund` transactions subtract from net spending, floored at `0`.
- **Excluded:** `transfer`, `income`, `flagged`, `deleted_at != null`, and `is_demo = true`.

## 2. Amount Paid (`calculateAmountPaidPaise`)
- Attributes each expense to `paid_by ?? user_id` (falling back to `user_id` for legacy non-split records).
- Subtracts refunds attributed to that payer.

## 3. Personal Spending Breakdown (`calculatePersonalBreakdown`)
- **Paid directly (`paidDirectPaise`):** Non-split, non-private expenses where `paid_by ?? user_id === userId`.
- **Split shares (`splitSharePaise`):** Sum of `transaction_shares.share_amount` for `userId` on non-private split expenses (regardless of who paid the bill).
- **Private expenses (`privatePaise`):** User's own `is_private = true` expenses.
- **Refunds (`refundPaise`):** User's refunds (or proportional share on split refunds via `calculateRefundAllocations`).
- **Net Personal Spending:** `GREATEST(0, paidDirectPaise + splitSharePaise + privatePaise - refundPaise)`.
- **Total Paid for Family:** `calculateAmountPaidPaise(txs, userId, monthKey)`.

## 4. Indian Currency Formatting (`formatIndianCurrency`)
- Uses `en-IN` grouping (`₹1,25,000`, `₹33,298.13`, `−₹10,945.12`) via `Intl.NumberFormat('en-IN')`, omitting `.00` for whole rupee amounts.
