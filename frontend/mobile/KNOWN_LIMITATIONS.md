# XpenZa — Known Limitations

1. **Automated 40-Screen Visual Screenshot Suite:** Not generated in headless CLI; visual verification was performed interactively on physical device `10BG6R07KG0092R` via Metro dev-client.
2. **Push Notifications (FCM):** Client token registration and notification preferences are implemented, but live remote push delivery requires adding a Firebase project `google-services.json` and FCM server key in Supabase Edge Functions.
3. **ARM64 Release APK Scope:** Built with `-PreactNativeArchitectures=arm64-v8a` and `-DCMAKE_OBJECT_PATH_MAX=220` to stay within Windows' 260-character `MAX_PATH` limit for CMake/Ninja; CI Linux runners can build universal/multi-ABI APKs without path-length constraints.
4. **Deferred Features:** Income management, owner monthly income, family allowances, and in-family loans/repayments are deferred out of active UI (preserved in database migrations `0001`–`0033` and documented in `docs/FUTURE_FEATURES.md`).
