# XpenZa V2 Feature Inventory & Redesign Readiness

## Stabilized Production Features (Preserved in V2 Redesign)
- **Authentication & Family**: Email/password + Google OAuth, single active family per user, Primary Head / Co-head / Member roles, invite code + deep link confirmation, rate-limited invite checks, anonymized account deletion (`Deleted Member`).
- **6 Capture Channels**:
  1. Manual expense (`app/expense/add.tsx`) with offline SQLite queue & receipt upload
  2. Natural-language text (`app/expense/text.tsx`) with English/Hindi/Hinglish multi-draft parsing & partial-failure retry
  3. Bill scan (`app/expense/bill.tsx`) with GST/discount/round-off validation & full-screen receipt viewer
  4. Payment screenshot (`app/expense/screenshot.tsx` & Android Share Intent) with image hash & reference dedup
  5. Bank SMS (`app/expense/sms.tsx`) with paginated >500 inbox reading, strict PII masking, AI fallback, and concurrency guard
  6. CSV/PDF bank statement (`app/expense/statement.tsx`) with encrypted PDF support, overlap detection, and exception-safe password clearing
- **Activity & Privacy**: Virtualized `FlatList` history, private-entry masking (amount only for others, excluded from search/treemap/category jars), reversible merge/split, refunds, transfers.
- **Budgets, Dates & Reports**: Centralized IST (`Asia/Kolkata`) calendar, independent Home vs Budget month cache, family (head-only) vs member budgets, 80%/100% alerts, CSV/PDF report preview & export.
- **Family Money & AI**: Income, allowances, loans, idempotent repayments, Ask AI (`ask-ai`), monthly summaries, bill reminder forecasts.

## Future V2 UI & Feature Scope (Plan Only — Not Yet Implemented)
- Apple Wallet-inspired stacked Family, Personal (within active family), and Bills cards
- Collapsible side-mounted Ask AI button, merchant-first rows, quick expense keypad
- Advanced activity filters, dedicated duplicate review inbox, family expense splitting & settlement tracking
- Dedicated bills dashboard, recurring expenses, subscription detection, budget rollover, salary-cycle budgeting, savings goals
- Biometric app lock, amount privacy mode, transaction edit history, notification preferences, Hindi & Gujarati UI
