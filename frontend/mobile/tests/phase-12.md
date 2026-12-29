# Phase 12 Manual Test Script — Bank Statement Import

## Pre-requisites
1. Run `supabase/migrations/0015_statement_import_rpc.sql` in **Supabase SQL Editor**.
2. Run `supabase/tests/phase12_statement_tests.sql` in **Supabase SQL Editor** and confirm `PASS: All Phase 12 Statement SQL tests passed!`.
3. Deploy `supabase/functions/parse-statement/index.ts` in **Supabase Dashboard → Edge Functions**.
4. Install the updated Phase 12 APK on your Android phone (`10BG6R07KG0092R`).

## Test Cases

### P12-01: CSV Import & Missing Entries
1. Tap **+ → Import statement** and pick a bank `.csv` file.
2. **Expected:** Statement summary shows Debits/Credits totals and groups rows into **Missing**, **Possible (±3 days)**, **Refunds**, **Matched**, and **Ignored**.
3. Verify ATM withdrawals and self-transfers show as **Transfer** (not spending).
4. Tap **Confirm & Import Selected**.
5. **Expected:** Selected missing entries are added to Activity.

### P12-02: Re-upload & Overlapping Statement Dedup
1. Pick the **same** `.csv` (or an overlapping statement) again.
2. **Expected:** Previously imported rows show as **Matched**, and confirming adds nothing twice.

### P12-03: Password-Protected PDF
1. Pick a password-protected bank `.pdf` statement.
2. Enter a wrong password first → **Expected:** Shows `Incorrect PDF password. Please try again.`
3. Enter the correct password → **Expected:** Unlocks, parses rows, and clears password from memory.
