# XpenZa Architecture (V2 Stabilized)

## Overview
XpenZa is a family-only expense management Android application built with **React Native (Expo SDK 58, New Architecture / Bridgeless)**, **TypeScript**, and **Supabase** (PostgreSQL + RLS + RPCs + Storage + Deno Edge Functions).

## Core Product Invariants
1. **Family-only**: Every user must create or join an active family before using financial features.
2. **One active family per user**: Enforced in `family_members` (`left_at IS NULL`) and `FamilyProvider`.
3. **Roles**: `primary_head`, `co_head`, and `member`.
4. **Auth**: Email/password and Google OAuth only (no mobile/OTP auth).
5. **Private expenses**: Stored in the same family ledger; other members (including heads) see only the amount, never category, vendor, note, or receipt.

## Layer Architecture
- `app/`: Expo Router screens (`(tabs)/index.tsx`, `activity.tsx`, `budget.tsx`, `family.tsx`, `expense/*`, `settings.tsx`, `reports.tsx`, `ask-ai.tsx`).
- `src/auth/`: `AuthProvider.tsx` (session lifecycle, deleted-account guard, `formatAuthError`).
- `src/family/`: `FamilyProvider.tsx` (active family, invite/join, role enforcement).
- `src/expenses/`: `ExpensesProvider.tsx` (stale-response guarded refresh, `loadError` preservation, offline queue integration), `money.ts` (integer paise math), `history.ts` (privacy-safe search/filter/totals).
- `src/offline/`: `offlineQueue.ts` (transactional SQLite `xpenza_offline_v2.db`, per-user/family isolation, exponential backoff, SecureStore legacy migration).
- `src/budgets/`: `BudgetsProvider.tsx` (month-keyed cache, independent Home current-month slice), `calculations.ts`.
- `src/utils/`: `istDate.ts` (centralized `Asia/Kolkata` calendar & boundary utilities).
- `src/capture/`: `smsBridge.ts` (paginated Android inbox reader), `smsParser.ts` (strict parse order + PII masking), `smsClient.ts` (concurrency-guarded sync), `textParser.ts`, `billMath.ts`, `screenshotParser.ts`, `statementParser.ts`.
- `supabase/migrations/`: Forward-only SQL schema & `SECURITY DEFINER` RPCs (`0001`–`0022`).
- `supabase/functions/`: `parse-expense-text`, `scan-bill`, `parse-statement`, `ask-ai`.
