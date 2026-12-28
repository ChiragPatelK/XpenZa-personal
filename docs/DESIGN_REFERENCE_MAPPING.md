# Design Reference Mapping — XpenZa V2

Authoritative prototype: `design-reference/XpenZa-Insights.html` (with `design-reference/XpenZa-UX.html` as secondary reference).

| Prototype Screen | App Route / File | Implemented Features |
|---|---|---|
| `home()` (Family & Personal) | `app/(tabs)/index.tsx` | `XpenZa` + Avatar (`Settings`), `Family \| Personal` toggle, Teal (`#006B67`) / Violet (`#5A4E97`) hero card, `See breakdown` sheet, `Split expense` + `Spend analysis` quick actions, 7-day interactive bar chart, `Recent activity` (`View all`) |
| `add()` + `divide()` | `app/expense/add.tsx` | `Cancel \| Add expense \| Scan`, `Expense \| Split \| Private` segmented control, centered `₹` amount, `Category` / `Paid by` / `Split among` / `Details` sheets, numeric keypad, Equal/Custom split modal with live `Remaining`/`Over by` |
| `activity()` + `filters()` | `app/(tabs)/activity.tsx` | `All \| Expenses \| Income \| Private`, horizontal `Everyone \| Member...` circular-initial chips, search, Advanced Filter `BottomSheet` (date presets, custom From/To, Paid by / Has a share, Category, Payment, Min/Max ₹, Split only) |
| `analysis()` | `app/analytics.tsx` | `Home` back link, `Family \| Personal`, `7D \| Month` interactive bar chart, `Category \| Paid by / Share type` proportional breakdown with tap-to-drill-down, deterministic insights |
| `budget()` | `app/(tabs)/budget.tsx` | Monthly budget meter, safe-to-spend / overspend summary, category jars, member/family scope, bill reminders |
| `family()` | `app/(tabs)/family.tsx` | Teal Family Summary, `+ Split family expense`, `Split history`, `Member contributions` (`Paid` + `Share`), `Invite member` sheet, role management, `Leave family` |
| Expense Details | `app/expense/[id].tsx` | Read-only details with `Paid by`, `Category`, `Family shares` breakdown, receipt viewer, explicit `Edit` toggle for owner |
