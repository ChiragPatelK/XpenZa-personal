-- Primary-head-only monthly income sources for Expense vs Income calculation
CREATE TABLE IF NOT EXISTS public.family_monthly_incomes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  family_id uuid NOT NULL REFERENCES public.families(id) ON DELETE CASCADE,
  month text NOT NULL CHECK (month ~ '^\d{4}-\d{2}$'),
  source_name text NOT NULL CHECK (length(trim(source_name)) BETWEEN 1 AND 60),
  amount numeric(12,2) NOT NULL CHECK (amount > 0 AND amount <= 99999999.99),
  created_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_family_monthly_incomes_fam_month
  ON public.family_monthly_incomes(family_id, month);

ALTER TABLE public.family_monthly_incomes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Primary head can view family monthly incomes" ON public.family_monthly_incomes;
CREATE POLICY "Primary head can view family monthly incomes"
  ON public.family_monthly_incomes
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.family_members fm
      WHERE fm.family_id = family_monthly_incomes.family_id
        AND fm.user_id = auth.uid()
        AND fm.role = 'primary_head'
        AND fm.left_at IS NULL
    )
  );

DROP POLICY IF EXISTS "Primary head can insert family monthly incomes" ON public.family_monthly_incomes;
CREATE POLICY "Primary head can insert family monthly incomes"
  ON public.family_monthly_incomes
  FOR INSERT
  TO authenticated
  WITH CHECK (
    created_by = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.family_members fm
      WHERE fm.family_id = family_monthly_incomes.family_id
        AND fm.user_id = auth.uid()
        AND fm.role = 'primary_head'
        AND fm.left_at IS NULL
    )
  );

DROP POLICY IF EXISTS "Primary head can delete family monthly incomes" ON public.family_monthly_incomes;
CREATE POLICY "Primary head can delete family monthly incomes"
  ON public.family_monthly_incomes
  FOR DELETE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.family_members fm
      WHERE fm.family_id = family_monthly_incomes.family_id
        AND fm.user_id = auth.uid()
        AND fm.role = 'primary_head'
        AND fm.left_at IS NULL
    )
  );
