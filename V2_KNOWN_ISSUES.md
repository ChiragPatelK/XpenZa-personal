# XpenZa V2 — Known Issues & External Dependencies

1. **Push Notifications (FCM):** `device_tokens` registration RPC is implemented, but remote FCM push delivery is `BLOCKED` until Firebase `google-services.json` and server credentials are configured.
2. **Live Database Verification:** Migrations `0023`–`0028` and SQL rollback tests (`phase1_v2_redesign_bill_scan_test.sql`, `phase3_v2_demo_isolation_tests.sql`, `phase4_v2_financial_invariants_tests.sql`, `phase7_v2_ai_query_tests.sql`) must be run manually in the Supabase SQL Editor (`supabase.exe` is blocked by Windows Application Control on this host).
3. **Visual Screenshot Matrix:** 26-screen light/dark screenshot capture (`artifacts/v2/screenshots/`) requires interactive manual walkthrough on device.
