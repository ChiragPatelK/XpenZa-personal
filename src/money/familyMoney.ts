import { supabase } from '../lib/supabase';
import { generateClientUuid } from '../expenses/money';
import type { BillReminder, Loan, LoanRepayment } from '../types/database';

export interface LoanWithDetails extends Loan {
  paidAmount: number;
  remainingBalance: number;
  repayments: LoanRepayment[];
}

export function computeLoanBalances(
  loans: Loan[],
  repayments: LoanRepayment[]
): LoanWithDetails[] {
  const byLoan = new Map<string, LoanRepayment[]>();
  for (const r of repayments) {
    const arr = byLoan.get(r.loan_id) ?? [];
    arr.push(r);
    byLoan.set(r.loan_id, arr);
  }
  return loans.map((l) => {
    const reps = byLoan.get(l.id) ?? [];
    const paid = Math.round(reps.reduce((acc, r) => acc + Number(r.amount), 0) * 100) / 100;
    const rem = Math.max(0, Math.round((Number(l.amount) - paid) * 100) / 100);
    return {
      ...l,
      amount: Number(l.amount),
      paidAmount: paid,
      remainingBalance: rem,
      repayments: reps,
    };
  });
}

export function getUpcomingReminders(
  reminders: BillReminder[],
  withinDays = 7,
  now = new Date()
): BillReminder[] {
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const end = start + withinDays * 24 * 60 * 60 * 1000;
  return reminders
    .filter((r) => {
      const [y, m, d] = r.next_due.split('-').map(Number);
      if (!y || !m || !d) return false;
      const t = new Date(y, m - 1, d).getTime();
      return t <= end;
    })
    .sort((a, b) => a.next_due.localeCompare(b.next_due));
}

export async function addIncome(params: {
  amount: number;
  occurredAtIso?: string;
  note?: string;
  paymentMethod?: string;
  isPrivate?: boolean;
  clientId?: string;
}): Promise<{ error: string | null }> {
  const { error } = await supabase.rpc('add_income', {
    p_client_id: params.clientId ?? generateClientUuid(),
    p_amount: params.amount,
    p_occurred_at: params.occurredAtIso ?? new Date().toISOString(),
    p_note: params.note ?? null,
    p_payment_method: params.paymentMethod ?? 'Bank',
    p_is_private: Boolean(params.isPrivate),
  });
  return { error: error ? error.message : null };
}

export async function sendAllowance(params: {
  recipientId: string;
  amount: number;
  note?: string;
  clientId?: string;
}): Promise<{ error: string | null }> {
  const { error } = await supabase.rpc('send_allowance', {
    p_client_id: params.clientId ?? generateClientUuid(),
    p_recipient_id: params.recipientId,
    p_amount: params.amount,
    p_note: params.note ?? null,
  });
  return { error: error ? error.message : null };
}

export async function addRefundToExpense(params: {
  expenseId: string;
  amount: number;
  note?: string;
  clientId?: string;
}): Promise<{ error: string | null }> {
  const { error } = await supabase.rpc('add_refund', {
    p_client_id: params.clientId ?? generateClientUuid(),
    p_refund_of_id: params.expenseId,
    p_amount: params.amount,
    p_note: params.note ?? null,
  });
  return { error: error ? error.message : null };
}

export async function fetchLoansAndRepayments(): Promise<{
  loans: LoanWithDetails[];
  error: string | null;
}> {
  const [{ data: loanRows, error: lErr }, { data: repRows, error: rErr }] = await Promise.all([
    supabase.from('loans').select('*').order('created_at', { ascending: false }),
    supabase.from('loan_repayments').select('*').order('paid_at', { ascending: false }),
  ]);
  if (lErr || rErr) {
    return { loans: [], error: lErr?.message || rErr?.message || 'Failed to load loans' };
  }
  return {
    loans: computeLoanBalances((loanRows ?? []) as Loan[], (repRows ?? []) as LoanRepayment[]),
    error: null,
  };
}

export async function createLoan(params: {
  borrowerId: string;
  amount: number;
  reason?: string;
  dueDate?: string | null;
  clientId?: string;
}): Promise<{ error: string | null }> {
  const { error } = await supabase.rpc('create_loan', {
    p_borrower_id: params.borrowerId,
    p_amount: params.amount,
    p_reason: params.reason ?? null,
    p_due_date: params.dueDate ?? null,
    p_client_id: params.clientId ?? generateClientUuid(),
  });
  return { error: error ? error.message : null };
}

export async function respondToLoan(
  loanId: string,
  decision: 'accepted' | 'rejected'
): Promise<{ error: string | null }> {
  const { error } = await supabase.rpc('respond_to_loan', {
    p_loan_id: loanId,
    p_decision: decision,
  });
  return { error: error ? error.message : null };
}

export async function recordLoanRepayment(
  loanId: string,
  amount: number,
  clientId?: string
): Promise<{ error: string | null }> {
  const { error } = await supabase.rpc('record_loan_repayment', {
    p_loan_id: loanId,
    p_amount: amount,
    p_client_id: clientId ?? generateClientUuid(),
  });
  return { error: error ? error.message : null };
}

export async function remindLoanBorrower(loanId: string): Promise<{ error: string | null }> {
  const { error } = await supabase.rpc('remind_loan_borrower', { p_loan_id: loanId });
  return { error: error ? error.message : null };
}

export async function fetchBillReminders(): Promise<{
  reminders: BillReminder[];
  error: string | null;
}> {
  const { data, error } = await supabase
    .from('bill_reminders')
    .select('*')
    .order('next_due', { ascending: true });
  if (error) return { reminders: [], error: error.message };
  return { reminders: (data ?? []) as BillReminder[], error: null };
}

export async function createBillReminder(params: {
  userId: string;
  name: string;
  amount: number;
  frequency: 'weekly' | 'monthly' | 'yearly';
  nextDue: string;
}): Promise<{ error: string | null }> {
  const { error } = await supabase.from('bill_reminders').insert({
    user_id: params.userId,
    name: params.name.trim(),
    amount: params.amount,
    frequency: params.frequency,
    next_due: params.nextDue,
  });
  return { error: error ? error.message : null };
}

export async function markBillReminderPaid(
  reminderId: string
): Promise<{ error: string | null }> {
  const { error } = await supabase.rpc('mark_bill_reminder_paid', {
    p_reminder_id: reminderId,
  });
  return { error: error ? error.message : null };
}
