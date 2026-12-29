# XpenZa V2 Release Readiness

- **Artifact:** `artifacts/v2-final/XpenZa-V2-Final-Test.apk` (`assembleRelease` arm64-v8a, built cleanly)
- **Automated Verification (Observed):**
  - `npm run typecheck`: PASS (`TYPECHECK_EXIT=0`)
  - `npm run lint`: PASS (`LINT_EXIT=0`, 0 errors, 0 warnings)
  - `npm test -- --runInBand --watchAll=false`: PASS (`22/22` suites, `129/129` tests)
  - `npx expo-doctor`: PASS (`20/20` checks)
- **Database Migration Required:** Run `supabase/migrations/0029_family_expense_splitting.sql` in the Supabase SQL Editor (and optionally `supabase/tests/phase2_v2_final_splitting_tests.sql` to verify with rollback).
