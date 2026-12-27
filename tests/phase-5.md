# Phase 5 Manual Test Script — Manual Expenses

**Devices:** Phone A & Phone B (in the same family), plus Supabase SQL Editor.  
**Preconditions:**
1. Run `supabase/migrations/0007_expense_security.sql` in **Supabase Dashboard → SQL Editor**.
2. Updated APK (with `expo-image-picker`) installed on phone(s).

---

### P5-01: Run SQL Expense Security & Idempotency Tests (Role / Security)
- **Setup:** Open Supabase Dashboard → **SQL Editor → New query**.
- **Steps:**
  1. Paste `supabase/tests/phase5_expense_tests.sql` and click **Run**.
- **Test Data:** `supabase/tests/phase5_expense_tests.sql` (wrapped in `BEGIN ... ROLLBACK`)
- **Expected Result:** Prints `PASS` for `client_id` idempotency, owner-only edit/delete, private amount-only masking, and private receipt blocking from heads, ending with `NOTICE: ALL PHASE 5 EXPENSE TESTS PASSED`.
- **Actual Result:** 
- **Pass/Fail:** 

---

### P5-02: Add Expense in 3 Taps + Typing & Wrong Input (Normal / Wrong-input)
- **Setup:** Signed in and in a family on Phone A.
- **Steps:**
  1. Tap **+** → **Cash**.
  2. Tap **Save expense** with empty amount (`0` or blank).
  3. Type `245.50`, tap **Fuel**, and tap **Save expense**.
- **Test Data:** `245.50`, `Fuel`
- **Expected Result:** Blank/`0` amount shows red error `Enter a valid amount above ₹0`. Valid entry saves and appears in **Activity** as `-₹245.50`.
- **Actual Result:** 
- **Pass/Fail:** 

---

### P5-03: Quick-Add Template, Edit & Delete with Undo (Normal)
- **Setup:** On **Add expense**.
- **Steps:**
  1. Enter `50`, pick `Food`, Note `Chai`, tap **Save as quick template**.
  2. Tap the new **Chai · ₹50** chip under **One-tap quick add**.
  3. In **Activity**, tap the `₹50` entry → tap **Delete expense** → tap **Undo** on the green toast.
- **Test Data:** `50`, `Chai`, `Food`
- **Expected Result:** Template logs `₹50` in one tap; Delete removes it and shows **Undo** toast; tapping **Undo** restores it in **Activity**.
- **Actual Result:** 
- **Pass/Fail:** 

---

### P5-04: Receipt Photo & Denied Permission Fallback (Permission-denied)
- **Setup:** On **Add expense**.
- **Steps:**
  1. Tap **Camera** and deny camera permission.
  2. Enter `120`, pick `Travel`, tap **Save expense**.
  3. Add another expense with a **Gallery** receipt photo (allow permission) and open it from **Activity**.
- **Test Data:** `120`, `Travel`
- **Expected Result:** Denying camera shows a polite yellow notice and still lets you save `₹120`; gallery receipt uploads to private `documents` bucket and renders via signed URL on the details screen.
- **Actual Result:** 
- **Pass/Fail:** 

---

### P5-05: Second Phone Visibility & Private Flag (Role)
- **Setup:** Phone A (`Member`) and Phone B (`Primary head` or `Co-head`) in the same family.
- **Steps:**
  1. On Phone A, add a normal expense (`₹300`, `Groceries`, Note `Milk`) and a **Private** expense (`₹900`, `Shopping`, Note `Surprise gift`, private chip selected) with a receipt photo.
  2. Pull to refresh **Activity** on Phone B and tap both entries.
- **Test Data:** `300` public, `900` private
- **Expected Result:** Phone B sees `₹300` with category/note; Phone B sees `₹900` as **Private expense** with **amount only** (no category, note, or receipt) and cannot edit or delete either entry.
- **Actual Result:** 
- **Pass/Fail:** 

---

### P5-06: Phase 1–4 Recheck (Regression)
- **Setup:** Phone A.
- **Steps:**
  1. Open **Family** tab and **Home** tab; toggle Light/Dark mode.
- **Test Data:** N/A
- **Expected Result:** Family list, theme toggle, and navigation work without regressions.
- **Actual Result:** 
- **Pass/Fail:** 
