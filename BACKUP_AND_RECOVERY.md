# Backup and Recovery Procedure

## Before Applying Financial Migrations
1. Create a Supabase project snapshot / `pg_dump` backup of `public` and `auth` schemas before running any DDL/RPC migration.
2. Verify all SQL regression tests (`supabase/tests/*.sql`) end with `ROLLBACK;` so they never mutate production data.

## Offline Queue Recovery
- Pending offline expenses are stored durably in SQLite (`xpenza_offline_v2.db`, table `offline_expenses`), scoped by `(user_id, family_id)`.
- On logout, unsynchronized records are preserved in SQLite and only become visible again when that same `(user_id, family_id)` signs back in.
- On network recovery, `flushOfflineQueue` submits via `save_manual_expense` using stable `client_id` UUIDs, guaranteeing idempotent exactly-once recording.

## Account Deletion Retention
- `delete_my_account()` anonymizes `profiles.name` to `'Deleted Member'`, sets `is_deleted = true`, removes `device_tokens` and `quick_templates`, ends active `family_members` rows, and preserves historical `transactions` and `loans` so family totals remain intact.
