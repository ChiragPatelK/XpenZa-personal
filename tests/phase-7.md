# Phase 7 Manual Test Script — Budgets & Dashboards

**Devices:** Phone A (`Primary head` or `Co-head`) and Phone B (`Member`), plus Supabase SQL Editor.  
**Preconditions:**
1. Run `supabase/migrations/0009_budget_alerts.sql` and `supabase/migrations/0010_member_budgets.sql` in **Supabase Dashboard → SQL Editor**.
2. Reload Metro on your phone (no native APK rebuild required for Phase 7).

---

### P7-01: Run SQL Budget Role & Alert Tests (Security / Role)
- **Setup:** Open Supabase Dashboard → **SQL Editor → New query**.
- **Steps:**
  1. Paste `supabase/tests/phase7_budget_tests.sql` and click **Run**.
- **Test Data:** `supabase/tests/phase7_budget_tests.sql` (wrapped in `BEGIN ... ROLLBACK`)
- **Expected Result:** Prints `PASS` for member budget block, private exclusion from alerts, transfer/flagged exclusion, and DB-calculated 80%/100% alerts firing once each, ending with `NOTICE: ALL PHASE 7 BUDGET TESTS PASSED`.
- **Actual Result:** 
- **Pass/Fail:** 

---

### P7-02: Set Budget, Jar Updates & Calculator Match (Normal)
- **Setup:** Phone A (`Primary head` or `Co-head`) on **Budget** tab.
- **Steps:**
  1. Tap **Set budget** → select **Fuel** → enter `1000` → tap **Save budget**.
  2. Add a non-private **Fuel** expense of `₹800` via `+` → **Cash**.
  3. Return to **Budget** tab and **Home** tab.
- **Test Data:** Fuel budget `1000`, Fuel expense `800`
- **Expected Result:**
  - Fuel jar shows `Spent: ₹800`, `Allocated: ₹1,000`, `Left: ₹200`, and status **`Close to limit (80%)`**.
  - Pink in-app alert banner appears once: `Fuel budget reached 80% for ...`.
  - **Safe to spend** = `₹200`; **YOU CAN SPEND TODAY** on **Home** & **Budget** = `₹200 / days_left_in_month` (matching your calculator).
- **Actual Result:** 
- **Pass/Fail:** 

---

### P7-03: 100% Overspend & Private Exclusion (Normal / Privacy)
- **Setup:** Phone A (`Primary head`) and Phone B (`Member`).
- **Steps:**
  1. On Phone B (`Member`), open **Budget** tab and confirm family-wide budgets (`Whole family`) are hidden and there is no **Set budget** or **Edit** button.
  2. On Phone A (`Primary head`), tap **Set budget** → select Phone B under **Applies to** → **Food** → `500` → confirm Phone B sees only their `Food` budget.
  2. On Phone B, add a **Private** `Fuel` expense of `₹500`.
  3. On Phone A, check **Budget** tab (Family view), then add a non-private `Fuel` expense of `₹300`.
- **Test Data:** Private `500` (Phone B), Public `300` (Phone A)
- **Expected Result:** Phone B's private `₹500` appears under **`Private entries (not in category jars): ₹500`** and in the family total, NOT in the Fuel jar or alerts. After Phone A's public `₹300`, Fuel jar shows **`Over by ₹100`**, `Safe to spend: ₹0`, `Overspend: ₹100`, and a `100%` alert fires once.
- **Actual Result:** 
- **Pass/Fail:** 

---

### P7-04: Treemap Spend Map & Personal/Family Comparison (Normal)
- **Setup:** Phone A on **Activity** tab.
- **Steps:**
  1. Tap the **Spend map** chip (`All | Expenses | Income | Spend map`).
  2. Tap the **Fuel** block in the treemap.
  3. Open **Budget** tab and toggle **Family** vs **Personal**, and check the previous-month comparison card.
- **Test Data:** N/A
- **Expected Result:** Treemap renders proportional blocks per category (plus a separate **Private** block if private entries exist); tapping **Fuel** opens Activity filtered to Fuel entries; Personal vs Family totals and month comparison update accurately.
- **Actual Result:** 
- **Pass/Fail:** 

---

### P7-05: Phase 1–6 Recheck (Regression)
- **Setup:** Phone A.
- **Steps:**
  1. Search in **Activity**, test Merge/Split, and open **Settings** from **Home**.
- **Test Data:** N/A
- **Expected Result:** All earlier features continue working cleanly.
- **Actual Result:** 
- **Pass/Fail:** 
