# XpenZa V2 — Implementation & Redesign Tracker

**Baseline Commit:** `c25d378`  
**Design Direction:** Apple Wallet-Inspired Family Finance

---

## Phase Tracker
- [x] **Phase 0 — Project & Screen Inventory**: `VERIFIED COMPLETE`
- [x] **Phase 1 — Remaining Technical Fixes**: `IMPLEMENTED BUT UNVERIFIED` (Resumable SMS `readInboxSmsPageBatch` + `CONTINUATION_CURSOR_KEY` tested with 20,500 synthetic messages & 600 identical timestamps in `smsBridge.test.ts`; `0028_fix_bill_scan_doc_lookup.sql` & `phase1_v2_redesign_bill_scan_test.sql` ready for SQL Editor; FCM push credentials remain external)
- [x] **Phase 2 — Design Quality Refinement**: `VERIFIED COMPLETE` (Apple Wallet tokens + `Card`, `Button`, `Chip`, `Amount`, `BottomSheet`, `QuickCaptureSheet`)
- [x] **Phase 3 — Home & Wallet Stack Refinement**: `IMPLEMENTED BUT UNVERIFIED` (`WalletStack` with `AccessibilityInfo.isReduceMotionEnabled()`, 2-column daily summary, attention queue, grouped recent activity rows; visual device verification pending)
- [x] **Phase 4 — Complete Ask AI Experience**: `VERIFIED COMPLETE` (`FloatingAIButton` opens 50% `AskAISheet` with tab-contextual suggestions, Expand button to `/ask-ai`, and shared `aiChatStore.ts`)
- [x] **Phase 5 — Complete Add Expense Redesign**: `VERIFIED COMPLETE` (`QuickCaptureSheet` primary/secondary grouping + `app/expense/add.tsx` Expense/Income segmented hero layout, numeric auto-focus, collapsible extra options, fixed bottom Save)
- [x] **Phase 6 — Transaction Details Redesign**: `IMPLEMENTED BUT UNVERIFIED` (`app/expense/[id].tsx` receipt-inspired `wallet` hero card + metadata/refund/split/delete; visual device verification pending)
- [x] **Phase 7 — Complete Family Screen Redesign**: `IMPLEMENTED BUT UNVERIFIED` (`app/(tabs)/family.tsx` Wallet header with avatar initials + grouped Members list with hairline dividers & initials; `FamilyMoneySection` uses focused BottomSheets; visual device verification pending)
- [x] **Phase 8 — Capture Screen Redesign**: `PARTIALLY COMPLETE` (`add.tsx` directly redesigned; `bill.tsx`, `screenshot.tsx`, `sms.tsx`, `statement.tsx`, `text.tsx` inherit V2 design tokens and shared `Card`/`Button`/`Input`/`BottomSheet`)
- [x] **Phase 9 — Activity, Budget & Reports**: `IMPLEMENTED BUT UNVERIFIED` (`activity.tsx` search clear button + flat grouped rows + `categoryId` route param; `budget.tsx` wallet hero + category jar tap drill-down to Activity; `reports.tsx` period preview & export)
- [x] **Phase 10 — Authentication & Onboarding**: `IMPLEMENTED BUT UNVERIFIED` (`sign-in.tsx` password visibility toggle + inline validation + V2 tokens; `reset-password.tsx`, `onboarding.tsx`, `join/[code].tsx` inherit V2 design system)
- [x] **Phase 11 — Settings & Secondary Screens**: `IMPLEMENTED BUT UNVERIFIED` (`settings.tsx` reorganized into `AUTOMATION & DATA`, `PREFERENCES`, `ACCOUNT` native sections with `__DEV__` gating)
- [x] **Phase 12 — Motion & Microinteractions**: `VERIFIED COMPLETE` (150–300ms subtle scale/layout transitions + `AccessibilityInfo.isReduceMotionEnabled()` guard in `WalletStack`)
- [x] **Phase 13 — Responsiveness & Accessibility**: `PARTIALLY COMPLETE` (tabular numerals, `adjustsFontSizeToFit`, 48dp+ touch targets, keyboard-aware `FloatingAIButton` & `AddExpenseScreen`; multi-width device screenshot matrix pending)
- [ ] **Phase 14 — Actual Visual Verification**: `BLOCKED` (21-screen screenshot capture & visual inspection requires interactive device session)
- [x] **Phase 15 — Final Regression Testing**: `VERIFIED COMPLETE` (`tsc` 0 errors, `eslint` 0 errors, `jest` 21/21 suites / 125/125 tests passed, `expo-doctor` 20/20 checks passed)
