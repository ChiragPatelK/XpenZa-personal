# Phase 8 Manual Test Script — Text Entry & Vendor Rules

**Devices:** Phone A (`Primary head`) & Phone B (`Member`), plus Supabase SQL Editor & Edge Functions.  
**Preconditions:**
1. Run `supabase/migrations/0011_text_capture_and_vendor_rules.sql` in **Supabase Dashboard → SQL Editor**.
2. Deploy `supabase/functions/parse-expense-text/index.ts` in **Supabase Dashboard → Edge Functions** (`parse-expense-text`), and set secret `GEMINI_API_KEY` (and optionally `GEMINI_MODEL=gemini-3.8-flash`).
3. Reload Metro on your phone (no native APK rebuild needed).

---

### P8-01: Run SQL Validation & Vendor Rule Role Tests (Security / Role)
- **Setup:** Open Supabase Dashboard → **SQL Editor → New query**.
- **Steps:**
  1. Paste `supabase/tests/phase8_text_vendor_tests.sql` and click **Run**.
- **Test Data:** `supabase/tests/phase8_text_vendor_tests.sql` (wrapped in `BEGIN ... ROLLBACK`)
- **Expected Result:** Prints `PASS` for rejecting foreign category, rejecting invalid vendor, `client_id` deduplication, member creating new rule, member blocked from editing existing rule, and head updating existing rule, ending with `NOTICE: ALL PHASE 8 TEXT & VENDOR TESTS PASSED`.
- **Actual Result:** 
- **Pass/Fail:** 

---

### P8-02: Hinglish & "kal" Yesterday Parsing (Normal)
- **Setup:** Tap **+** → **Text**.
- **Steps:**
  1. Enter `200 petrol pe kharcha kiya` and tap **Parse drafts**.
  2. Save, then open **Text** again and enter `kal 120 chai aur 450 metro` → **Parse drafts**.
- **Test Data:** `200 petrol pe kharcha kiya`, `kal 120 chai aur 450 metro`
- **Expected Result:** First gives `₹200`, `Fuel`, today. Second gives 2 drafts (`₹120`, `Food`, yesterday; `₹450`, `Travel`, yesterday).
- **Actual Result:** 
- **Pass/Fail:** 

---

### P8-03: Missing Amount & Unclear Entry Flagging (Wrong-input)
- **Setup:** On **Text entry**.
- **Steps:**
  1. Enter `Paid for lunch` (no amount) and tap **Parse drafts**.
  2. Tap **Save 1 entry** without entering an amount, then enter `180` and save.
- **Test Data:** `Paid for lunch`
- **Expected Result:** Amount is NOT guessed; draft shows `Amount required above ₹0` and refuses to save until you enter `180`.
- **Actual Result:** 
- **Pass/Fail:** 

---

### P8-04: Saved Vendor Rule Remembered & Head-Only Edit (Role)
- **Setup:** Phone A (`Primary head`) and Phone B (`Member`).
- **Steps:**
  1. On Phone B, parse `Raju tapri 40`, pick `Food`, select **Always use this rule** (`raju`), and save.
  2. On Phone B, parse `Raju 60` → verify it auto-picks `Food` (`Source: family_rule`).
  3. On Phone B, try to change `raju` rule to `Fuel` via **Always use this rule**; then do the same on Phone A (`Primary head`).
- **Test Data:** `Raju tapri 40`, `Raju 60`
- **Expected Result:** New rule is saved and remembered; Member is blocked from changing the existing `raju` rule (`Only family heads can change an existing vendor rule`); Primary head can update it.
- **Actual Result:** 
- **Pass/Fail:** 

---

### P8-05: Offline / AI Error Fallback (Offline)
- **Setup:** Turn off Wi-Fi / Mobile data on Phone A.
- **Steps:**
  1. On **Text entry**, enter `300 Swiggy dinner` and tap **Parse drafts**.
- **Test Data:** `300 Swiggy dinner`
- **Expected Result:** Your typed text is preserved; a yellow warning appears and local parser creates the `₹300`, `Food` draft so you can still review or edit manually.
- **Actual Result:** 
- **Pass/Fail:** 
