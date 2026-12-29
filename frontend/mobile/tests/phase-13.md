# Phase 13 Manual Test Script — Family Money

## Pre-requisites
1. Run `supabase/migrations/0016_family_money_rpcs.sql` in **Supabase SQL Editor**.
2. Run `supabase/tests/phase13_family_money_tests.sql` in **Supabase SQL Editor** and confirm `PASS: All Phase 13 Family Money SQL tests passed!`.

## Test Cases

### P13-01: Income & Allowance
1. Open **Family → Income & Allowance → Add Income** and save ₹45,000.
2. Open **Send Allowance**, pick a member, and send ₹2,000.
3. **Expected:** Home & Budget spending totals do **not** increase from income or allowance.

### P13-02: Linked Refund
1. Open an expense in **Activity** and tap **Add Refund / Cashback**.
2. Enter a partial refund (e.g. ₹150) and save.
3. **Expected:** Net spend decreases by ₹150; entering more than the original expense is blocked.

### P13-03: Lending & Part Repayment
1. On **Family → Lending**, tap **Lend Money**, pick a family member, and send ₹1,000.
2. Sign in as the borrower (or check **You owe**), tap **Accept**.
3. Tap **Part Repay** (₹400).
4. **Expected:** Pending balance updates to ₹600, and spending totals remain unchanged.

### P13-04: Personal Bill Reminders
1. Open **Budget → Personal Bill Reminders → Add**, add a monthly bill due within 7 days.
2. Check **Home** → **Bills due in next 7 days** shows it; tap **Paid** to advance to next month.
