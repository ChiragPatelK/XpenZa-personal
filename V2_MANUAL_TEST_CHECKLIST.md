# XpenZa V2 — Manual Test Checklist

1. **Auth & Onboarding:** Email/password login, password visibility toggle, Google OAuth, forgot/reset password, family-only Create or Join (`private_by_default` vs `everyone_sees_all`), invite deep link confirmation.
2. **AI Privacy & Continuity:** Ask a question in `AskAISheet`, expand to `/ask-ai`, collapse back to `AskAISheet`, dismiss. Log out and sign in as another user — verify zero leaked messages or drafts.
3. **Home & WalletStack:** Verify primary teal card shows current month family spending & month-over-month comparison; expand/collapse secondary budget & upcoming bills cards; verify daily spending summary & attention queue.
4. **Add Expense & Income:** Open `+` -> `Add expense` (3 taps: amount -> category -> Save); switch to `Income`, pick a past date (yesterday / last month), save, and verify it appears under the selected historical month.
5. **Budget Drill-Down:** Switch Budget to previous month, tap a category jar, verify Activity opens with `Category`, `Month`, and `Excludes private & flagged` chips; remove individual chips or `Clear all`.
6. **Capture Methods:** Test Text (EN/HI/Hinglish), Bill Scan (camera/gallery + retry), Screenshot share, Bank SMS sync (resumable cursor), and Statement import (encrypted PDF + wrong password recovery).
7. **Offline & Account Deletion:** Save an expense with receipt offline, restart app, reconnect, verify transaction + receipt sync without duplicates; test `Delete my account` blocks with open loans and anonymizes to `"Deleted Member"` when eligible.
