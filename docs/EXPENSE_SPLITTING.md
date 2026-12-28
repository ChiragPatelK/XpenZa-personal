# Family Expense Splitting — XpenZa V2

## Overview
Family members can split any non-private expense among 2 or more active members of the same family, choosing who paid (`paid_by`) and either **Equal split** or **Custom amounts**.

## Database Schema (`supabase/migrations/0029_family_expense_splitting.sql`)
- `transactions.paid_by UUID REFERENCES public.profiles(id)` — defaults to `user_id` for legacy entries.
- `transactions.split_method TEXT NOT NULL DEFAULT 'none' CHECK (split_method IN ('none', 'equal', 'custom'))`.
- `public.transaction_shares (id, transaction_id, user_id, share_amount, created_at)` with `UNIQUE(transaction_id, user_id)` and `share_amount >= 0`.
- **RLS:** Members can read shares only for transactions in their active family that are not `is_private = true` (unless owner).

## Atomic RPC (`save_shared_expense`)
- Validates `auth.uid()`, active family membership, `p_amount > 0`, `p_paid_by` in active family, `>= 2` distinct active family participants, and `SUM(share_amount) = p_amount`.
- Idempotent on `(user_id, client_id)` so network retries or offline queue flushes never duplicate transactions or shares.

## Equal Split Rounding
`calculateEqualSplit(totalPaise, participantIds)` divides `totalPaise` by `n` using integer division (`Math.floor`), assigning the remainder `totalPaise % n` (+1 paisa each) deterministically to the first `remainder` participants so `sum(shares) === totalPaise` always holds.
