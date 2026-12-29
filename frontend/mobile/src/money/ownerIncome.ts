import { supabase } from '../lib/supabase';
import { amountNumberToPaise } from '../expenses/money';

export interface OwnerMonthlyIncome {
  id: string;
  family_id: string;
  month: string;
  source_name: string;
  amount: number;
  created_by: string;
  created_at: string;
}

export async function fetchOwnerMonthlyIncomes(
  familyId: string,
  month: string
): Promise<{ rows: OwnerMonthlyIncome[]; error: string | null }> {
  const { data, error } = await supabase
    .from('family_monthly_incomes')
    .select('*')
    .eq('family_id', familyId)
    .eq('month', month)
    .order('created_at', { ascending: true });

  if (error) {
    return { rows: [], error: error.message };
  }
  return { rows: (data as OwnerMonthlyIncome[]) ?? [], error: null };
}

export async function addOwnerMonthlyIncome(params: {
  familyId: string;
  userId: string;
  month: string;
  sourceName: string;
  amountRupees: number;
}): Promise<{ row: OwnerMonthlyIncome | null; error: string | null }> {
  const cleanSource = params.sourceName.trim();
  if (!cleanSource) return { row: null, error: 'Enter an income source (e.g. Salary, Rent)' };
  if (!Number.isFinite(params.amountRupees) || params.amountRupees <= 0) {
    return { row: null, error: 'Enter a valid amount above ₹0' };
  }

  const { data, error } = await supabase
    .from('family_monthly_incomes')
    .insert({
      family_id: params.familyId,
      created_by: params.userId,
      month: params.month,
      source_name: cleanSource,
      amount: Number(params.amountRupees.toFixed(2)),
    })
    .select('*')
    .single();

  if (error) return { row: null, error: error.message };
  return { row: data as OwnerMonthlyIncome, error: null };
}

export async function deleteOwnerMonthlyIncome(id: string): Promise<{ error: string | null }> {
  const { error } = await supabase.from('family_monthly_incomes').delete().eq('id', id);
  return { error: error ? error.message : null };
}

export function computeExpenseVsIncome(
  incomes: OwnerMonthlyIncome[],
  familyExpensePaise: number
): {
  totalIncomePaise: number;
  expensePaise: number;
  netBalancePaise: number;
  spentPercentOfIncome: number;
} {
  const totalIncomePaise = incomes.reduce(
    (sum, item) => sum + amountNumberToPaise(Number(item.amount)),
    0
  );
  const netBalancePaise = totalIncomePaise - familyExpensePaise;
  const spentPercentOfIncome =
    totalIncomePaise > 0 ? Math.round((familyExpensePaise * 100) / totalIncomePaise) : 0;
  return {
    totalIncomePaise,
    expensePaise: familyExpensePaise,
    netBalancePaise,
    spentPercentOfIncome,
  };
}
