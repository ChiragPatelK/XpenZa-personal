# XpenZa Build Progress (Viva Notes)

## Phase 1: Setup and Design System
- **What we built:** A fresh React Native + Expo (TypeScript) Android development build using `expo-router`.
- **Design system:** All colours, borders, shadows, typography (`Space Grotesk` + `Noto Sans Devanagari`), and 56dp minimum touch targets live in one file (`src/theme/theme.ts`) with a `ThemeProvider` supporting Light (`#FFF8E7`) and Dark (`#141414`) modes.
- **Reusable components:** Built `Button` (presses into its 4px hard shadow), `Card`, `Input`, `Chip`, `Amount` (Indian Rupee `en-IN` formatting), `EmptyState`, `Toast` (with Undo), `BottomSheet`, `TabBar` (4 tabs + central `+` button), and `QuickCaptureSheet` (5 capture shortcuts).
- **Why this matters for the viva:** Keeping all design tokens in one theme file and building reusable components once ensures every screen in Phases 2–15 stays visually consistent, accessible (56dp+ touch targets), and easy to maintain.

## Phase 2: Database and Security
- **What we built:** Four PostgreSQL migration files (`0001_schema.sql`, `0002_rls_and_masked_views.sql`, `0003_seed_defaults.sql`, `0004_grants.sql`), a transaction-wrapped SQL role test script (`supabase/tests/rls_role_tests.sql`), and TypeScript types (`src/types/database.ts`).
- **3NF & Constraints:** All 20 tables use proper foreign keys and `numeric(12,2)` for INR amounts; totals are never stored. Partial unique indexes guarantee at most one active family per user (`WHERE left_at IS NULL`) and at most one active `co_head` per family.
- **Row Level Security & Private Masking:** RLS is enabled on every table. Because PostgreSQL RLS filters rows rather than columns, direct `SELECT` on `transactions` hides others' `is_private = true` rows, and `visible_transactions()` (`SECURITY DEFINER`) returns only the `amount` while setting `vendor_id`, `category_id`, `payment_method`, and `note` to `NULL` for private entries.
- **Why this matters for the viva:** Even if someone calls the Supabase REST API directly, database-level RLS and `visible_transactions()` enforce the exact role matrix (Primary Head, Co-head, Member, Outsider).

## Phase 3: Sign in
- **What we built:** Supabase Auth integration (`src/lib/supabase.ts`, `src/auth/AuthProvider.tsx`), `expo-secure-store` encrypted session persistence, email sign-up/login/password-reset screens (`app/(auth)/sign-in.tsx`, `app/(auth)/reset-password.tsx`), Google OAuth via `expo-web-browser` and deep linking (`xpenza://auth/callback`), structured offline error handling (`src/auth/errors.ts`), and a database trigger (`0005_profile_on_signup.sql`) that automatically creates a `profiles` row on sign-up.
- **Why this matters for the viva:** Sessions are stored encrypted on Android (`SecureStore`) rather than plaintext `AsyncStorage`, and only the public anon key is in `.env.local` (never the service-role key).

## Phase 4: Family
- **What we built:** `0006_family_rpcs.sql` (`SECURITY DEFINER` RPCs with `auth.uid()` role checks, safe `search_path = public, pg_temp`, `REVOKE ALL FROM PUBLIC, anon`, and wrong-invite rate limiting via `invite_attempts`), `FamilyProvider.tsx`, `app/(tabs)/family.tsx`, and deep-link confirmation (`app/join/[code].tsx` with `https://xpenza.app/join/<CODE>`).
- **Privacy & Leaving:** Leaving or being removed sets `left_at = now()`, immediately revoking all RLS access to family data while preserving past expense amounts in family history and scrubbing private details.
- **Why this matters for the viva:** Invites are never exposed to non-heads via table `SELECT`, repeated brute-force guesses are locked for 15 minutes after 5 wrong attempts, and deep links always ask for user confirmation before joining.

## Phase 5: Manual Expenses
- **What we built:** Manual expense entry (`app/expense/add.tsx`), details/edit/soft-delete with Undo (`app/expense/[id].tsx`), live `Activity` feed (`app/(tabs)/activity.tsx`), `ExpensesProvider.tsx`, integer-paise money helpers (`src/expenses/money.ts`), and `0007_expense_security.sql`.
- **Security & Reliability:** `save_manual_expense` uses `client_id` idempotency so double-taps/retries never duplicate entries; `prevent_transaction_owner_change` + RLS enforce owner-only edits/deletes; `documents` storage policies block others (heads included) from opening private receipts; and failed photo uploads or denied permissions never lose the saved expense.
- **Why this matters for the viva:** Financial amounts are parsed as integer paise (`19.99` → `1999`) to avoid IEEE-754 rounding bugs before storing in PostgreSQL `numeric(12,2)`.

## Phase 6: Home and History
- **What we built:** Real **Home** screen (`app/(tabs)/index.tsx`) with IST day timeline, today/month net spend summary, and flagged-entry inbox (Approve/Edit/Reject with Undo); upgraded **Activity** (`app/(tabs)/activity.tsx`) with search, type/category/private filters, atomic reversible merge/split (`0008_merge_split_categories.sql`), and custom categories; and a dedicated **Profile & settings** screen (`app/settings.tsx`) housing appearance & Log out.
- **Privacy & Accuracy:** Search and category filters never match another user's private entry details; totals subtract linked refunds, exclude transfers, and include private amounts.
- **Why this matters for the viva:** Merging stores `original_transaction_id` on `captures` and `bill_items` and `merged_into_id` on `transactions`, making every merge 100% reversible without losing receipts or bill items.

## Phase 7: Budgets and Dashboards
- **What we built:** Monthly family-wide (heads only) and member-specific category **Jars** (`app/(tabs)/budget.tsx`, `0010_member_budgets.sql`), safe-to-spend & daily limit (`You can spend ₹X today`), previous-month comparison, proportional **Treemap** spend map (`src/components/Treemap.tsx` in **Activity**), and database-driven 80%/100% budget alerts (`0009_budget_alerts.sql`).
- **Privacy & Integrity:** Private entries are grouped into a separate `"Private"` total in family views and excluded from category jars and category alerts. Alerts are computed inside PostgreSQL triggers on `transactions` and `budgets`, firing at most once per threshold per category/month.
- **Why this matters for the viva:** Safe-to-spend uses only budgeted categories (floor 0, overspend shown separately), and alert thresholds cannot be spoofed by the client.

## Phase 8: Text Entry and Vendor Rules
- **What we built:** Natural-language **Text entry** (`app/expense/text.tsx`) for English, Hindi, and Hinglish; server-side multi-model Edge Function (`supabase/functions/parse-expense-text/index.ts` using configurable `TEXT_MODEL_ORDER` across Groq and Gemini free tiers); deterministic local fallback parser & vendor-rule priority matcher (`src/capture/textParser.ts`); and server-validated `save_captured_expense` & head-protected `save_vendor_rule` (`0011_text_capture_and_vendor_rules.sql`).
- **Why this matters for the viva:** Verified 30 English/Hindi/Hinglish sentences in automated tests (`text30.test.ts`), prompt injection is blocked, and API keys stay strictly in Supabase Secrets.

## Phase 9: Bill Scan
- **What we built:** Camera & Gallery receipt scanning (`app/expense/bill.tsx`) backed by `scan-bill` Edge Function (`IMAGE_MODEL_ORDER`: Gemini 3.5 Flash-Lite → Gemini 3.6 Flash → Qwen 3.8 27B via Groq), integer-paise category grouping & tax/discount/round-off allocation (`src/capture/billMath.ts`), duplicate bill/payment detection, and atomic all-or-nothing `save_bill_scan` RPC (`0012_bill_scan_rpc.sql`).
- **Why this matters for the viva:** GST already included in item prices is never double-added, largest-remainder paise allocation avoids rounding drift, and mismatched bills are forced to `flagged` by the database.

## Phase 10: Screenshot Sharing
- **What we built:** Expo config plugin (`plugins/withShareTarget.js`) registering `ACTION_SEND` (`image/*`) in Android's share sheet with size limits, JPEG downscaling, SHA-256 hashing, and temp-file cleanup; `parse-screenshot` Edge Function; and concurrency-safe `save_screenshot_capture` RPC (`0013_screenshot_dedup_rpc.sql`) using `pg_advisory_xact_lock`.
- **Why this matters for the viva:** Failed/pending/request/received screenshots are rejected, duplicate images or reference numbers never double-count, different reference numbers never merge, and uncertain matches ask the user to merge or keep both with Undo.
