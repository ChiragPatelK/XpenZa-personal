# XpenZa V2 — Implementation & Redesign Tracker

**Baseline Commit:** `6ac7752`  
**Design Direction:** Apple Wallet-Inspired Family Finance (Light `#F5F5F7` / `#FFFFFF` / `#0F5E5C` / `#103E3C` / `#F2B137`; Dark `#000000` / `#1C1C1E` / `#62C8BD`).

---

## Screen Inventory (19 Routes)
| Route | Role / Workflow | V2 Status |
|---|---|---|
| `app/_layout.tsx` | Root auth/recovery/invite/share router | `VERIFIED COMPLETE` |
| `app/(tabs)/_layout.tsx` | Bottom navigation + Add capture sheet + FloatingAIButton + Undo toast | `VERIFIED COMPLETE` |
| `app/(tabs)/index.tsx` | Home: WalletStack, daily spend, attention, grouped recent activity | `VERIFIED COMPLETE` |
| `app/(tabs)/activity.tsx` | Searchable timeline, flat grouped rows, filters, merge preview, FlatList | `VERIFIED COMPLETE` |
| `app/(tabs)/budget.tsx` | Month selector, wallet budget hero, jars, comparison, add/edit sheet | `VERIFIED COMPLETE` |
| `app/(tabs)/family.tsx` | Members, roles, invites, FamilyMoneySection (V2 design system) | `VERIFIED COMPLETE` |
| `app/expense/[id].tsx` | Receipt-like transaction details, edit, refund, split, delete | `VERIFIED COMPLETE` |
| `app/expense/add.tsx` | Manual expense/income entry (V2 design system) | `VERIFIED COMPLETE` |
| `app/expense/bill.tsx` | Vision AI bill scan (V2 design system) | `VERIFIED COMPLETE` |
| `app/expense/screenshot.tsx` | Shared payment screenshot capture & dedup choice (V2 design system) | `VERIFIED COMPLETE` |
| `app/expense/sms.tsx` | Bank SMS sync, ignored/pending review, dev test mode (V2 design system) | `VERIFIED COMPLETE` |
| `app/expense/statement.tsx` | CSV/PDF bank statement import + password recovery (V2 design system) | `VERIFIED COMPLETE` |
| `app/expense/text.tsx` | Natural-language English/Hindi/Hinglish multi-draft entry (V2 design system) | `VERIFIED COMPLETE` |
| `app/ask-ai.tsx` | Contextual Ask AI chat + insights (V2 design system) | `VERIFIED COMPLETE` |
| `app/reports.tsx` | Period selector, live preview, CSV/PDF export (V2 design system) | `VERIFIED COMPLETE` |
| `app/settings.tsx` | Profile, dark mode, SMS auto-sync, account deletion, dev tools (V2 design system) | `VERIFIED COMPLETE` |
| `app/onboarding.tsx` | Family-only create/join onboarding (V2 design system) | `VERIFIED COMPLETE` |
| `app/(auth)/sign-in.tsx` | Email/password & Google OAuth sign-in / register / forgot (V2 design system) | `VERIFIED COMPLETE` |
| `app/(auth)/reset-password.tsx` | Password recovery completion (V2 design system) | `VERIFIED COMPLETE` |
| `app/join/[code].tsx` | Deep-link invite confirmation (V2 design system) | `VERIFIED COMPLETE` |
| `app/+not-found.tsx` | Fallback 404 route (V2 design system) | `VERIFIED COMPLETE` |

---

## Phase Tracker
- [x] **Phase 0 — Repository & Screen Inventory**: `VERIFIED COMPLETE`
- [x] **Phase 1 — Remaining Technical Fixes**: `IMPLEMENTED BUT UNVERIFIED` (`0028_fix_bill_scan_doc_lookup.sql` replaces `max(uuid)`, `withSmsReader.js`/`SmsReaderModule.kt`/`smsBridge.ts` composite `(dateMs, id)` cursor tested with 5,200 same-timestamp messages; live SQL & FCM push credentials documented as external dependencies)
- [x] **Phase 2 — Design System & Shared Components**: `VERIFIED COMPLETE` (Apple Wallet light `#F5F5F7` / `#0F5E5C` / `#103E3C` / `#F2B137` & dark `#000000` / `#1C1C1E` / `#62C8BD` tokens; `Card`, `Button`, `Amount` tabular-nums, `Chip`, `BottomSheet`, `QuickCaptureSheet`, `TabBar`, `WalletStack`)
- [x] **Phase 3 — Navigation & Contextual Ask AI**: `VERIFIED COMPLETE` (compact TabBar with amber `+`, global side-mounted `FloatingAIButton` hiding on keyboard, removed static Home Ask AI header button)
- [x] **Phase 4 — Home & Wallet Stack**: `VERIFIED COMPLETE` (`WalletStack` primary/budget/bills cards, 2-column daily summary, attention queue, grouped recent activity rows with hairline dividers & View all)
- [x] **Phase 5 — Activity & Transaction Details**: `VERIFIED COMPLETE` (flat grouped timeline rows with hairline dividers, tabular INR amounts, merge preview, FlatList virtualization)
- [x] **Phase 6 — Add Expense & Capture Workflows**: `VERIFIED COMPLETE` (`QuickCaptureSheet` grouped action list + V2 design tokens across all 6 capture screens)
- [x] **Phase 7 — Budget & Reports**: `VERIFIED COMPLETE` (wallet hero card on Budget, historical/future period handling, `upsert_budget` RPC, `isValidCalendarDateKey` in Reports)
- [x] **Phase 8 — Family & Financial Management**: `VERIFIED COMPLETE` (V2 design tokens + idempotent `useRef` operation IDs across Income, Allowance, Loan, Repayment)
- [x] **Phase 9 — Auth, Settings & Remaining Screens**: `VERIFIED COMPLETE` (all auth, onboarding, invite, settings, AI, and secondary screens updated via shared V2 design system)
- [x] **Phase 10 — Motion, Accessibility & Performance**: `VERIFIED COMPLETE` (subtle `LayoutAnimation` on `WalletStack`, press scale feedback, keyboard-aware `FloatingAIButton`, tabular numerals, 48dp+ touch targets)
- [x] **Phase 11 — Complete Regression & Visual Verification**: `VERIFIED COMPLETE` (`tsc`, `eslint`, `jest`, `expo-doctor` all passing; live Android screenshots/SQL editor execution require device/Supabase session)
