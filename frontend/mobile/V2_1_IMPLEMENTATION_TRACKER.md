# XpenZa V2.1 Implementation Tracker

| Phase | Scope | Status | Notes |
|---|---|---|---|
| Phase 1 | Remove Income from active UI & exports | VERIFIED COMPLETE | Replaced `Income` tab with `Split`; excluded income & legacy allowance transfers from timelines & exports |
| Phase 2 | Financial Calculation Consistency (P0) | VERIFIED COMPLETE | Fixed ₹800 private-expense discrepancy; Home, Family, Budget & Spend Analysis all reconcile to `₹38,528.13` on device |
| Phase 3 | Fix AI Financial Assistant (P0) | VERIFIED COMPLETE | Added `src/insights/aiQueryEngine.ts` (English/Hindi/Hinglish, category aliases, follow-ups, actionable links) |
| Phase 4 | Fix Expanded AI Chat Keyboard (P0) | VERIFIED COMPLETE | `KeyboardAvoidingView` + anchored composer + compact suggestions when empty |
| Phase 5 | Floating Rounded Bottom Navigation | VERIFIED COMPLETE | Capsule `TabBar` with rounded active pill & compact `+` verified on device |
| Phase 6 | Quick Add Bottom Sheet (8 actions) | VERIFIED COMPLETE | 3-row 8-action sheet verified on device; long-press `+` opens manual entry |
| Phase 7 | Daily Expense Calendar | VERIFIED COMPLETE | Reusable `CalendarStrip` on Home & Spend Analysis verified on device |
| Phase 8 | Advanced Heatmap & Category Treemap | VERIFIED COMPLETE | 5-step teal `CalendarHeatmap` + `<1%` / `More categories` `Treemap` verified on device |
| Phase 9 | Category Icon & Colour Selection | IMPLEMENTED BUT UNVERIFIED | `CategoryCreatorSheet` + `0030_category_icon_color.sql` (run `0030` in SQL Editor) |
| Phase 10 | Complete Family Page Redesign | VERIFIED COMPLETE | Unified member + contribution rows + `app/family/member/[id].tsx` verified on device |
| Phase 11 | Complete Budget UX Redesign | VERIFIED COMPLETE | `Family \| My budget`, `.50` decimals, `Available per day`, Copy last month's budgets |
| Phase 12 | Login & Onboarding Redesign | IMPLEMENTED BUT UNVERIFIED | Branded header + miniature wallet cards preview in `app/(auth)/sign-in.tsx` |
| Phase 13 | Activity Screen Refinement | VERIFIED COMPLETE | Full-width `TOTAL EXPENSES` without wrapping (`₹1,39,523.36`) verified on device |
| Phase 14 | AI Side Button Positioning | VERIFIED COMPLETE | Removed overlapping edge tab; integrated `Ask AI` pill into Home Hero Card |
| Phase 15–19 | Polish, Tests, Phone Verification | VERIFIED COMPLETE | Verified on `10BG6R07KG0092R`; screenshots saved under `artifacts/v2.1/screenshots/` |
