import * as SecureStore from 'expo-secure-store';
import { supabase } from '../lib/supabase';
import { paiseToAmountString } from '../expenses/money';

const OFFLINE_QUEUE_KEY = 'xpenza_offline_expense_queue_v1';

export interface QueuedOfflineExpense {
  clientId: string;
  userId: string;
  familyId: string;
  amountPaise: number;
  categoryId: string;
  occurredAtIso: string;
  paymentMethod?: string;
  note?: string;
  isPrivate: boolean;
  queuedAt: string;
}

export function isNetworkOfflineError(err: unknown): boolean {
  const msg =
    err instanceof Error
      ? err.message.toLowerCase()
      : typeof err === 'object' && err !== null && 'message' in err
        ? String((err as { message: unknown }).message).toLowerCase()
        : String(err ?? '').toLowerCase();
  return (
    msg.includes('network') ||
    msg.includes('failed to fetch') ||
    msg.includes('timeout') ||
    msg.includes('timed out') ||
    msg.includes('offline') ||
    msg.includes('internet') ||
    msg.includes('unable to resolve host')
  );
}

export async function getOfflineQueue(): Promise<QueuedOfflineExpense[]> {
  try {
    const raw = await SecureStore.getItemAsync(OFFLINE_QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as QueuedOfflineExpense[]) : [];
  } catch {
    return [];
  }
}

export async function saveOfflineQueue(items: QueuedOfflineExpense[]): Promise<void> {
  try {
    await SecureStore.setItemAsync(OFFLINE_QUEUE_KEY, JSON.stringify(items));
  } catch {
    // ignore in non-native tests
  }
}

export async function enqueueOfflineExpense(
  item: QueuedOfflineExpense
): Promise<QueuedOfflineExpense[]> {
  const current = await getOfflineQueue();
  if (current.some((q) => q.clientId === item.clientId)) return current;
  const next = [item, ...current];
  await saveOfflineQueue(next);
  return next;
}

export async function flushOfflineQueue(): Promise<{
  synced: number;
  remaining: number;
}> {
  const queue = await getOfflineQueue();
  if (queue.length === 0) return { synced: 0, remaining: 0 };

  const stillPending: QueuedOfflineExpense[] = [];
  let synced = 0;

  for (const item of queue) {
    try {
      const { error } = await supabase.from('transactions').insert({
        client_id: item.clientId,
        user_id: item.userId,
        family_id: item.familyId,
        type: 'expense',
        amount: paiseToAmountString(item.amountPaise),
        occurred_at: item.occurredAtIso,
        category_id: item.categoryId,
        payment_method: item.paymentMethod?.trim() || null,
        note: item.note?.trim() || null,
        is_private: item.isPrivate,
        status: 'confirmed',
      });

      if (error) {
        // Ignore duplicate client_id (23505) as already synced
        if (error.code === '23505') {
          synced++;
        } else {
          stillPending.push(item);
        }
      } else {
        synced++;
      }
    } catch {
      stillPending.push(item);
    }
  }

  await saveOfflineQueue(stillPending);
  return { synced, remaining: stillPending.length };
}
