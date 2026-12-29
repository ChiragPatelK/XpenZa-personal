# Phase 1 Manual Test Script — Setup & Design System

**Device:** Android phone (`10BG6R07KG0092R`) with XpenZa development build installed.  
**Preconditions:** App launches without crash; Metro/dev build connected or bundled.

---

### P1-01: App installs and opens on Home (Normal)
- **Setup:** Freshly installed XpenZa dev build on Android phone.
- **Steps:**
  1. Tap the **XpenZa** app icon on the phone.
  2. Observe the splash screen and initial **Home** screen.
- **Test Data:** N/A
- **Expected Result:** App opens on the **Home** tab showing `XpenZa`, `Phase 1 · Design system preview`, and the neo-brutalist components with `#FFF8E7` background (light mode) or `#141414` (dark mode), 2–3px crisp borders, and 4px hard offset shadows with no blur.
- **Actual Result:** 
- **Pass/Fail:** 

---

### P1-02: Light and Dark Mode Toggle (Normal)
- **Setup:** On the **Home** tab.
- **Steps:**
  1. Tap the **Dark** (or **Light**) button in the top-right header.
  2. Scroll down through all components (Amount, Buttons, Chips, Inputs, Cards, Toast, Empty state).
  3. Tap the toggle button again to switch back.
- **Test Data:** N/A
- **Expected Result:** Background switches between `#FFF8E7` (light) and `#141414` (dark); text/borders switch between `#111111` and `#FFF8E7`; accent cards/buttons keep pure black text (`#111111`).
- **Actual Result:** 
- **Pass/Fail:** 

---

### P1-03: Button Press Shadow & Toast Undo (Normal)
- **Setup:** On the **Home** tab.
- **Steps:**
  1. Press and hold the **Primary** button, then release.
  2. Tap **Show toast**.
  3. Tap **Undo** on the toast, then trigger it again and tap the **X** button.
- **Test Data:** N/A
- **Expected Result:** Pressing a button moves it into its 4px hard shadow; **Show toast** displays a green banner; **Undo** and **X** both dismiss it cleanly.
- **Actual Result:** 
- **Pass/Fail:** 

---

### P1-04: Input Validation & Hindi/Hinglish Rendering (Wrong-input / Type check)
- **Setup:** On the **Home** tab, scroll to **Inputs** and **Amount & Devanagari**.
- **Steps:**
  1. Verify the Devanagari text `₹200 पेट्रोल पर खर्च` renders cleanly.
  2. Tap inside **Expense note** and type `200 petrol pe kharcha kiya`.
  3. Tap **Preview input error**.
- **Test Data:** `200 petrol pe kharcha kiya`
- **Expected Result:** Devanagari and Space Grotesk text render without clipped characters; tapping **Preview input error** highlights the Amount input border in red (`#FF5C4D`) and shows `Amount must be greater than ₹0`.
- **Actual Result:** 
- **Pass/Fail:** 

---

### P1-05: 4 Tabs & Central `+` Capture Sheet (Normal)
- **Setup:** Any tab.
- **Steps:**
  1. Tap **Activity**, **Budget**, **Family**, and back to **Home**.
  2. Tap the large yellow **+** button in the centre of the tab bar.
  3. Tap **Cash** inside the bottom sheet.
- **Test Data:** N/A
- **Expected Result:** All 4 tabs switch cleanly and show clear empty states (no placeholder/fake numbers); tapping **+** opens the `Add entry` bottom sheet with 5 large shortcuts (`Cash`, `Text`, `Scan bill`, `Share a screenshot`, `Import statement`); tapping **Cash** closes the sheet and shows a confirmation toast.
- **Actual Result:** 
- **Pass/Fail:** 

---

### P1-06: Offline Launch Check (Offline)
- **Setup:** Turn off Wi-Fi and Mobile Data on the phone.
- **Steps:**
  1. Force-close XpenZa and reopen it (with bundled JS or release/standalone dev build).
  2. Switch between all 4 tabs and toggle Light/Dark mode.
- **Test Data:** Airplane mode / offline
- **Expected Result:** All Phase 1 UI screens, fonts, and component interactions work without network access or crashes.
- **Actual Result:** 
- **Pass/Fail:** 
