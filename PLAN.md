# XpenZa: product plan

Family expense tracker for Android. MCA capstone. It must be a complete working app, not a demo.

## Stack
React Native with Expo (development build), TypeScript, Supabase (PostgreSQL, Auth, Storage, Edge Functions), server-side free-tier AI models (Groq, Gemini, Qwen via Edge Functions only; never enable billing), Android native modules for SMS and share, Jest.

### AI models and fallback (Edge Functions only)
- Model order is stored in Edge Function settings (`TEXT_MODEL_ORDER`, `IMAGE_MODEL_ORDER`), not hard-coded.
- **Text (`TEXT_MODEL_ORDER`):** `groq:openai/gpt-oss-20b` → `gemini:gemini-3.5-flash-lite` → `gemini:gemini-3.6-flash` → `groq:openai/gpt-oss-120b`.
- **Images (`IMAGE_MODEL_ORDER`, Phases 9–10):** `gemini:gemini-3.5-flash-lite` → `gemini:gemini-3.6-flash` → `qwen:qwen/qwen3.8-27b`.
- At most **3 attempts** per request within a total time limit; fall back on timeout, `429`, `5xx`, or invalid output.
- Every model goes through the exact same output validation. Log only model, status, and duration (never user text or keys). On total failure, keep user input and offer manual entry.

## Roles and privacy
- One active family per user. Every member, children included, has their own phone and login.
- Sign in with email or Google. Join a family by code or link.
- Primary head: everything, including members, invite codes, settings, visibility, and appointing or removing the co-head.
- Co-head (max one): sees all expenses and manages budgets. Cannot manage members or settings.
- Member: sees own data, unless the primary head sets visibility to "everyone sees all".
- Private expense: others, heads included, see only the amount.
- Primary head can transfer the role. Leaving a family keeps past expenses in family history, without private details.
- Deleting an account removes personal details and keeps amounts in family history.

## Features and acceptance criteria (current scope)

### Accounts and family
- Email/password and Google sign-in, password reset. Done: session survives app restart.
- Create family (creator is primary head) or join by 8-character code or link. Codes expire after 7 days and can be reset. A user with an active family cannot join another.
- Primary head removes members, appoints one co-head, transfers headship, sets visibility. The primary head must transfer before leaving, unless alone.

### Capture
- Manual: amount (required, above 0), category, date and time (default now), payment method, note, photo, private toggle. Quick-add saves a template in one tap.
- Text: "200 petrol pe kharcha kiya" gives 200, Fuel, today. Support "kal" as yesterday for past spending. Several expenses in one sentence give several drafts. Missing amount: ask. Show drafts before saving.
- SMS: ask permission with a reason; read only bank and payment messages; parse on the phone first and send only needed text to AI. Ignore OTPs, promotions, failed payments and balance alerts. Credits are not expenses. Auto-save; flag low confidence.
- Screenshot share: appears in the Android share sheet; extract amount, payee, time, reference; reject non-payment images.
- Bill scan: vision AI reads items; group by category; one expense per category, same date and time. Items plus tax and discount must equal the total, otherwise show the difference and require review.
- Bank statement: PDF or CSV, including password protected PDF (decrypted in an Edge Function; never store or log the password). Show matched, possible and missing; the user picks what to add.

### Duplicate detection
1. Same reference number for the same user and direction: duplicate.
2. Otherwise same amount, within 10 minutes, similar vendor, different channel: merge.
3. Same amount and channel without a reference: flag, never merge silently.
4. Statement matching may use a 3 day window and shows these as possible matches.
The user can split a wrong merge.

### Vendors and categories
- Order: user-saved family rule, known vendor alias, AI guess, then "Uncategorised" and flagged.
- Correcting a vendor offers "always use this". Default categories: Food, Groceries, Fuel, Travel, Shopping, Clothing, Bills, Health, Education, Entertainment, Household, Other.

### Money
- Income: each earning member records own. Allowance: transfer to a member; it counts as spending only when they record an expense.
- Self-transfer and credit card bill payment: transfers, not expenses.
- Refund or cashback: linked to an expense, reduces net spend, cannot exceed it.
- Lending: in-family only; lender creates, borrower accepts or rejects, part repayments, pending balance, reminder. Never counted as spending or income.
- Budgets: per category per calendar month, either for the whole family (visible only to Primary head and Co-head) or for a specific member (visible to that member and heads). Alert once at 80% and once at 100%. Safe-to-spend = total applicable budgets minus this month's spend in budgeted categories, floor 0, show overspend separately.
- Bill reminders: personal; weekly, monthly or yearly; notify before due date.

### Insights
- Dashboards: personal and family, by category and time. Date comparison against the previous period. Forecast = spend so far plus average daily non-recurring spend times days left, plus upcoming reminders.
- Unusual spend: needs at least 10 earlier entries in the category; flag at least 2 times the median. Price hike: same vendor, recurring, higher than last charge.
- AI chat (English, Hindi, Hinglish): the model chooses from fixed, permission-checked query functions. No free-form SQL. Numbers come from the database, never invented. Say when nothing is found.
- Monthly summary with saving tips. Reports export PDF and CSV.

### General
- Latest-entries inbox, search, filters, edit, delete with undo, merge, split, custom categories, dark mode, notifications, account deletion, clearly separated demo sample data.

## Failure handling
No internet: queue with client_id and show "waiting to sync". AI error or limit: keep the input, allow manual entry, retry later. Permission denied: the rest of the app keeps working. Empty screens tell the user what to do next.

## Quality and security
Home opens in under 2 seconds with a year of generated data (performance tests). IST dates, Indian rupee formatting. Private storage buckets with signed links. Do not log SMS text, statements, or PDF passwords. Touch targets 56dp or more, readable contrast. Edge Functions check the caller's identity and family role.

## Future scope (do not build)
Voice entry, subscription detection, automatic refund matching, WhatsApp logging, fraud SMS warnings, savings goals, cash requests, member comparison, edit history, friend groups, grocery list, challenges, child money lessons, external loans and EMIs, investments, tax tags, gold/FD/insurance reminders, festival budgets, multiple currencies, warranty and bill vault, item price history, notification settings, home widget, web dashboard, iPhone, more languages, app lock.

## Database (PostgreSQL, 3NF, row level security on every table)
profiles(id, name, phone)
families(id, name, visibility)
family_members(id, user_id, family_id, role, relation, joined_at, left_at) - one active row per user (partial unique index on user_id WHERE left_at IS NULL)
family_invites(id, family_id, code, expires_at)
categories(id, family_id null=default, name)
vendors(id, name, default_category_id)
vendor_rules(id, family_id, match_text, vendor_id, category_id)
transactions(id, client_id unique, user_id, family_id, type expense|income|refund|transfer, amount numeric(12,2), occurred_at, vendor_id, category_id, payment_method, note, is_private, status, refund_of_id, deleted_at)
transfers(transaction_id, recipient_id, kind allowance|self|card_bill)
documents(id, user_id, type, file_path)
bill_items(id, document_id, transaction_id, name, amount)
captures(id, user_id, transaction_id, document_id, channel, raw_text, reference_no, fingerprint)
budgets(id, family_id, member_id null=family, category_id, month, amount)
loans(id, family_id, lender_id, borrower_id, amount, reason, due_date, status)
loan_repayments(id, loan_id, transaction_id, amount, paid_at)
bill_reminders(id, user_id, name, amount, frequency, next_due)
quick_templates(id, user_id, category_id, label, amount)
notifications(id, user_id, message, read_at)
device_tokens(id, user_id, token)
monthly_summaries(id, user_id, month, content)

Totals are calculated, not stored. One payment seen by SMS, screenshot and statement is many captures and one transaction. Private amount-only access needs a masked view or function, because row level security cannot hide columns.

## Screens
Tabs: Home, Activity, Budget, Family, with a large + button on every tab. Ask AI opens from the Home header.
Sign in; create or join family; permissions; dashboard; inbox; transaction list; details; add (manual, text, quick); bill/screenshot review; statement match; members; budgets; income and allowance; lending; chat; summary and reports; reminders; notifications; settings.

## Design: neo-brutalism
- Look: off-white background, pure black 2-3px borders, hard offset shadows (4px 4px, no blur), flat colour blocks, corners 0-8px. No gradients, glassmorphism or soft shadows.
- Colours (light): background #FFF8E7, ink #111111, yellow #FFD43B (primary), blue #4D7CFF, pink #FF7AB6, green #35C77A, red #FF5C4D. Text on colour blocks is black. Dark mode: background #141414, border and text #FFF8E7, same accents with black text on them.
- Type: Space Grotesk, with a Devanagari fallback; big bold amounts, sentence case.
- Components built once and reused: Button, Card, Input, Chip, Tab bar, Bottom sheet, Amount, Empty state, Toast. A pressed button moves into its shadow.
- Home: day timeline. Budgets: jars. Insights: spend map.

## UX (AboutMoney as reference only; never copy its visuals, text or assets)
### Main journey
Payment -> SMS or shared screenshot -> parsed -> confident: saved and shown in the inbox; uncertain: draft card -> Approve, Recategorize or Reject -> budgets and today's limit update -> visible confirmation with Undo.

### Information architecture
- Home: today's limit, drafts needing a check, day timeline, bills due in the next 7 days, Ask AI.
- Activity: all entries, search, filters; toggle All, Expenses, Income, Heatmap (spend map).
- Budget: category blocks showing Spent, Allocated, Left, and a status; reminders; monthly summary and reports.
- Family: members, income and allowance, lending ("Who owes you" and "You owe").

### Behaviour
- "You can spend X today" = money left in budgets divided by days left in the month, including today. Over budget: say by how much.
- Status words: On track, Close to limit (80%), Over by X. Never colour alone.
- + opens large shortcuts: Cash, Text, Scan bill, Share a screenshot (shows how), Import statement.
- Touch targets at least 56dp. Actions work by tap; swipe is only a shortcut.
- Every action gives feedback and, where possible, Undo. No hidden options or dark patterns.
- Empty states offer a next step: add first expense, set a budget, or load sample data.
- Ask for each permission when first needed, with a trust card: what is read, what leaves the phone (masked text and images go to the AI service), and an off switch. Say no to a permission and the app still works.
- Loading never blocks; show saved data and a retry.
- No paywall or premium.

## Business rules
- Currency INR, stored as numeric(12,2). Times stored in UTC, shown in Asia/Kolkata. A month means a calendar month in that zone.
- Expense totals = expenses minus linked refunds. Transfers, loans and repayments never count as income or expense.
- Safe to spend = sum of this month's category budgets minus net expenses in those categories. Show a setup prompt if there are no budgets.
- One budget per family, optional member (NULL = family-wide), category and month. Alert once at 80% and once at 100%.
- Invite code: random, expires in 7 days, can be reset by the primary head.
- A user in a family must leave before joining another. The primary head must transfer the role before leaving.
- Loan states: pending, accepted, rejected, repaid. Only the borrower accepts or rejects. Repayments cannot exceed the balance.
- Delete is soft (deleted_at) with undo.

## Permission matrix
| Data or action | Primary head | Co-head | Member |
|---|---|---|---|
| Own entries | full | full | full |
| Others' entries (default) | view | view | none |
| Others' entries ("everyone sees all") | view | view | view |
| Others' private entries | amount only | amount only | amount only if visible |
| Family budgets (`member_id IS NULL`) | manage | manage | none |
| Member budgets (`member_id = user`) | manage | manage | view own |
| Members, invites, settings | manage | none | none |
| Loans | own, view all | own, view all | own only |
Income follows the same visibility as expenses. Only the owner edits an entry.
Confirmed: family-wide budgets are visible only to Primary head and Co-head (not members); members view only budgets assigned to them; both heads (primary head and co-head) can view all loans.

## Capture rules
- Every source produces the same draft: amount, type, date and time, vendor, category, payment method, reference number, confidence.
- High confidence: save and show in the inbox. Low confidence or missing field: save as flagged, excluded from totals until confirmed.
- Duplicates: same user and same reference number means one transaction. Without a reference, same amount within 10 minutes with a similar vendor is flagged for the user to merge or keep both. Never drop an entry silently.
- SMS: process only bank and payment messages. Ignore OTPs, promotions, failed payments, balance alerts and payment requests. Parse on the phone where possible; send AI only the needed text with account numbers masked.
- Vendor: user rule first, then known vendors, then AI. A local or unknown vendor is flagged; offer to remember the choice.
- Bill: one transaction per category, same date and time. Items, tax and discount must add up to the bill total, otherwise ask the user.
- Statement: PDF and CSV. A PDF password is used once in an Edge Function and never stored or logged. Show matched, missing and ignored rows; nothing is added without confirmation.
- Text: English, Hindi, Hinglish. Example: "200 petrol pe kharcha kiya" gives expense, 200, Fuel, today.
- AI chat: the model turns the question into a fixed set of safe queries run with the user's own permissions. It never writes or runs free SQL, and answers only from returned data.
- Unusual spend: at least 2x the category's median amount, after 10 or more earlier entries. Price hike: same vendor, regular monthly charge, higher than last time.

## Errors and empty states
Handle: no internet, AI limit or failure (offer manual entry), denied permission (app still works), unreadable image, unsupported statement, expired invite, empty data.

## Quality
- Screens respond quickly with loading states. Touch targets at least 56dp, readable contrast, light and dark mode.
- Sample data: 3 months for a family of 4 for demo, removable. (A year of generated data is used only for performance tests.)
