import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useAuth } from '../auth/AuthProvider';
import { formatAuthError } from '../auth/errors';
import { paiseToAmountString } from '../expenses/money';
import { useFamily } from '../family/FamilyProvider';
import { supabase } from '../lib/supabase';
import type { Budget, NotificationRecord } from '../types/database';
import { getIstMonthKey } from './calculations';

interface BudgetsContextValue {
  budgets: Budget[];
  notifications: NotificationRecord[];
  selectedMonth: string;
  setSelectedMonth: (month: string) => void;
  loading: boolean;
  refreshBudgets: () => Promise<void>;
  upsertBudget: (
    categoryId: string,
    amountPaise: number,
    month?: string,
    memberId?: string | null
  ) => Promise<{ error: string | null }>;
  deleteBudget: (budgetId: string) => Promise<{ error: string | null }>;
  markNotificationRead: (id: string) => Promise<void>;
}

const BudgetsContext = createContext<BudgetsContextValue | null>(null);

export function BudgetsProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const { family } = useFamily();

  const [selectedMonth, setSelectedMonth] = useState(() => getIstMonthKey());
  const [budgets, setBudgets] = useState<Budget[]>([]);
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [loading, setLoading] = useState(true);

  const refreshBudgets = useCallback(async () => {
    if (!user) {
      setBudgets([]);
      setNotifications([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    try {
      const [{ data: bData }, { data: nData }] = await Promise.all([
        family
          ? supabase
              .from('budgets')
              .select('*')
              .eq('family_id', family.id)
              .eq('month', selectedMonth)
          : Promise.resolve({ data: [] as Budget[] }),
        supabase
          .from('notifications')
          .select('*')
          .eq('user_id', user.id)
          .is('read_at', null)
          .order('created_at', { ascending: false })
          .limit(20),
      ]);

      setBudgets((bData as Budget[] | null) ?? []);
      setNotifications((nData as NotificationRecord[] | null) ?? []);
    } finally {
      setLoading(false);
    }
  }, [user, family, selectedMonth]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void refreshBudgets();
    }, 0);
    return () => clearTimeout(timer);
  }, [refreshBudgets]);

  const upsertBudget = useCallback(
    async (
      categoryId: string,
      amountPaise: number,
      month: string = selectedMonth,
      memberId: string | null = null
    ): Promise<{ error: string | null }> => {
      if (!family) return { error: 'Join or create a family first' };
      try {
        let lookup = supabase
          .from('budgets')
          .select('id')
          .eq('family_id', family.id)
          .eq('category_id', categoryId)
          .eq('month', month);

        lookup = memberId ? lookup.eq('member_id', memberId) : lookup.is('member_id', null);
        const { data: existing } = await lookup.maybeSingle();

        const amountStr = paiseToAmountString(amountPaise);
        const { error } = existing
          ? await supabase
              .from('budgets')
              .update({ amount: amountStr })
              .eq('id', (existing as { id: string }).id)
          : await supabase.from('budgets').insert({
              family_id: family.id,
              member_id: memberId,
              category_id: categoryId,
              month,
              amount: amountStr,
            });

        if (error) return { error: formatAuthError(error) };
        await refreshBudgets();
        return { error: null };
      } catch (err) {
        return { error: formatAuthError(err) };
      }
    },
    [family, selectedMonth, refreshBudgets]
  );

  const deleteBudget = useCallback(
    async (budgetId: string): Promise<{ error: string | null }> => {
      try {
        const { error } = await supabase.from('budgets').delete().eq('id', budgetId);
        if (error) return { error: formatAuthError(error) };
        await refreshBudgets();
        return { error: null };
      } catch (err) {
        return { error: formatAuthError(err) };
      }
    },
    [refreshBudgets]
  );

  const markNotificationRead = useCallback(async (id: string) => {
    setNotifications((prev) => prev.filter((n) => n.id !== id));
    await supabase
      .from('notifications')
      .update({ read_at: new Date().toISOString() })
      .eq('id', id);
  }, []);

  const value = useMemo<BudgetsContextValue>(
    () => ({
      budgets,
      notifications,
      selectedMonth,
      setSelectedMonth,
      loading,
      refreshBudgets,
      upsertBudget,
      deleteBudget,
      markNotificationRead,
    }),
    [
      budgets,
      notifications,
      selectedMonth,
      loading,
      refreshBudgets,
      upsertBudget,
      deleteBudget,
      markNotificationRead,
    ]
  );

  return <BudgetsContext.Provider value={value}>{children}</BudgetsContext.Provider>;
}

export function useBudgets(): BudgetsContextValue {
  const ctx = useContext(BudgetsContext);
  if (!ctx) {
    throw new Error('useBudgets must be used within a BudgetsProvider');
  }
  return ctx;
}
