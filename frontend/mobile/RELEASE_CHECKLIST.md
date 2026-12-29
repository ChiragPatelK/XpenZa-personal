# Release Checklist

1. **Database Migrations**: Run `0019` through `0022` in Supabase SQL Editor and run all `supabase/tests/*_v2_*.sql` tests (each rolls back cleanly).
2. **Edge Functions**: Deploy `ask-ai`, `parse-expense-text`, `scan-bill`, and `parse-statement` with `GROQ_API_KEY` and `GEMINI_API_KEY` secrets configured server-side.
3. **Static & Unit Verification**: Confirm `npm run typecheck`, `npm run lint`, `npm test -- --runInBand --watchAll=false`, and `npx expo-doctor` all pass with 0 errors.
4. **Native Android Build**:
   - Run `npx expo prebuild --platform android` if native plugins (`plugins/withSmsReader.js`, `plugins/withShareIntent.js`) changed.
   - Build release APK via `cd android && ./gradlew assembleRelease` (configurable via `-PreactNativeArchitectures=arm64-v8a`).
   - Verify `__DEV__`-only controls (SMS test senders, demo seeding) are absent in release builds.
