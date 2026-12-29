-- Grant table privileges to authenticated role (RLS enforces primary_head-only access)
REVOKE ALL ON TABLE public.family_monthly_incomes FROM PUBLIC, anon;
GRANT SELECT, INSERT, DELETE ON TABLE public.family_monthly_incomes TO authenticated;
