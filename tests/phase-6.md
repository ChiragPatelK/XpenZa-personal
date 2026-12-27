# Phase 6 Manual Test Script — Home & History

**Devices:** Phone A & Phone B (in the same family), plus Supabase SQL Editor.  
**Preconditions:**
1. Run `supabase/migrations/0008_merge_split_categories.sql` in **Supabase Dashboard → SQL Editor**.
2. Reload Metro on your phone (no native APK rebuild required for Phase 6).

---

### P6-01: Run SQL Merge/Split & Privacy Tests (Security / Role)
- **Setup:** Open Supabase Dashboard → **SQL Editor → New query**.
- **Steps:**
  1. Paste `supabase/tests/phase6_history_tests.sql` and click **Run**.
- **Test Data:** `supabase/tests/phase6_history_tests.sql` (wrapped in `BEGIN ... ROLLBACK`)
- **Expected Result:** Prints `PASS` for non-owner block, private category/note hiding, atomic merge, and reversible split, ending with `NOTICE: ALL PHASE 6 HISTORY TESTS PASSED`.
- **Actual Result:** 
- **Pass/Fail:** 

---

### P6-02: Home Day Timeline & Totals Match Entries (Normal)
- **Setup:** Signed in on Phone A with at least 2 expenses today.
- **Steps:**
  1. Open **Home** tab.
  2. Sum today's visible entries manually and compare with **SPENT TODAY (IST)** and **This month net**.
- **Test Data:** Today's expenses
- **Expected Result:** Entries are grouped under **Today** / **Yesterday**; **SPENT TODAY (IST)** and **This month net** match your manual sum to the exact paise (including private amounts, excluding flagged/transfers).
- **Actual Result:** 
- **Pass/Fail:** 

---

### P6-03: Search, Filters & Private Masking (Privacy / Role)
- **Setup:** Phone A (`Member`) has a private expense (`₹750`, category `Shopping`, note `Secret gift`). Phone B (`Primary head`) opens **Activity**.
- **Steps:**
  1. On Phone B, type `Secret` in the **Activity** search box, then clear and tap the **Shopping** category chip.
  2. Clear filters and search `750` (or tap **Private** chip).
- **Test Data:** `Secret`, `Shopping`, `750`
- **Expected Result:** Searching `Secret` or filtering by `Shopping` does NOT show Phone A's private entry. Searching `750` or filtering `Private` shows it as **Private expense** with **amount only** (`₹750`).
- **Actual Result:** 
- **Pass/Fail:** 

---

### P6-04: Merge & Reversible Split + Custom Category (Normal)
- **Setup:** Phone A on **Activity** with 2 of your own expenses.
- **Steps:**
  1. Tap **+ Category** chip → create `Pets` → verify it appears in categories.
  2. Tap **Merge** → select 2 of your own expenses → tap **Merge selected**.
  3. Open the kept expense from **Activity** → tap **Split manual capture** under **Merged captures**.
- **Test Data:** Custom category `Pets`, 2 own expenses
- **Expected Result:** `Pets` category is created; merge combines both into one entry; splitting restores the original second expense cleanly in **Activity**.
- **Actual Result:** 
- **Pass/Fail:** 

---

### P6-05: Profile & Settings Menu (Normal)
- **Setup:** Phone A on **Home**.
- **Steps:**
  1. Confirm **Log out** is no longer on the Home header.
  2. Tap the **Settings** gear icon in the top-right → toggle Dark/Light mode → tap **Log out** (then log back in).
- **Test Data:** N/A
- **Expected Result:** Home stays clean; Settings screen shows profile/family info, Light/Dark toggle, and Log out.
- **Actual Result:** 
- **Pass/Fail:** 
