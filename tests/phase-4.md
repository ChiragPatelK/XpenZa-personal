# Phase 4 Manual Test Script — Family

**Devices:** Two Android phones (Phone A = Primary Head, Phone B = Second Member), plus Supabase SQL Editor.  
**Preconditions:**
1. Run `supabase/migrations/0006_family_rpcs.sql` in **Supabase Dashboard → SQL Editor**.
2. Reload Metro on your phone (no native rebuild required for Phase 4).

---

### P4-01: Run SQL Family Role Tests (Role / Security)
- **Setup:** Open Supabase Dashboard → **SQL Editor → New query**.
- **Steps:**
  1. Paste `supabase/tests/phase4_family_tests.sql` and click **Run**.
- **Test Data:** `supabase/tests/phase4_family_tests.sql` (wrapped in `BEGIN ... ROLLBACK`)
- **Expected Result:** Prints `PASS` for each case and `NOTICE: ALL PHASE 4 FAMILY TESTS PASSED`, with all test rows rolled back.
- **Actual Result:** 
- **Pass/Fail:** 

---

### P4-02: Create Family & Join on Second Phone (Normal)
- **Setup:** Phone A signed in as User A (no active family); Phone B signed in as User B (no active family).
- **Steps:**
  1. On Phone A, open **Family** tab → **Create family** → enter `Test Family` → tap **Create family**.
  2. Note the 8-character invite code (or tap **Share link**).
  3. On Phone B, open **Family** tab → **Join by code** → enter the 8-char code → tap **Join family**.
- **Test Data:** Family: `Test Family`, Invite code from Phone A
- **Expected Result:** Phone A shows `Primary head` and 1 member; after Phone B joins, both phones show 2 members.
- **Actual Result:** 
- **Pass/Fail:** 

---

### P4-03: Deep Link Confirmation & Signed-Out Persistence (Normal)
- **Setup:** Phone B is signed out (and not in a family).
- **Steps:**
  1. Open `https://xpenza.app/join/<CODE>` on Phone B (tap the clickable link in WhatsApp or via `adb shell am start -a android.intent.action.VIEW -d "https://xpenza.app/join/<CODE>"`).
  2. Sign in on Phone B.
  3. Observe the confirmation screen, then tap **Confirm & Join** (or **Cancel**).
- **Test Data:** `https://xpenza.app/join/<CODE>`
- **Expected Result:** App does NOT auto-join while signed out or on open; after sign-in, XpenZa opens **Join family invite** asking for confirmation before joining.
- **Actual Result:** 
- **Pass/Fail:** 

---

### P4-04: Member Restrictions & Wrong / Rate-Limited Code (Wrong-input / Role)
- **Setup:** Phone B is a `Member` in Phone A's family; Phone C (or Phone B after leaving) is not in a family.
- **Steps:**
  1. On Phone B (`Member`), open **Family** tab.
  2. Leave family, then enter a wrong code `BADCODE1` 5 times in **Join by code**.
- **Test Data:** `BADCODE1` (5 times)
- **Expected Result:** As `Member`, Phone B sees no invite code, no reset button, no visibility toggle, and no **Manage** buttons. After 5 wrong attempts, the app shows `Too many wrong invite code attempts. Please try again later.`.
- **Actual Result:** 
- **Pass/Fail:** 

---

### P4-05: Co-head, Visibility, Transfer Headship & Leave (Role / Normal)
- **Setup:** Phone A (`Primary head`) and Phone B (`Member`) in the same family.
- **Steps:**
  1. On Phone A, tap **Manage** next to User B → **Appoint as Co-head**.
  2. Toggle **Visibility** on Phone A.
  3. Tap **Leave family** on Phone A while User B is still in the family.
  4. Transfer primary headship to User B, then leave on Phone A.
- **Test Data:** N/A
- **Expected Result:** User B becomes `Co-head`; visibility updates; Phone A is blocked from leaving until transferring headship (`Transfer primary headship to another member before leaving`); after transferring, Phone A leaves cleanly and loses family access immediately.
- **Actual Result:** 
- **Pass/Fail:** 

---

### P4-06: Phase 1–3 Recheck (Regression)
- **Setup:** Signed in on Phone A.
- **Steps:**
  1. Switch to **Home**, toggle Light/Dark, and tap **Log out** → log back in.
- **Test Data:** N/A
- **Expected Result:** Theme toggle, `+` sheet, and auth session persistence work as before.
- **Actual Result:** 
- **Pass/Fail:** 
