# Phase 10 Manual Test Script — Screenshot Sharing

**Device:** Android phone (`10BG6R07KG0092R`).  
**Preconditions:**
1. Run `supabase/migrations/0013_screenshot_dedup_rpc.sql` in **Supabase Dashboard → SQL Editor**.
2. Deploy `supabase/functions/parse-screenshot/index.ts` as `parse-screenshot` in **Supabase Dashboard → Edge Functions**.
3. Install the **rebuilt Phase 10 APK** on your phone.

---

### P10-01: Run SQL Screenshot Dedup & Concurrency Tests (Security / Dedup)
- **Setup:** Open Supabase Dashboard → **SQL Editor → New query**.
- **Steps:**
  1. Paste `supabase/tests/phase10_screenshot_tests.sql` and click **Run**.
- **Test Data:** `supabase/tests/phase10_screenshot_tests.sql` (wrapped in `BEGIN ... ROLLBACK`)
- **Expected Result:** Prints `PASS` for same image hash, same reference number, different reference numbers never merged, and uncertain match prompting `needs_choice` → `merge`, ending with `NOTICE: ALL PHASE 10 SCREENSHOT TESTS PASSED`.
- **Actual Result:** 
- **Pass/Fail:** 

---

### P10-02: Share from a Payment App & Share Twice (Normal / Dedup)
- **Setup:** Open Google Pay / PhonePe / Paytm (or a payment screenshot in Photos) on your phone.
- **Steps:**
  1. Tap **Share → XpenZa**.
  2. Review extracted amount, payee, IST date/time, and reference/UTR, then tap **Save screenshot expense**.
  3. Share the **exact same** screenshot to XpenZa a second time and tap **Save screenshot expense**.
- **Test Data:** Completed UPI payment screenshot
- **Expected Result:** First share saves 1 expense; second share shows **`Same screenshot already recorded — skipped to prevent double counting`** and does NOT double-count.
- **Actual Result:** 
- **Pass/Fail:** 

---

### P10-03: Reject Failed / Pending / Request / Received / Non-Payment Images (Wrong-input)
- **Setup:** Share a **Failed payment**, **Money received**, **Payment request**, or a **Non-payment photo** to XpenZa.
- **Steps:**
  1. Share each image to XpenZa.
- **Test Data:** Non-expense / failed / received screenshots
- **Expected Result:** Red **Not recorded as expense** card explains why and does not create any expense.
- **Actual Result:** 
- **Pass/Fail:** 

---

### P10-04: Uncertain Match (Merge or Keep Both + Undo) (Normal)
- **Setup:** Add a manual expense of `₹250` now, then share a payment screenshot of `₹250` *without* a reference number within 10 minutes.
- **Steps:**
  1. Tap **Save screenshot expense**.
  2. When prompted **Possible duplicate within 10 minutes**, tap **Merge with existing**.
  3. Tap **Undo** on the green toast (optional).
- **Test Data:** `₹250` within 10 minutes
- **Expected Result:** Prompts **Merge with existing** vs **Keep both**; merging combines them and offers **Undo** to split back.
- **Actual Result:** 
- **Pass/Fail:** 
