import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, AppStateStatus } from 'react-native';
import { useAuth } from '../auth/AuthProvider';
import { formatAuthError } from '../auth/errors';
import { runSmsSync, shouldRunForegroundAutoSync } from '../capture/smsClient';
import {
  deleteOfflineExpense,
  enqueueOfflineExpense,
  flushOfflineQueue,
  getOfflineQueue,
  isNetworkOfflineError,
  QueuedOfflineExpense,
  updateOfflineExpense,
} from '../offline/offlineQueue';
import { useFamily } from '../family/FamilyProvider';
import { supabase } from '../lib/supabase';
import type { Capture, Category, QuickTemplate, Transaction, Vendor, VendorRule } from '../types/database';
import type { ShareAllocation } from './financialEngine';
import { generateClientUuid, paiseToAmountString } from './money';

export interface ExpenseListItem extends Transaction {
  category_name: string | null;
  owner_name: string;
}

export interface SaveExpenseInput {
  clientId: string;
  amountPaise: number;
  categoryId: string;
  occurredAtIso: string;
  paymentMethod?: string;
  note?: string;
  isPrivate: boolean;
  receiptUri?: string | null;
  payerId?: string;
  splitMethod?: 'none' | 'equal' | 'custom';
  shares?: ShareAllocation[];
}

export interface SaveExpenseResult {
  id: string | null;
  error: string | null;
  receiptWarning?: string | null;
}

interface ExpensesContextValue {
  expenses: ExpenseListItem[];
  sharesByTxId: Map<string, ShareAllocation[]>;
  categories: Category[];
  vendors: Vendor[];
  vendorRules: VendorRule[];
  templates: QuickTemplate[];
  offlineCounts: { pending: number; failed: number };
  syncOfflineNow: () => Promise<{ synced: number; failed: number; remaining: number }>;
  loading: boolean;
  loadError: string | null;
  lastDeleted: ExpenseListItem | null;
  demoMode: boolean;
  enableDemoMode: () => void;
  disableDemoMode: () => void;
  refreshExpenses: () => Promise<void>;
  addExpense: (input: SaveExpenseInput) => Promise<SaveExpenseResult>;
  updateExpense: (
    id: string,
    patch: Omit<SaveExpenseInput, 'clientId' | 'receiptUri'>
  ) => Promise<{ error: string | null }>;
  softDeleteExpense: (id: string) => Promise<{ error: string | null }>;
  undoLastDelete: () => Promise<{ error: string | null }>;
  clearLastDeleted: () => void;
  saveQuickTemplate: (
    label: string,
    amountPaise: number,
    categoryId: string
  ) => Promise<{ error: string | null }>;
  getSignedReceiptUrl: (transactionId: string) => Promise<string | null>;
  approveFlagged: (id: string, categoryId?: string) => Promise<{ error: string | null }>;
  rejectFlagged: (id: string) => Promise<{ error: string | null }>;
  mergeTransactions: (keepId: string, mergeId: string) => Promise<{ error: string | null }>;
  splitTransaction: (keepId: string, captureId: string) => Promise<{ error: string | null }>;
  splitExistingExpense: (
    transactionId: string,
    payerId: string,
    splitMethod: 'equal' | 'custom',
    shares: ShareAllocation[]
  ) => Promise<{ error: string | null }>;
  getTransactionCaptures: (transactionId: string) => Promise<Capture[]>;
  createCustomCategory: (name: string, icon?: string, color?: string) => Promise<{ error: string | null }>;
  saveCapturedExpense: (input: {
    clientId: string;
    amountPaise: number;
    categoryId: string;
    vendorId?: string | null;
    occurredAtIso: string;
    paymentMethod?: string | null;
    note?: string | null;
    isPrivate: boolean;
    status: 'confirmed' | 'flagged';
    channel: 'text' | 'sms' | 'screenshot' | 'bill_scan' | 'statement';
  }) => Promise<{ id: string | null; error: string | null }>;
  saveVendorRule: (
    matchText: string,
    vendorId: string | null,
    categoryId: string
  ) => Promise<{ error: string | null }>;
  saveBillScan: (input: {
    batchClientId: string;
    receiptUri?: string | null;
    occurredAtIso: string;
    billTotalPaise: number;
    computedTotalPaise: number;
    isPrivate: boolean;
    fingerprint: string;
    groups: { categoryId: string; amountPaise: number; note: string }[];
    items: { categoryId: string; name: string; amountPaise: number }[];
  }) => Promise<{ status: string | null; error: string | null; receiptWarning?: string | null }>;
  checkDuplicateFingerprint: (fingerprint: string) => Promise<boolean>;
  saveScreenshotCapture: (input: {
    clientId: string;
    amountPaise: number;
    categoryId: string;
    occurredAtIso: string;
    payee?: string | null;
    paymentMethod?: string | null;
    referenceNo?: string | null;
    imageHash?: string | null;
    isPrivate: boolean;
    resolution?: 'auto' | 'merge' | 'keep_both';
    mergeTargetId?: string | null;
  }) => Promise<{
    outcome: 'saved' | 'duplicate' | 'duplicate_image' | 'needs_choice' | 'merged' | 'kept_both' | null;
    transactionId?: string | null;
    candidateId?: string | null;
    candidateNote?: string | null;
    candidateOccurredAt?: string | null;
    captureId?: string | null;
    error: string | null;
  }>;
}

const ExpensesContext = createContext<ExpensesContextValue | null>(null);

export function ExpensesProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const { family, members } = useFamily();

  const [rawTransactions, setRawTransactions] = useState<Transaction[]>([]);
  const [rawShares, setRawShares] = useState<{ transaction_id: string; user_id: string; share_amount: number }[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [vendors, setVendors] = useState<Vendor[]>([]);
  const [vendorRules, setVendorRules] = useState<VendorRule[]>([]);
  const [templates, setTemplates] = useState<QuickTemplate[]>([]);
  const [offlineQueue, setOfflineQueue] = useState<QueuedOfflineExpense[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [lastDeleted, setLastDeleted] = useState<ExpenseListItem | null>(null);
  const [demoMode, setDemoMode] = useState(false);
  const [demoBaseMs, setDemoBaseMs] = useState(0);
  const refreshSeqRef = useRef(0);

  const refreshExpenses = useCallback(async () => {
    const seq = ++refreshSeqRef.current;
    if (!user) {
      setRawTransactions([]);
      setRawShares([]);
      setOfflineQueue([]);
      setCategories([]);
      setVendors([]);
      setVendorRules([]);
      setTemplates([]);
      setLoadError(null);
      setLoading(false);
      return;
    }

    if (family) {
      void getOfflineQueue(user.id, family.id)
        .then((q) => {
          if (seq === refreshSeqRef.current) setOfflineQueue(q);
        })
        .catch(() => {});
    } else {
      setOfflineQueue([]);
    }

    setLoading(true);
    try {
      const [catRes, vRes, vrRes, tplRes, txRes, sharesRes] = await Promise.all([
        supabase.from('categories').select('*').order('name', { ascending: true }),
        supabase.from('vendors').select('*').order('name', { ascending: true }),
        family
          ? supabase.from('vendor_rules').select('*').eq('family_id', family.id)
          : Promise.resolve({ data: [] as VendorRule[], error: null }),
        supabase
          .from('quick_templates')
          .select('*')
          .eq('user_id', user.id)
          .order('label', { ascending: true }),
        family
          ? supabase.rpc('visible_transactions')
          : Promise.resolve({ data: [] as Transaction[], error: null }),
        family
          ? supabase.from('transaction_shares').select('transaction_id, user_id, share_amount')
          : Promise.resolve({ data: [], error: null }),
      ]);

      if (seq !== refreshSeqRef.current) return;

      if (txRes.error) {
        setLoadError(formatAuthError(txRes.error));
        return;
      }

      setLoadError(null);
      if (catRes.data) setCategories(catRes.data as Category[]);
      if (vRes.data) setVendors(vRes.data as Vendor[]);
      if (vrRes.data) setVendorRules(vrRes.data as VendorRule[]);
      if (tplRes.data) setTemplates(tplRes.data as QuickTemplate[]);
      if (sharesRes && !sharesRes.error && sharesRes.data) {
        setRawShares(sharesRes.data as { transaction_id: string; user_id: string; share_amount: number }[]);
      } else {
        setRawShares([]);
      }

      const activeTxs = ((txRes.data as Transaction[] | null) ?? [])
        .filter((t) => !t.deleted_at)
        .sort((a, b) => new Date(b.occurred_at).getTime() - new Date(a.occurred_at).getTime());

      setRawTransactions(activeTxs);
    } catch (err) {
      if (seq === refreshSeqRef.current) {
        setLoadError(formatAuthError(err));
      }
    } finally {
      if (seq === refreshSeqRef.current) {
        setLoading(false);
      }
    }
  }, [user, family]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void refreshExpenses();
    }, 0);
    return () => clearTimeout(timer);
  }, [refreshExpenses]);

  const demoTransactions = useMemo<ExpenseListItem[]>(() => {
    if (!demoMode || !user || !family || demoBaseMs <= 0) return [];
    const foodCat = categories.find((c) => c.name.toLowerCase() === 'food') ?? categories[0];
    const fuelCat = categories.find((c) => c.name.toLowerCase() === 'fuel') ?? categories[0];
    const grocCat = categories.find((c) => c.name.toLowerCase() === 'groceries') ?? categories[0];
    const shopCat = categories.find((c) => c.name.toLowerCase() === 'shopping') ?? categories[0];
    const now = demoBaseMs;
    const samples = [
      { id: 'demo-1', daysAgo: 0, amount: 420, cat: foodCat, note: 'Zomato Dinner', pm: 'UPI' },
      { id: 'demo-2', daysAgo: 1, amount: 1500, cat: fuelCat, note: 'IndianOil Petrol', pm: 'UPI' },
      { id: 'demo-3', daysAgo: 2, amount: 2350.5, cat: grocCat, note: 'DMart Groceries', pm: 'Card' },
      { id: 'demo-4', daysAgo: 4, amount: 1899, cat: shopCat, note: 'Amazon Order', pm: 'UPI' },
      { id: 'demo-5', daysAgo: 7, amount: 640, cat: foodCat, note: 'Swiggy Lunch', pm: 'UPI' },
      { id: 'demo-6', daysAgo: 14, amount: 980, cat: grocCat, note: 'BigBasket', pm: 'UPI' },
      { id: 'demo-7', daysAgo: 35, amount: 1200, cat: fuelCat, note: 'HPCL Fuel', pm: 'Card' },
      { id: 'demo-8', daysAgo: 62, amount: 2100, cat: shopCat, note: 'Myntra', pm: 'UPI' },
    ];
    return samples.map((s) => ({
      id: s.id,
      client_id: s.id,
      user_id: user.id,
      family_id: family.id,
      type: 'expense',
      amount: s.amount,
      occurred_at: new Date(now - s.daysAgo * 86400000).toISOString(),
      vendor_id: null,
      category_id: s.cat?.id ?? null,
      payment_method: s.pm,
      note: s.note,
      is_private: false,
      status: 'confirmed',
      refund_of_id: null,
      paid_by: user.id,
      split_method: 'none',
      deleted_at: null,
      created_at: new Date(now - s.daysAgo * 86400000).toISOString(),
      category_name: s.cat?.name ?? 'Other',
      owner_name: 'You',
    }));
  }, [demoMode, demoBaseMs, user, family, categories]);

  const expenses = useMemo<ExpenseListItem[]>(() => {
    if (demoMode && demoTransactions.length > 0) {
      return demoTransactions;
    }
    const catMap = new Map(categories.map((c) => [c.id, c.name]));
    const memberMap = new Map(members.map((m) => [m.user_id, m.profile_name]));

    const pendingItems: ExpenseListItem[] = offlineQueue.map((q) => ({
      id: q.clientId,
      client_id: q.clientId,
      user_id: q.userId,
      family_id: q.familyId,
      type: 'expense',
      amount: Number(paiseToAmountString(q.amountPaise)),
      occurred_at: q.occurredAtIso,
      vendor_id: null,
      category_id: q.categoryId,
      payment_method: q.paymentMethod ?? null,
      note: q.note ?? null,
      is_private: q.isPrivate,
      status: 'pending_sync',
      refund_of_id: null,
      paid_by: q.splitPayload?.payerId ?? q.userId,
      split_method: q.splitPayload?.splitMethod ?? 'none',
      deleted_at: null,
      created_at: q.queuedAt,
      category_name: catMap.get(q.categoryId) ?? 'Other',
      owner_name: 'You',
    }));

    const syncedItems = rawTransactions.map((tx) => ({
      ...tx,
      amount: Number(tx.amount),
      category_name: tx.category_id ? (catMap.get(tx.category_id) ?? 'Other') : null,
      owner_name: memberMap.get(tx.user_id) ?? (tx.user_id === user?.id ? 'You' : 'Member'),
    }));

    return [...pendingItems, ...syncedItems];
  }, [demoMode, demoTransactions, rawTransactions, offlineQueue, categories, members, user?.id]);

  const sharesByTxId = useMemo(() => {
    const map = new Map<string, ShareAllocation[]>();
    for (const row of rawShares) {
      const list = map.get(row.transaction_id) ?? [];
      list.push({
        userId: row.user_id,
        sharePaise: Math.round(Number(row.share_amount) * 100),
      });
      map.set(row.transaction_id, list);
    }
    for (const q of offlineQueue) {
      if (q.splitPayload?.shares?.length) {
        map.set(q.clientId, q.splitPayload.shares);
      }
    }
    return map;
  }, [rawShares, offlineQueue]);

  const addExpense = useCallback(
    async (input: SaveExpenseInput): Promise<SaveExpenseResult> => {
      if (!user) return { id: null, error: 'Not signed in' };
      const isSplit = Boolean(
        !input.isPrivate &&
          input.splitMethod &&
          input.splitMethod !== 'none' &&
          input.shares &&
          input.shares.length >= 2
      );
      const splitPayload = isSplit
        ? {
            payerId: input.payerId || user.id,
            splitMethod: input.splitMethod as 'equal' | 'custom',
            shares: input.shares!,
          }
        : null;
      try {
        const noteLower = (input.note ?? '').trim().toLowerCase();
        const matchedRule = noteLower
          ? vendorRules.find((r) => noteLower.includes(r.match_text.trim().toLowerCase()))
          : undefined;
        const resolvedCategoryId = matchedRule?.category_id ?? input.categoryId;
        const amountStr = paiseToAmountString(input.amountPaise);
        const clientId = input.clientId || generateClientUuid();
        const { data, error } = isSplit
          ? await supabase.rpc('save_shared_expense', {
              p_client_id: clientId,
              p_amount: amountStr,
              p_category_id: resolvedCategoryId,
              p_occurred_at: input.occurredAtIso,
              p_payment_method: input.paymentMethod ?? null,
              p_note: input.note ?? null,
              p_paid_by: splitPayload!.payerId,
              p_split_method: splitPayload!.splitMethod,
              p_shares: splitPayload!.shares.map((s) => ({
                user_id: s.userId,
                share_amount: paiseToAmountString(s.sharePaise),
              })),
            })
          : await supabase.rpc('save_manual_expense', {
              p_client_id: clientId,
              p_amount: amountStr,
              p_category_id: resolvedCategoryId,
              p_occurred_at: input.occurredAtIso,
              p_payment_method: input.paymentMethod ?? null,
              p_note: input.note ?? null,
              p_is_private: input.isPrivate,
            });

        if (error || !data) {
          if (error && isNetworkOfflineError(error) && family) {
            const nextQueue = await enqueueOfflineExpense({
              clientId,
              userId: user.id,
              familyId: family.id,
              amountPaise: input.amountPaise,
              categoryId: input.categoryId,
              occurredAtIso: input.occurredAtIso,
              paymentMethod: input.paymentMethod,
              note: input.note,
              isPrivate: input.isPrivate,
              receiptUri: input.receiptUri ?? null,
              splitPayload,
              queuedAt: new Date().toISOString(),
            });
            setOfflineQueue(nextQueue);
            return {
              id: clientId,
              error: null,
              receiptWarning: 'Saved offline — will sync automatically when online.',
            };
          }
          return { id: null, error: formatAuthError(error ?? 'Could not save expense') };
        }

        const savedTx = data as Transaction;
        let receiptWarning: string | null = null;

        if (input.receiptUri) {
          try {
            const response = await fetch(input.receiptUri);
            const buffer = await response.arrayBuffer();
            const filePath = `${user.id}/${savedTx.id}-${Date.now()}.jpg`;

            const { error: uploadErr } = await supabase.storage
              .from('documents')
              .upload(filePath, buffer, { contentType: 'image/jpeg', upsert: false });

            if (uploadErr) {
              receiptWarning = 'Expense saved, but receipt photo could not be uploaded.';
            } else {
              const { data: docData, error: docErr } = await supabase
                .from('documents')
                .insert({ user_id: user.id, type: 'receipt', file_path: filePath })
                .select('id')
                .single();

              if (!docErr && docData) {
                await supabase
                  .from('captures')
                  .update({ document_id: (docData as { id: string }).id })
                  .eq('transaction_id', savedTx.id)
                  .eq('user_id', user.id);
              }
            }
          } catch {
            receiptWarning = 'Expense saved, but receipt photo could not be uploaded.';
          }
        }

        await refreshExpenses();
        return { id: savedTx.id, error: null, receiptWarning };
      } catch (err) {
        if (isNetworkOfflineError(err) && family) {
          const clientId = input.clientId || generateClientUuid();
          const nextQueue = await enqueueOfflineExpense({
            clientId,
            userId: user.id,
            familyId: family.id,
            amountPaise: input.amountPaise,
            categoryId: input.categoryId,
            occurredAtIso: input.occurredAtIso,
            paymentMethod: input.paymentMethod,
            note: input.note,
            isPrivate: input.isPrivate,
            receiptUri: input.receiptUri ?? null,
            splitPayload,
            queuedAt: new Date().toISOString(),
          });
          setOfflineQueue(nextQueue);
          return {
            id: clientId,
            error: null,
            receiptWarning: 'Saved offline — will sync automatically when online.',
          };
        }
        return { id: null, error: formatAuthError(err) };
      }
    },
    [user, family, refreshExpenses, vendorRules]
  );

  const updateExpense = useCallback(
    async (
      id: string,
      patch: Omit<SaveExpenseInput, 'clientId' | 'receiptUri'>
    ): Promise<{ error: string | null }> => {
      if (!user) return { error: 'Not signed in' };
      if (offlineQueue.some((q) => q.clientId === id)) {
        await updateOfflineExpense(id, user.id, patch);
        if (family) setOfflineQueue(await getOfflineQueue(user.id, family.id));
        return { error: null };
      }
      try {
        const { error } = await supabase
          .from('transactions')
          .update({
            amount: paiseToAmountString(patch.amountPaise),
            category_id: patch.categoryId,
            occurred_at: patch.occurredAtIso,
            payment_method: patch.paymentMethod?.trim() || null,
            note: patch.note?.trim() || null,
            is_private: patch.isPrivate,
          })
          .eq('id', id)
          .eq('user_id', user.id);

        if (error) return { error: formatAuthError(error) };
        await refreshExpenses();
        return { error: null };
      } catch (err) {
        return { error: formatAuthError(err) };
      }
    },
    [user, family, offlineQueue, refreshExpenses]
  );

  const softDeleteExpense = useCallback(
    async (id: string): Promise<{ error: string | null }> => {
      if (!user) return { error: 'Not signed in' };
      if (offlineQueue.some((q) => q.clientId === id)) {
        await deleteOfflineExpense(id, user.id);
        if (family) setOfflineQueue(await getOfflineQueue(user.id, family.id));
        return { error: null };
      }
      const target = expenses.find((e) => e.id === id) ?? null;
      try {
        const { error } = await supabase
          .from('transactions')
          .update({ deleted_at: new Date().toISOString() })
          .eq('id', id)
          .eq('user_id', user.id);

        if (error) return { error: formatAuthError(error) };
        setLastDeleted(target);
        await refreshExpenses();
        return { error: null };
      } catch (err) {
        return { error: formatAuthError(err) };
      }
    },
    [user, family, offlineQueue, expenses, refreshExpenses]
  );

  const undoLastDelete = useCallback(async (): Promise<{ error: string | null }> => {
    if (!user || !lastDeleted) return { error: null };
    try {
      const { error } = await supabase
        .from('transactions')
        .update({ deleted_at: null })
        .eq('id', lastDeleted.id)
        .eq('user_id', user.id);

      if (error) return { error: formatAuthError(error) };
      setLastDeleted(null);
      await refreshExpenses();
      return { error: null };
    } catch (err) {
      return { error: formatAuthError(err) };
    }
  }, [user, lastDeleted, refreshExpenses]);

  const saveQuickTemplate = useCallback(
    async (label: string, amountPaise: number, categoryId: string): Promise<{ error: string | null }> => {
      if (!user) return { error: 'Not signed in' };
      try {
        const { error } = await supabase.from('quick_templates').insert({
          user_id: user.id,
          label: label.trim(),
          amount: paiseToAmountString(amountPaise),
          category_id: categoryId,
        });
        if (error) return { error: formatAuthError(error) };
        await refreshExpenses();
        return { error: null };
      } catch (err) {
        return { error: formatAuthError(err) };
      }
    },
    [user, refreshExpenses]
  );

  const getSignedReceiptUrl = useCallback(
    async (transactionId: string): Promise<string | null> => {
      if (!user) return null;
      const { data: cap } = await supabase
        .from('captures')
        .select('document_id')
        .eq('transaction_id', transactionId)
        .eq('user_id', user.id)
        .not('document_id', 'is', null)
        .limit(1)
        .maybeSingle();

      const docId = (cap as { document_id?: string | null } | null)?.document_id;
      if (!docId) return null;

      const { data: doc } = await supabase
        .from('documents')
        .select('file_path')
        .eq('id', docId)
        .eq('user_id', user.id)
        .maybeSingle();

      const filePath = (doc as { file_path?: string } | null)?.file_path;
      if (!filePath) return null;

      const { data: signed } = await supabase.storage
        .from('documents')
        .createSignedUrl(filePath, 300);

      return signed?.signedUrl ?? null;
    },
    [user]
  );

  const approveFlagged = useCallback(
    async (id: string, categoryId?: string): Promise<{ error: string | null }> => {
      if (!user) return { error: 'Not signed in' };
      try {
        const patch: Record<string, unknown> = { status: 'confirmed' };
        if (categoryId) patch.category_id = categoryId;
        const { error } = await supabase
          .from('transactions')
          .update(patch)
          .eq('id', id)
          .eq('user_id', user.id);
        if (error) return { error: formatAuthError(error) };
        await refreshExpenses();
        return { error: null };
      } catch (err) {
        return { error: formatAuthError(err) };
      }
    },
    [user, refreshExpenses]
  );

  const rejectFlagged = useCallback(
    async (id: string): Promise<{ error: string | null }> => softDeleteExpense(id),
    [softDeleteExpense]
  );

  const mergeTransactions = useCallback(
    async (keepId: string, mergeId: string): Promise<{ error: string | null }> => {
      if (!user) return { error: 'Not signed in' };
      try {
        const { error } = await supabase.rpc('merge_transactions', {
          p_keep_id: keepId,
          p_merge_id: mergeId,
        });
        if (error) return { error: formatAuthError(error) };
        await refreshExpenses();
        return { error: null };
      } catch (err) {
        return { error: formatAuthError(err) };
      }
    },
    [user, refreshExpenses]
  );

  const splitTransaction = useCallback(
    async (keepId: string, captureId: string): Promise<{ error: string | null }> => {
      if (!user) return { error: 'Not signed in' };
      try {
        const { error } = await supabase.rpc('split_transaction', {
          p_keep_id: keepId,
          p_capture_id: captureId,
        });
        if (error) return { error: formatAuthError(error) };
        await refreshExpenses();
        return { error: null };
      } catch (err) {
        return { error: formatAuthError(err) };
      }
    },
    [user, refreshExpenses]
  );

  const splitExistingExpense = useCallback(
    async (
      transactionId: string,
      payerId: string,
      splitMethod: 'equal' | 'custom',
      shares: ShareAllocation[]
    ): Promise<{ error: string | null }> => {
      if (!user) return { error: 'Not signed in' };
      try {
        const { error } = await supabase.rpc('split_existing_expense', {
          p_transaction_id: transactionId,
          p_paid_by: payerId,
          p_split_method: splitMethod,
          p_shares: shares.map((s) => ({
            user_id: s.userId,
            share_amount: paiseToAmountString(s.sharePaise),
          })),
        });
        if (error) return { error: formatAuthError(error) };
        await refreshExpenses();
        return { error: null };
      } catch (err) {
        return { error: formatAuthError(err) };
      }
    },
    [user, refreshExpenses]
  );

  const getTransactionCaptures = useCallback(
    async (transactionId: string): Promise<Capture[]> => {
      if (!user) return [];
      const { data } = await supabase
        .from('captures')
        .select('*')
        .eq('transaction_id', transactionId)
        .eq('user_id', user.id)
        .order('created_at', { ascending: true });
      return (data as Capture[] | null) ?? [];
    },
    [user]
  );

  const createCustomCategory = useCallback(
    async (name: string, icon?: string, color?: string): Promise<{ error: string | null }> => {
      if (!user) return { error: 'Not signed in' };
      try {
        const params: Record<string, unknown> = { p_name: name };
        if (icon) params.p_icon = icon;
        if (color) params.p_color = color;
        const { error } = await supabase.rpc('create_custom_category', params);
        if (error) return { error: formatAuthError(error) };
        await refreshExpenses();
        return { error: null };
      } catch (err) {
        return { error: formatAuthError(err) };
      }
    },
    [user, refreshExpenses]
  );

  const saveCapturedExpense = useCallback(
    async (input: {
      clientId: string;
      amountPaise: number;
      categoryId: string;
      vendorId?: string | null;
      occurredAtIso: string;
      paymentMethod?: string | null;
      note?: string | null;
      isPrivate: boolean;
      status: 'confirmed' | 'flagged';
      channel: 'text' | 'sms' | 'screenshot' | 'bill_scan' | 'statement';
    }): Promise<{ id: string | null; error: string | null }> => {
      if (!user) return { id: null, error: 'Not signed in' };
      try {
        const { data, error } = await supabase.rpc('save_captured_expense', {
          p_client_id: input.clientId,
          p_amount: paiseToAmountString(input.amountPaise),
          p_category_id: input.categoryId,
          p_vendor_id: input.vendorId ?? null,
          p_occurred_at: input.occurredAtIso,
          p_payment_method: input.paymentMethod ?? null,
          p_note: input.note ?? null,
          p_is_private: input.isPrivate,
          p_status: input.status,
          p_channel: input.channel,
        });
        if (error || !data) return { id: null, error: formatAuthError(error ?? 'Save failed') };
        await refreshExpenses();
        return { id: (data as Transaction).id, error: null };
      } catch (err) {
        return { id: null, error: formatAuthError(err) };
      }
    },
    [user, refreshExpenses]
  );

  const saveVendorRule = useCallback(
    async (
      matchText: string,
      vendorId: string | null,
      categoryId: string
    ): Promise<{ error: string | null }> => {
      if (!user) return { error: 'Not signed in' };
      try {
        const { error } = await supabase.rpc('save_vendor_rule', {
          p_match_text: matchText,
          p_vendor_id: vendorId,
          p_category_id: categoryId,
        });
        if (error) return { error: formatAuthError(error) };
        await refreshExpenses();
        return { error: null };
      } catch (err) {
        return { error: formatAuthError(err) };
      }
    },
    [user, refreshExpenses]
  );

  const checkDuplicateFingerprint = useCallback(
    async (fingerprint: string): Promise<boolean> => {
      if (!user || !fingerprint) return false;
      const { data } = await supabase
        .from('captures')
        .select('id')
        .eq('user_id', user.id)
        .eq('fingerprint', fingerprint)
        .limit(1);
      return Boolean(data && data.length > 0);
    },
    [user]
  );

  const saveBillScan = useCallback(
    async (input: {
      batchClientId: string;
      receiptUri?: string | null;
      occurredAtIso: string;
      billTotalPaise: number;
      computedTotalPaise: number;
      isPrivate: boolean;
      fingerprint: string;
      groups: { categoryId: string; amountPaise: number; note: string }[];
      items: { categoryId: string; name: string; amountPaise: number }[];
    }): Promise<{ status: string | null; error: string | null; receiptWarning?: string | null }> => {
      if (!user) return { status: null, error: 'Not signed in' };

      let uploadedPath: string | null = null;
      let receiptWarning: string | null = null;

      if (input.receiptUri) {
        try {
          const response = await fetch(input.receiptUri);
          const buffer = await response.arrayBuffer();
          const filePath = `${user.id}/bill-${Date.now()}.jpg`;
          const { error: upErr } = await supabase.storage
            .from('documents')
            .upload(filePath, buffer, { contentType: 'image/jpeg', upsert: false });
          if (upErr) {
            receiptWarning = 'Bill entries saved, but receipt photo upload failed.';
          } else {
            uploadedPath = filePath;
          }
        } catch {
          receiptWarning = 'Bill entries saved, but receipt photo upload failed.';
        }
      }

      try {
        const { data, error } = await supabase.rpc('save_bill_scan', {
          p_batch_client_id: input.batchClientId,
          p_document_path: uploadedPath,
          p_occurred_at: input.occurredAtIso,
          p_bill_total: paiseToAmountString(input.billTotalPaise),
          p_computed_total: paiseToAmountString(input.computedTotalPaise),
          p_is_private: input.isPrivate,
          p_fingerprint: input.fingerprint,
          p_groups: input.groups.map((g) => ({
            category_id: g.categoryId,
            amount: paiseToAmountString(g.amountPaise),
            note: g.note,
          })),
          p_items: input.items.map((it) => ({
            category_id: it.categoryId,
            name: it.name,
            amount: paiseToAmountString(it.amountPaise),
          })),
        });

        if (error) return { status: null, error: formatAuthError(error) };
        await refreshExpenses();
        return {
          status: (data as { status?: string } | null)?.status ?? 'confirmed',
          error: null,
          receiptWarning,
        };
      } catch (err) {
        return { status: null, error: formatAuthError(err) };
      }
    },
    [user, refreshExpenses]
  );

  const saveScreenshotCapture = useCallback(
    async (input: {
      clientId: string;
      amountPaise: number;
      categoryId: string;
      occurredAtIso: string;
      payee?: string | null;
      paymentMethod?: string | null;
      referenceNo?: string | null;
      imageHash?: string | null;
      isPrivate: boolean;
      resolution?: 'auto' | 'merge' | 'keep_both';
      mergeTargetId?: string | null;
    }) => {
      if (!user) return { outcome: null, error: 'Not signed in' };
      try {
        const { data, error } = await supabase.rpc('save_screenshot_capture', {
          p_client_id: input.clientId,
          p_amount: paiseToAmountString(input.amountPaise),
          p_category_id: input.categoryId,
          p_occurred_at: input.occurredAtIso,
          p_payee: input.payee ?? null,
          p_payment_method: input.paymentMethod ?? 'UPI',
          p_reference_no: input.referenceNo ?? null,
          p_image_hash: input.imageHash ?? null,
          p_is_private: input.isPrivate,
          p_resolution: input.resolution ?? 'auto',
          p_merge_target_id: input.mergeTargetId ?? null,
        });
        if (error || !data) {
          return { outcome: null, error: formatAuthError(error ?? 'Could not save screenshot') };
        }
        const payload = data as {
          outcome: 'saved' | 'duplicate' | 'duplicate_image' | 'needs_choice' | 'merged' | 'kept_both';
          transaction_id?: string;
          candidate_id?: string;
          candidate_note?: string;
          candidate_occurred_at?: string;
          capture_id?: string;
        };
        if (payload.outcome !== 'needs_choice') {
          await refreshExpenses();
        }
        return {
          outcome: payload.outcome,
          transactionId: payload.transaction_id ?? null,
          candidateId: payload.candidate_id ?? null,
          candidateNote: payload.candidate_note ?? null,
          candidateOccurredAt: payload.candidate_occurred_at ?? null,
          captureId: payload.capture_id ?? null,
          error: null,
        };
      } catch (err) {
        return { outcome: null, error: formatAuthError(err) };
      }
    },
    [user, refreshExpenses]
  );

  const autoSyncRanRef = useRef<string | null>(null);
  const lastForegroundSyncRef = useRef<number>(0);

  const triggerGatedAutoSync = useCallback(async () => {
    if (!user || !family || loading || categories.length === 0) return;
    try {
      const queued = await getOfflineQueue(user.id, family.id);
      setOfflineQueue(queued);
      if (queued.length > 0) {
        const flushed = await flushOfflineQueue(user.id, family.id);
        setOfflineQueue(await getOfflineQueue(user.id, family.id));
        if (flushed.synced > 0) {
          await refreshExpenses();
        }
      }
    } catch {
      // ignore offline flush failure
    }
    const now = Date.now();
    if (now - lastForegroundSyncRef.current < 30_000) return;
    lastForegroundSyncRef.current = now;
    try {
      const allowed = await shouldRunForegroundAutoSync();
      if (!allowed) return;
      const res = await runSmsSync({
        lookbackDays: 7,
        categories,
        vendorRules,
      });
      if (res && (res.saved > 0 || res.transfers > 0 || res.flagged > 0)) {
        await refreshExpenses();
      }
    } catch {
      // Silent auto-sync failure should never disrupt app open
    }
  }, [user, family, loading, categories, vendorRules, refreshExpenses]);

  useEffect(() => {
    if (!user || !family || loading || categories.length === 0) return;
    if (autoSyncRanRef.current !== user.id) {
      autoSyncRanRef.current = user.id;
      void triggerGatedAutoSync();
    }
    const sub = AppState.addEventListener('change', (nextState: AppStateStatus) => {
      if (nextState === 'active') {
        void triggerGatedAutoSync();
      }
    });
    return () => sub.remove();
  }, [user, family, loading, categories.length, triggerGatedAutoSync]);

  // Periodically retry pending offline queue items while app remains open so connectivity restoration syncs automatically
  useEffect(() => {
    if (!user || !family) return;
    const hasPending = offlineQueue.some((q) => q.syncStatus === 'pending');
    if (!hasPending) return;
    const timer = setInterval(() => {
      void flushOfflineQueue(user.id, family.id).then(async (res) => {
        setOfflineQueue(await getOfflineQueue(user.id, family.id));
        if (res.synced > 0) {
          await refreshExpenses();
        }
      }).catch(() => {});
    }, 20_000);
    return () => clearInterval(timer);
  }, [user, family, offlineQueue, refreshExpenses]);

  const offlineCounts = useMemo(
    () => ({
      pending: offlineQueue.filter((q) => q.syncStatus === 'pending').length,
      failed: offlineQueue.filter((q) => q.syncStatus === 'failed').length,
    }),
    [offlineQueue]
  );

  const syncOfflineNow = useCallback(async () => {
    if (!user || !family) return { synced: 0, failed: 0, remaining: 0 };
    const res = await flushOfflineQueue(user.id, family.id, { forceRetryFailed: true });
    setOfflineQueue(await getOfflineQueue(user.id, family.id));
    if (res.synced > 0) {
      await refreshExpenses();
    }
    return res;
  }, [user, family, refreshExpenses]);

  const value = useMemo<ExpensesContextValue>(
    () => ({
      expenses,
      sharesByTxId,
      categories,
      vendors,
      vendorRules,
      templates,
      offlineCounts,
      syncOfflineNow,
      loading,
      loadError,
      lastDeleted,
      demoMode,
      enableDemoMode: () => {
        setDemoBaseMs(Date.now());
        setDemoMode(true);
      },
      disableDemoMode: () => setDemoMode(false),
      refreshExpenses,
      addExpense,
      updateExpense,
      softDeleteExpense,
      undoLastDelete,
      clearLastDeleted: () => setLastDeleted(null),
      saveQuickTemplate,
      getSignedReceiptUrl,
      approveFlagged,
      rejectFlagged,
      mergeTransactions,
      splitTransaction,
      splitExistingExpense,
      getTransactionCaptures,
      createCustomCategory,
      saveCapturedExpense,
      saveVendorRule,
      saveBillScan,
      checkDuplicateFingerprint,
      saveScreenshotCapture,
    }),
    [
      expenses,
      sharesByTxId,
      categories,
      vendors,
      vendorRules,
      templates,
      offlineCounts,
      syncOfflineNow,
      loading,
      loadError,
      lastDeleted,
      demoMode,
      refreshExpenses,
      addExpense,
      updateExpense,
      softDeleteExpense,
      undoLastDelete,
      saveQuickTemplate,
      getSignedReceiptUrl,
      approveFlagged,
      rejectFlagged,
      mergeTransactions,
      splitTransaction,
      splitExistingExpense,
      getTransactionCaptures,
      createCustomCategory,
      saveCapturedExpense,
      saveVendorRule,
      saveBillScan,
      checkDuplicateFingerprint,
      saveScreenshotCapture,
    ]
  );

  return <ExpensesContext.Provider value={value}>{children}</ExpensesContext.Provider>;
}

export function useExpenses(): ExpensesContextValue {
  const ctx = useContext(ExpensesContext);
  if (!ctx) {
    throw new Error('useExpenses must be used within an ExpensesProvider');
  }
  return ctx;
}
