# Phase 15 Manual Test Script — Offline, Reports & Release

## Pre-requisites
1. Run `supabase/migrations/0018_phase15_release_rpcs.sql` in **Supabase SQL Editor**.
2. Run `supabase/tests/phase15_release_tests.sql` in **Supabase SQL Editor** and confirm `PASS: All Phase 15 Release SQL tests passed!`.

## Test Cases

### P15-01: Add Offline, Then Reconnect
1. Turn off Wi-Fi and Mobile Data on your phone.
2. Add a manual cash expense (`₹120`, `Food`, `Offline Chai`).
3. **Expected:** Expense appears immediately with `pending_sync` status and offline notice.
4. Turn Wi-Fi/Data back on and return to the app.
5. **Expected:** Expense syncs automatically without creating duplicates.

### P15-02: PDF & CSV Reports
1. Open **Profile & settings → Export PDF / CSV Reports**.
2. Export both **PDF** and **CSV** for the current month.
3. **Expected:** Share sheet opens with valid `.pdf` and `.csv` files; other members' private entries remain masked.

### P15-03: Demo Data, Onboarding & Account Deletion
1. Open **Profile & settings → Load 3-Month Demo Data** and verify ~30 demo expenses appear.
2. Open **App Onboarding Tour** and step through all 3 cards.
3. Test **Release APK** (`android/app/build/outputs/apk/release/app-release.apk`) installation on demo phones.
