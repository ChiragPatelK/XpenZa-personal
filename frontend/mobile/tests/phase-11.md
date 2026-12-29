# Phase 11 Manual Test Script — SMS Capture

## Pre-requisites
1. Run `supabase/migrations/0014_sms_capture_rpc.sql` in **Supabase SQL Editor**.
2. Run `supabase/tests/phase11_sms_tests.sql` in **Supabase SQL Editor** and confirm `PASS: All Phase 11 SMS SQL tests passed!`.
3. Install the Phase 11 APK on your Android phone (`10BG6R07KG0092R`).

## Test Cases

### P11-01: Permission Denied Graceful Fallback
1. Tap **+** → **Sync bank SMS** (or **Profile & settings → Bank SMS sync**).
2. Read the rationale screen and tap **Skip — Use App Without SMS** (or deny permission).
3. **Expected:** App returns cleanly; Cash, Text, Bill Scan, and Screenshot Share continue working normally.

### P11-02: First Sync Lookback & Re-sync Dedup
1. Open **Bank SMS sync**, tap **Allow SMS Access** and grant permission.
2. Verify first-sync lookback defaults to **7 days (Default)**. Tap **Sync Bank SMS Now**.
3. **Expected:** Bank/UPI debits (including BOB `Dr.` and ICICI `; PAYEE credited` / `Info-UPI/...`) are saved once; OTPs, promos, balance alerts, bill/due reminders, failed alerts, and personal chats are ignored.
4. Select a rescan window (`1d` / `7d` / `14d` / `30d`) and tap **Rescan last N days**.
5. **Expected:** `Duplicates skipped` counts already-synced SMS; nothing is added twice, and **Show why N were skipped** lists exact reasons.

### P11-03: Debit With Balance & "Credited" Wording
1. Check a synced UPI debit SMS that contains both `Avl Bal` and `VPA ... credited` (or `; SWIGGY credited`).
2. **Expected:** Logged as an expense (not ignored).

### P11-04: Shop Card Payment vs Credit Card Bill Payment
1. Check a shop POS/card swipe SMS (`at <Merchant>`).
2. **Expected:** Saved as an expense.
3. Check an explicit credit card bill payment or self-transfer SMS.
4. **Expected:** Saved as a **transfer** (excluded from spend totals).

### P11-05: Unknown Vendor Review & Always Remember
1. For an unknown merchant (e.g. corporate name not matched locally or by AI), verify it is saved as **flagged** and appears in **Needs your review** and **Home → Needs check**.
2. Enter a Vendor name, pick a Category, check **Always use this**, and tap **Save & Approve**.
3. **Expected:** Expense is confirmed and future SMS from that vendor auto-categorize.

### P11-06: Reversal Review
1. If a reversal/refund SMS matches a saved payment, verify it appears under **Needs your review** as `Reversal detected`.
2. Tap **View original** or **Acknowledge** and verify it is not silently ignored.

### P11-07: Dev Test Sender Mode & Gated Auto-Sync
1. In a dev build, enable **DEV ONLY: Test SMS sender mode**, enter a test phone number, and send 5 bank-style SMS in one chat (including two with the same amount).
2. **Expected:** All 5 are processed individually; different reference numbers save separately; same amount without reference prompts Merge / Keep both.
3. Set **Auto-sync setting** to **When I open the app** (only active after at least one manual sync). Reopen the app and verify new SMS sync automatically without duplicating existing ones.
