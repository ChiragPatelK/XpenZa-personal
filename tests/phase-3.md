# Phase 3 Manual Test Script — Sign In

**Device:** Android phone (`10BG6R07KG0092R`) with XpenZa development build.  
**Preconditions:**
1. `d:\XpenZa\.env.local` has `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY`.
2. `supabase/migrations/0005_profile_on_signup.sql` has been run in Supabase SQL Editor.
3. *(For Google Sign-In)* Google provider is enabled in Supabase Auth and `xpenza://auth/callback` is added to **Authentication → URL Configuration → Redirect URLs**.

---

### P3-01: Wrong-Input Validation (Wrong-input)
- **Setup:** App opens on **Sign in** screen.
- **Steps:**
  1. Leave Email and Password blank and tap **Log in**.
  2. Enter `bad-email` and `123` and tap **Log in**.
- **Test Data:** Email: `bad-email`, Password: `123`
- **Expected Result:** Inline red error messages appear (`Email is required` / `Enter a valid email address`, `Password must be at least 6 characters`) without calling Supabase.
- **Actual Result:** 
- **Pass/Fail:** 

---

### P3-02: Email Sign-Up, Log Out & Log In + Session Persistence (Normal)
- **Setup:** On **Sign in** screen, tap **Sign up**.
- **Steps:**
  1. Enter Name, Email, and Password (`>= 6` chars) and tap **Create account**.
  2. Confirm email if Supabase email confirmation is enabled, then log in.
  3. Force-close XpenZa from Android Recents and reopen it.
  4. Tap **Log out** in the Home header.
- **Test Data:** Name: `Aarav`, valid email, password `Password123`
- **Expected Result:** Account is created (and `profiles` row exists in Supabase Table Editor); after login, app opens **Home** showing `Aarav`; after force-close + reopen, session persists directly on **Home**; tapping **Log out** returns to **Sign in**.
- **Actual Result:** 
- **Pass/Fail:** 

---

### P3-03: Password Reset Flow (Normal)
- **Setup:** On **Sign in** screen, tap **Reset**.
- **Steps:**
  1. Enter your registered email and tap **Send reset link**.
  2. Open the email on your phone and tap the reset link (`xpenza://auth/callback`).
  3. Enter a new password + confirm and tap **Update password**.
- **Test Data:** Registered email, new password `NewPassword123`
- **Expected Result:** Toast confirms reset email sent; tapping link opens **Set new password** screen in XpenZa; updating password signs in and opens **Home**.
- **Actual Result:** 
- **Pass/Fail:** 

---

### P3-04: Google Sign-In (Normal)
- **Setup:** On **Sign in** screen.
- **Steps:**
  1. Tap **Continue with Google**.
  2. Choose your Google account in the browser sheet and approve.
- **Test Data:** Google account
- **Expected Result:** Browser closes, returns to XpenZa via `xpenza://auth/callback`, and lands on **Home** with your Google name/email.
- **Actual Result:** 
- **Pass/Fail:** 

---

### P3-05: Offline Login Attempt (Offline)
- **Setup:** Turn off Wi-Fi and Mobile Data on the phone while signed out.
- **Steps:**
  1. Enter email and password and tap **Log in**.
- **Test Data:** `user@example.com` / `Password123`
- **Expected Result:** Shows a clear red error toast without crashing; app stays responsive.
- **Actual Result:** 
- **Pass/Fail:** 

---

### P3-06: Phase 1–2 Recheck (Regression)
- **Setup:** Signed in on **Home**.
- **Steps:**
  1. Toggle **Dark** / **Light** mode and tap the `+` button in the tab bar.
- **Test Data:** N/A
- **Expected Result:** Theme toggle and `+` capture sheet work as in Phase 1.
- **Actual Result:** 
- **Pass/Fail:** 
