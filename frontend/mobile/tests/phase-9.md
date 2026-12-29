# Phase 9 Manual Test Script — Bill Scan

**Device:** Android phone (`10BG6R07KG0092R`).  
**Preconditions:**
1. Run `supabase/migrations/0012_bill_scan_rpc.sql` in **Supabase Dashboard → SQL Editor**.
2. Deploy `supabase/functions/scan-bill/index.ts` as Edge Function `scan-bill` in **Supabase Dashboard → Edge Functions** (with `GEMINI_API_KEY`, `GROQ_API_KEY`, and `IMAGE_MODEL_ORDER` set to `gemini:gemini-3.5-flash-lite,gemini:gemini-3.6-flash,groq:qwen/qwen3.8-27b`).
3. Reload Metro on your phone (no APK rebuild needed).

---

### P9-01: Run SQL Atomic Bill Scan Tests (Security / Atomicity)
- **Setup:** Open Supabase Dashboard → **SQL Editor → New query**.
- **Steps:**
  1. Paste `supabase/tests/phase9_bill_tests.sql` and click **Run**.
- **Test Data:** `supabase/tests/phase9_bill_tests.sql` (wrapped in `BEGIN ... ROLLBACK`)
- **Expected Result:** Prints `PASS` for 2-category mixed bill, forced `flagged` on mismatch, and atomic rejection on inconsistent sums, ending with `NOTICE: ALL PHASE 9 BILL TESTS PASSED`.
- **Actual Result:** 
- **Pass/Fail:** 

---

### P9-02: Mixed-Category Bill Split (Normal)
- **Setup:** Tap **+** → **Scan bill**.
- **Steps:**
  1. Scan or pick a bill containing both food/cafe items and grocery/household items.
  2. Review items, edit any item/category if needed, confirm **Totals match**, and tap **Save**.
- **Test Data:** Mixed receipt photo
- **Expected Result:** Creates one expense per category in **Activity** sharing the exact same date & time; receipt photo is saved in private `documents` storage.
- **Actual Result:** 
- **Pass/Fail:** 

---

### P9-03: Blurry / Non-Bill Image & Permission Denied (Wrong-input / Permission-denied)
- **Setup:** On **Scan bill**.
- **Steps:**
  1. Pick a blurry photo or non-receipt image (e.g., desk/wall).
  2. Also test denying Camera permission.
- **Test Data:** Blurry photo
- **Expected Result:** Shows polite **Could not read this bill** card with **Enter manually instead**; denying camera shows a polite yellow notice and lets you use Gallery or manual entry.
- **Actual Result:** 
- **Pass/Fail:** 

---

### P9-04: GST Included, Mismatch Flag & Duplicate Warning (Normal / Edge)
- **Setup:** On **Scan bill** after scanning a receipt.
- **Steps:**
  1. Toggle **GST included in item prices** and verify tax is not double-added.
  2. Change **Bill total** by `+₹50` to create a mismatch, then tap **Save as flagged**.
  3. Re-scan the same bill.
- **Test Data:** Mismatch `+₹50`
- **Expected Result:** Mismatch shows red **Mismatch by ₹50.00**; **Save as flagged** saves it to Home's **Needs check** inbox (excluded from totals); re-scanning shows a yellow duplicate payment warning.
- **Actual Result:** 
- **Pass/Fail:** 
