import fs from 'fs';
import path from 'path';

const MIGRATIONS_DIR = path.resolve(__dirname, '../../../../../backend/supabase/migrations');

const EXPECTED_TABLES = [
  'profiles',
  'families',
  'family_members',
  'family_invites',
  'categories',
  'vendors',
  'vendor_rules',
  'transactions',
  'transfers',
  'documents',
  'bill_items',
  'captures',
  'budgets',
  'loans',
  'loan_repayments',
  'bill_reminders',
  'quick_templates',
  'notifications',
  'device_tokens',
  'monthly_summaries',
];

const DEFAULT_CATEGORIES = [
  'Food',
  'Groceries',
  'Fuel',
  'Travel',
  'Shopping',
  'Clothing',
  'Bills',
  'Health',
  'Education',
  'Entertainment',
  'Household',
  'Other',
];

describe('Phase 2 database migrations', () => {
  const schemaSql = fs.readFileSync(path.join(MIGRATIONS_DIR, '0001_schema.sql'), 'utf8');
  const rlsSql = fs.readFileSync(
    path.join(MIGRATIONS_DIR, '0002_rls_and_masked_views.sql'),
    'utf8'
  );
  const seedSql = fs.readFileSync(path.join(MIGRATIONS_DIR, '0003_seed_defaults.sql'), 'utf8');
  const grantsSql = fs.readFileSync(path.join(MIGRATIONS_DIR, '0004_grants.sql'), 'utf8');

  it('grants schema, table, sequence, and function privileges to authenticated', () => {
    expect(grantsSql).toContain('GRANT USAGE ON SCHEMA public TO authenticated;');
    expect(grantsSql).toContain('GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;');
    expect(grantsSql).toContain('GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated;');
    expect(grantsSql).toContain('GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO authenticated;');
  });

  it('creates all 20 required 3NF tables', () => {
    for (const table of EXPECTED_TABLES) {
      expect(schemaSql).toMatch(new RegExp(`CREATE TABLE public\\.${table}\\b`));
    }
  });

  it('enforces one active family per user and max one co_head via partial unique indexes', () => {
    expect(schemaSql).toContain('CREATE UNIQUE INDEX idx_family_members_one_active_per_user');
    expect(schemaSql).toContain('WHERE left_at IS NULL');
    expect(schemaSql).toContain('CREATE UNIQUE INDEX idx_family_members_one_co_head');
    expect(schemaSql).toContain("WHERE role = 'co_head' AND left_at IS NULL");
  });

  it('enables row level security on every table', () => {
    for (const table of EXPECTED_TABLES) {
      expect(rlsSql).toContain(`ALTER TABLE public.${table} ENABLE ROW LEVEL SECURITY;`);
    }
  });

  it('masks private transaction details in visible_transactions()', () => {
    expect(rlsSql).toContain('CREATE OR REPLACE FUNCTION public.visible_transactions()');
    expect(rlsSql).toContain('CASE WHEN t.is_private AND t.user_id <> auth.uid() THEN NULL ELSE t.note END');
    expect(rlsSql).toContain('CASE WHEN t.is_private AND t.user_id <> auth.uid() THEN NULL ELSE t.vendor_id END');
    expect(rlsSql).toContain('CASE WHEN t.is_private AND t.user_id <> auth.uid() THEN NULL ELSE t.category_id END');
  });

  it('seeds all 12 default categories', () => {
    for (const cat of DEFAULT_CATEGORIES) {
      expect(seedSql).toContain(`(NULL, '${cat}')`);
    }
  });
});
