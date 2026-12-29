# XpenZa V2 Manual Test Checklist

## Pre-Requisites
- Run `supabase/migrations/0029_family_expense_splitting.sql` in Supabase SQL Editor.
- Optionally run `supabase/tests/phase2_v2_final_splitting_tests.sql` (rolls back automatically).

## Core Flows
1. **Auth & Family Guard:** Sign in with email/Google -> confirm user is directed to Family setup if not in a family, never personal-only onboarding.
2. **Home (Family | Personal):**
   - Switch between `Family` (teal card) and `Personal` (violet card).
   - Tap `See breakdown` on Personal card -> verify Paid directly, Split shares, Private expenses, Refunds, and Total paid for family.
   - Tap bars on the 7-day chart -> verify day amount updates.
3. **Add Expense & Splitting:**
   - Open `+` -> verify `Expense | Split | Private` tabs (no Income tab).
   - Enter `₹300`, choose `Split`, pick `Paid by`, tap `Choose shares` -> verify Equal split (`₹150` each for 2 members) and Custom split validation (`Remaining` / `Over by`).
   - Save split -> verify it appears in Home, Activity, and `Member contributions` on Family tab.
4. **Offline Split Sync:**
   - Enable Airplane mode -> save a Split expense -> confirm `Pending sync` badge appears -> disable Airplane mode -> tap `Sync now` -> confirm single server entry with `transaction_shares`.
5. **Activity & Advanced Filters:**
   - Tap member chips (`Everyone`, `<Member>`) and `Filters` -> test `Paid by` vs `Has a share`, `Split expenses only`, category, payment method, min/max ₹, and date presets.
   - Verify `Income` tab still shows historical income read-only.
6. **Spend Analysis (`app/analytics.tsx`):**
   - Open `Spend analysis` from Home -> toggle `Family | Personal`, `7D | Month`, `Category | Paid by / Share type`, and tap a category/member row to drill down into Activity.
7. **Privacy:**
   - Log a `Private` expense as Member A -> verify Member B sees only the amount in Home/Activity/Analytics (`Private`), never category/note/receipt.
