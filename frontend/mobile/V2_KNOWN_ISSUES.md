# XpenZa V2 Known Issues & Operational Notes

1. **Pending Supabase Migration (`0029`):** `supabase/migrations/0029_family_expense_splitting.sql` must be applied in the Supabase SQL Editor before `save_shared_expense` and `transaction_shares` queries succeed against the remote database.
2. **Push Notifications (FCM):** External Firebase credentials (`google-services.json` / FCM server key) are not committed to the repo; client-side token registration and notification preferences are implemented, while live FCM push delivery requires project Firebase configuration.
3. **Deferred Features:** Income creation, Family Allowances, and Loans/Repayments are deferred to `docs/FUTURE_FEATURES.md`; historical data remains preserved in Supabase and historical income remains viewable read-only in Activity.
