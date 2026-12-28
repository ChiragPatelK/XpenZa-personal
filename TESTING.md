# Testing Guide

## Local Verification Commands
```powershell
npm run typecheck
npm run lint
npm test -- --runInBand --watchAll=false
npx expo-doctor
```

## SQL Role & Invariant Tests (Supabase SQL Editor)
All SQL tests wrap their execution in `BEGIN; ... ROLLBACK;` and raise `FAIL:` exceptions when expected rejections do not occur:
- `supabase/tests/phase4_family_tests.sql`
- `supabase/tests/phase6_history_tests.sql`
- `supabase/tests/phase8_text_vendor_tests.sql`
- `supabase/tests/phase9_bill_tests.sql`
- `supabase/tests/phase1_v2_account_deletion_tests.sql`
- `supabase/tests/phase3_v2_demo_isolation_tests.sql`
- `supabase/tests/phase4_v2_financial_invariants_tests.sql`
- `supabase/tests/phase7_v2_ai_query_tests.sql`

## Automated CI
`.github/workflows/ci.yml` runs `npm ci`, `npm run typecheck`, `npm run lint`, `npm test -- --runInBand --watchAll=false`, and `npx expo-doctor` on every push and pull request to `main`.
