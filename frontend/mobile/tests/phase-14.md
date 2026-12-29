# Phase 14 Manual Test Script — AI Chat & Insights

## Pre-requisites
1. Run `supabase/migrations/0017_ai_chat_queries.sql` in **Supabase SQL Editor**.
2. Run `supabase/tests/phase14_ai_queries_tests.sql` in **Supabase SQL Editor** and confirm `PASS: All Phase 14 AI Query SQL tests passed!`.
3. Deploy `supabase/functions/ask-ai/index.ts` in **Supabase Dashboard → Edge Functions**.

## Test Cases

### P14-01: Ask AI Matches Your Data (English, Hindi, Hinglish)
1. On **Home**, tap **Ask AI**.
2. Ask `"How much did we spend this month?"` and `"Is mahine Food pe kitna kharcha hua?"`.
3. **Expected:** Answers match your real Activity/Budget totals in ₹.

### P14-02: Member Cannot Ask For Hidden Data
1. As a **Member**, ask about a **Primary head's** private vendor or private category spend.
2. **Expected:** Returns no matching records (never leaks private notes, vendors, or categories).

### P14-03: Monthly Summary & Insights
1. Tap **Generate YYYY-MM Summary & Tips**.
2. **Expected:** Displays summary + saving tips based on real numbers, plus Month-end forecast, Unusual spend (when category has >= 10 earlier entries and >= 2x median), and Price hikes.
