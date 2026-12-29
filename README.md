# XpenZa — Family-Only Expense Management Application

**XpenZa** is a family-only expense management Android application built with **React Native (Expo SDK 58, New Architecture / Bridgeless)**, **TypeScript**, and **Supabase** (PostgreSQL, Row-Level Security, `SECURITY DEFINER` RPCs, Storage, and Deno Edge Functions).

It is designed around a shared household ledger where every member belongs to one active family, with strict privacy controls for personal expenses, six automated and manual expense-capture flows, offline-first queueing, and integer-paise financial precision.

---

## Core Product Invariants

1. **Family-Only Architecture**: Every user must create or join an active family before accessing financial features.
2. **One Active Family per User**: Enforced at the database level in `family_members` (`left_at IS NULL`) and in `FamilyProvider`.
3. **Role-Based Access Control**: Three roles — `primary_head`, `co_head`, and `member` — governing budgets, member management, and family settings.
4. **Authentication**: Email/password and Google OAuth only (no mobile/OTP auth), with deleted-account session guards.
5. **Privacy-First Ledger**: Private expenses are stored in the same family ledger via masked database views — other members (including family heads) see only the amount so family totals remain accurate, while category, vendor, note, and receipts stay hidden.
6. **Financial & Timezone Precision**: All monetary values use integer paise math (`src/expenses/money.ts`) to avoid floating-point drift, and all calendar/period boundaries use centralized `Asia/Kolkata` (IST) utilities (`src/utils/istDate.ts`).

---

## Tech Stack

| Layer | Technology |
|---|---|
| Mobile Framework | React Native `0.88.2`, Expo SDK `58` (`~58.1.5`), New Architecture / Bridgeless |
| Language | TypeScript (`~6.0.3`, strict mode) |
| Navigation | Expo Router (`~58.1.2`, typed routes, file-based routing) |
| UI & Fonts | `lucide-react-native`, `react-native-reanimated`, `react-native-svg`, Space Grotesk, Noto Sans Devanagari |
| Offline Storage | `expo-sqlite` (`xpenza_offline_v2.db` with per-user/family isolation & exponential backoff), `expo-secure-store` |
| Native Android Plugins | Custom Expo config plugins (`withShareTarget`, `withSmsReader`) |
| Backend & Database | Supabase (PostgreSQL, RLS, Masked Views, `SECURITY DEFINER` RPCs, Storage) |
| Serverless Functions | Supabase Edge Functions (Deno / TypeScript) |
| Testing & Quality | Jest (`jest-expo`), `@testing-library/react-native`, ESLint (`eslint-config-expo`), `tsc --noEmit` |
| CI/CD | GitHub Actions (`.github/workflows/ci.yml`) |

---

## Key Features

### 1. Six Expense Capture Methods
- **Manual Entry** (`app/expense/add.tsx`): Fast manual expense & income logging with category, vendor, split, and privacy toggle.
- **Natural-Language Text** (`app/expense/text.tsx` + `parse-expense-text`): Parses English, Hindi, and Hinglish expense descriptions.
- **Bill Scan** (`app/expense/bill.tsx` + `scan-bill`): Extracts line items, totals, and merchant info from receipt photos.
- **Payment Screenshot** (`app/expense/screenshot.tsx` + `parse-screenshot`): Reads UPI/payment screenshots (supports Android Share Target via `withShareTarget`).
- **Bank SMS Sync** (`app/expense/sms.tsx` + `parse-sms`): Paginated Android SMS inbox reader (`withSmsReader`) with strict parsing order and PII masking.
- **Bank Statement Import** (`app/expense/statement.tsx` + `parse-statement`): Imports transactions from CSV and PDF bank statements.

### 2. Family, Budgets & Income Management
- **Family Onboarding & Deep-Link Invites**: Create a family or join via invite code (`xpenza://` or `https://xpenza.app/join/[code]`).
- **Family & Member Budgets**: Monthly category budgets, per-member budgets, and budget alerts.
- **Expense Splitting**: Split expenses across family members (including splitting existing expenses).
- **Owner & Family Monthly Income**: Track monthly income alongside expenses for accurate household cashflow.
- **Needs Review Queue & Vendor Rules**: Dedicated review page (`app/review.tsx`) for captured transactions and vendor-to-category memory rules.

### 3. Analytics, Reports & AI Assistant
- **Analytics** (`app/analytics.tsx`): Category, member, and trend breakdowns.
- **Reports** (`app/reports.tsx`): Exportable summaries (`expo-print`, `expo-sharing`).
- **Ask AI** (`app/ask-ai.tsx` + `ask-ai` Edge Function): Conversational financial Q&A over family spending data.
- **Demo Mode**: Built-in preview/demo dataset (`src/demo/`) for exploring the app without affecting live data.

---

## Repository Structure

```
XpenZa/
├── .github/workflows/ci.yml                # CI: typecheck, lint, jest, expo-doctor
├── docs/                                   # Design & calculation specifications
├── backend/
│   └── supabase/
│       ├── migrations/                     # 33 forward-only SQL migrations (0001–0033)
│       └── functions/                      # 6 Deno Edge Functions
│           ├── ask-ai/
│           ├── parse-expense-text/
│           ├── parse-screenshot/
│           ├── parse-sms/
│           ├── parse-statement/
│           └── scan-bill/
└── frontend/
    └── mobile/                             # Expo / React Native app (com.xpenza.app)
        ├── app/                            # Expo Router screens
        │   ├── (auth)/                     # sign-in, reset-password
        │   ├── (tabs)/                     # Home (index), activity, budget, family
        │   ├── expense/                    # add, text, bill, screenshot, sms, statement, [id]
        │   ├── family/member/[id].tsx
        │   ├── analytics.tsx
        │   ├── ask-ai.tsx
        │   ├── features.tsx
        │   ├── join/[code].tsx
        │   ├── onboarding.tsx
        │   ├── reports.tsx
        │   ├── review.tsx
        │   └── settings.tsx
        ├── src/                            # Domain modules & providers
        │   ├── auth/
        │   ├── budgets/
        │   ├── capture/
        │   ├── components/
        │   ├── db/
        │   ├── demo/
        │   ├── expenses/
        │   ├── family/
        │   ├── insights/
        │   ├── lib/
        │   ├── money/
        │   ├── offline/
        │   ├── reports/
        │   ├── theme/
        │   ├── types/
        │   └── utils/
        ├── plugins/                        # withShareTarget, withSmsReader
        ├── assets/
        ├── scripts/
        ├── tests/                          # Phase 1–15 test plans
        ├── __mocks__/
        ├── .env.example
        ├── app.json
        ├── eslint.config.js
        ├── jest.config.js
        ├── package.json
        └── tsconfig.json
```

---

## Backend Overview (`backend/supabase/`)

### Database Migrations (`backend/supabase/migrations/0001` – `0033`)
Forward-only PostgreSQL migrations covering:
- Core schema, RLS policies, and masked views for private expenses (`0001`–`0002`)
- Default seeds, grants, and signup profile triggers (`0003`–`0005`)
- Family RPCs, expense security, and split categories (`0006`–`0008`)
- Budget alerts, member budgets, text capture, vendor rules, and bill scan RPCs (`0009`–`0012`)
- Expense splitting (`0031`) and owner/family monthly income (`0032`–`0033`)

### Edge Functions (`backend/supabase/functions/`)
- `ask-ai`: AI financial assistant queries
- `parse-expense-text`: Natural-language EN/HI/Hinglish expense parser
- `parse-screenshot`: Payment screenshot extraction
- `parse-sms`: Bank SMS transaction parser
- `parse-statement`: CSV/PDF bank statement parser
- `scan-bill`: Receipt/bill OCR & line-item extraction

---

## Getting Started

### Prerequisites
- Node.js 22+
- Android Studio / Android SDK (for local Android dev-client builds)
- A Supabase project with the migrations in `backend/supabase/migrations/` applied

### 1. Configure Environment
```powershell
cd frontend/mobile
cp .env.example .env
```
Fill in your Supabase credentials in `frontend/mobile/.env`:
```env
EXPO_PUBLIC_SUPABASE_URL=https://your-project-ref.supabase.co
EXPO_PUBLIC_SUPABASE_ANON_KEY=your-anon-key
```
> **Note:** Never commit `.env` files or API keys.

### 2. Install Dependencies & Verify
```powershell
cd frontend/mobile
npm ci
npm run typecheck
npm run lint
npm test -- --runInBand --watchAll=false
```

### 3. Run the App
```powershell
cd frontend/mobile
npx expo start --dev-client
# Or build & run directly on Android:
npm run android
```

---

## CI/CD Verification

GitHub Actions (`.github/workflows/ci.yml`) runs on pushes and pull requests to `main` with `working-directory: frontend/mobile`:
1. `npm ci`
2. `npm run typecheck` (`tsc --noEmit`)
3. `npm run lint` (`eslint .`)
4. `npm test -- --runInBand --watchAll=false`
5. `npx expo-doctor`

---

## Documentation
- [Architecture](frontend/mobile/ARCHITECTURE.md)
- [Database Migration Guide](frontend/mobile/DATABASE_MIGRATION_GUIDE.md)
- [Testing Guide](frontend/mobile/TESTING.md)
- [Backup and Recovery](frontend/mobile/BACKUP_AND_RECOVERY.md)
- [Release Checklist](frontend/mobile/RELEASE_CHECKLIST.md)
- [V2 Feature Inventory](frontend/mobile/V2_FEATURE_INVENTORY.md)
- [V2 Progress](frontend/mobile/V2_PROGRESS.md)
