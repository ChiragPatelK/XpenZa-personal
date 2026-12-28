import * as SecureStore from 'expo-secure-store';
import * as SQLite from 'expo-sqlite';
import { supabase } from '../lib/supabase';
import { paiseToAmountString } from '../expenses/money';

const LEGACY_OFFLINE_QUEUE_KEY = 'xpenza_offline_expense_queue_v1';
const DB_NAME = 'xpenza_offline_v2.db';

export type OfflineSyncStatus = 'pending' | 'failed';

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
  receiptUri?: string | null;
  syncStatus: OfflineSyncStatus;
  retryCount: number;
  nextRetryAt: string | null;
  lastError: string | null;
  queuedAt: string;
}

let dbPromise: Promise<SQLite.SQLiteDatabase> | null = null;
let queueMutex: Promise<void> = Promise.resolve();
let activeFlushPromise: Promise<{ synced: number; failed: number; remaining: number }> | null = null;

function withQueueLock<T>(fn: () => Promise<T>): Promise<T> {
  const run = queueMutex.then(fn, fn);
  queueMutex = run.then(
    () => undefined,
    () => undefined
  );
  return run;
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
    msg.includes('unable to resolve host') ||
    msg.includes('connection')
  );
}

export function computeBackoffIso(retryCount: number, nowMs = Date.now()): string {
  const delaySec = Math.min(300, Math.pow(2, Math.min(retryCount, 6)) * 5);
  return new Date(nowMs + delaySec * 1000).toISOString();
}

async function getDb(): Promise<SQLite.SQLiteDatabase> {
  if (!dbPromise) {
    dbPromise = (async () => {
      const db = await SQLite.openDatabaseAsync(DB_NAME);
      await db.execAsync(`
        PRAGMA journal_mode = WAL;
        CREATE TABLE IF NOT EXISTS offline_expenses (
          client_id TEXT PRIMARY KEY NOT NULL,
          user_id TEXT NOT NULL,
          family_id TEXT NOT NULL,
          amount_paise INTEGER NOT NULL,
          category_id TEXT NOT NULL,
          occurred_at_iso TEXT NOT NULL,
          payment_method TEXT,
          note TEXT,
          is_private INTEGER NOT NULL DEFAULT 0,
          receipt_uri TEXT,
          sync_status TEXT NOT NULL DEFAULT 'pending',
          retry_count INTEGER NOT NULL DEFAULT 0,
          next_retry_at TEXT,
          last_error TEXT,
          queued_at TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_offline_user_fam
          ON offline_expenses(user_id, family_id, queued_at DESC);
      `);

      // One-time migration from legacy SecureStore JSON array
      try {
        const legacyRaw = await SecureStore.getItemAsync(LEGACY_OFFLINE_QUEUE_KEY);
        if (legacyRaw) {
          const legacyItems = JSON.parse(legacyRaw);
          if (Array.isArray(legacyItems) && legacyItems.length > 0) {
            await db.withTransactionAsync(async () => {
              for (const item of legacyItems) {
                if (!item?.clientId || !item?.userId || !item?.familyId) continue;
                await db.runAsync(
                  `INSERT OR IGNORE INTO offline_expenses (
                    client_id, user_id, family_id, amount_paise, category_id,
                    occurred_at_iso, payment_method, note, is_private, receipt_uri,
                    sync_status, retry_count, next_retry_at, last_error, queued_at
                  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', 0, NULL, NULL, ?)`,
                  [
                    String(item.clientId),
                    String(item.userId),
                    String(item.familyId),
                    Number(item.amountPaise) || 0,
                    String(item.categoryId || ''),
                    String(item.occurredAtIso || new Date().toISOString()),
                    item.paymentMethod ?? null,
                    item.note ?? null,
                    item.isPrivate ? 1 : 0,
                    item.receiptUri ?? null,
                    String(item.queuedAt || new Date().toISOString()),
                  ]
                );
              }
            });
          }
          await SecureStore.deleteItemAsync(LEGACY_OFFLINE_QUEUE_KEY);
        }
      } catch {
        // Legacy migration is best-effort and never blocks DB open
      }

      return db;
    })();
  }
  return dbPromise;
}

function mapRow(r: Record<string, unknown>): QueuedOfflineExpense {
  return {
    clientId: String(r.client_id),
    userId: String(r.user_id),
    familyId: String(r.family_id),
    amountPaise: Number(r.amount_paise),
    categoryId: String(r.category_id),
    occurredAtIso: String(r.occurred_at_iso),
    paymentMethod: typeof r.payment_method === 'string' ? r.payment_method : undefined,
    note: typeof r.note === 'string' ? r.note : undefined,
    isPrivate: Number(r.is_private) === 1,
    receiptUri: typeof r.receipt_uri === 'string' ? r.receipt_uri : null,
    syncStatus: r.sync_status === 'failed' ? 'failed' : 'pending',
    retryCount: Number(r.retry_count ?? 0),
    nextRetryAt: typeof r.next_retry_at === 'string' ? r.next_retry_at : null,
    lastError: typeof r.last_error === 'string' ? r.last_error : null,
    queuedAt: String(r.queued_at),
  };
}

export async function getOfflineQueue(
  userId?: string,
  familyId?: string
): Promise<QueuedOfflineExpense[]> {
  const db = await getDb();
  if (userId && familyId) {
    const rows = await db.getAllAsync<Record<string, unknown>>(
      'SELECT * FROM offline_expenses WHERE user_id = ? AND family_id = ? ORDER BY queued_at DESC',
      [userId, familyId]
    );
    return rows.map(mapRow);
  }
  if (userId) {
    const rows = await db.getAllAsync<Record<string, unknown>>(
      'SELECT * FROM offline_expenses WHERE user_id = ? ORDER BY queued_at DESC',
      [userId]
    );
    return rows.map(mapRow);
  }
  return [];
}

export async function enqueueOfflineExpense(item: {
  clientId: string;
  userId: string;
  familyId: string;
  amountPaise: number;
  categoryId: string;
  occurredAtIso: string;
  paymentMethod?: string;
  note?: string;
  isPrivate: boolean;
  receiptUri?: string | null;
  queuedAt: string;
}): Promise<QueuedOfflineExpense[]> {
  return withQueueLock(async () => {
    const db = await getDb();
    await db.runAsync(
      `INSERT OR IGNORE INTO offline_expenses (
        client_id, user_id, family_id, amount_paise, category_id,
        occurred_at_iso, payment_method, note, is_private, receipt_uri,
        sync_status, retry_count, next_retry_at, last_error, queued_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', 0, NULL, NULL, ?)`,
      [
        item.clientId,
        item.userId,
        item.familyId,
        item.amountPaise,
        item.categoryId,
        item.occurredAtIso,
        item.paymentMethod ?? null,
        item.note ?? null,
        item.isPrivate ? 1 : 0,
        item.receiptUri ?? null,
        item.queuedAt,
      ]
    );
    return getOfflineQueue(item.userId, item.familyId);
  });
}

export async function updateOfflineExpense(
  clientId: string,
  userId: string,
  patch: {
    amountPaise: number;
    categoryId: string;
    occurredAtIso: string;
    paymentMethod?: string;
    note?: string;
    isPrivate: boolean;
  }
): Promise<void> {
  await withQueueLock(async () => {
    const db = await getDb();
    await db.runAsync(
      `UPDATE offline_expenses
       SET amount_paise = ?, category_id = ?, occurred_at_iso = ?,
           payment_method = ?, note = ?, is_private = ?,
           sync_status = 'pending', next_retry_at = NULL, last_error = NULL
       WHERE client_id = ? AND user_id = ?`,
      [
        patch.amountPaise,
        patch.categoryId,
        patch.occurredAtIso,
        patch.paymentMethod ?? null,
        patch.note ?? null,
        patch.isPrivate ? 1 : 0,
        clientId,
        userId,
      ]
    );
  });
}

export async function deleteOfflineExpense(clientId: string, userId: string): Promise<void> {
  await withQueueLock(async () => {
    const db = await getDb();
    await db.runAsync('DELETE FROM offline_expenses WHERE client_id = ? AND user_id = ?', [
      clientId,
      userId,
    ]);
  });
}

export async function flushOfflineQueue(
  userId: string,
  familyId: string,
  options?: { forceRetryFailed?: boolean }
): Promise<{ synced: number; failed: number; remaining: number }> {
  if (!userId || !familyId) return { synced: 0, failed: 0, remaining: 0 };
  if (activeFlushPromise) return activeFlushPromise;

  activeFlushPromise = (async () => {
    const items = await getOfflineQueue(userId, familyId);
    const nowIso = new Date().toISOString();
    let synced = 0;
    let failed = 0;

    for (const item of items) {
      if (item.syncStatus === 'failed' && !options?.forceRetryFailed) {
        failed++;
        continue;
      }
      if (!options?.forceRetryFailed && item.nextRetryAt && item.nextRetryAt > nowIso) {
        continue;
      }

      try {
        const { data, error } = await supabase.rpc('save_manual_expense', {
          p_client_id: item.clientId,
          p_amount: paiseToAmountString(item.amountPaise),
          p_category_id: item.categoryId,
          p_occurred_at: item.occurredAtIso,
          p_payment_method: item.paymentMethod ?? null,
          p_note: item.note ?? null,
          p_is_private: item.isPrivate,
        });

        if (error || !data) {
          if (error && !isNetworkOfflineError(error)) {
            // Permanent validation/server error -> mark failed so user can edit/delete
            await withQueueLock(async () => {
              const db = await getDb();
              await db.runAsync(
                `UPDATE offline_expenses
                 SET sync_status = 'failed', last_error = ?
                 WHERE client_id = ? AND user_id = ?`,
                [error.message || 'Validation failed', item.clientId, userId]
              );
            });
            failed++;
          } else {
            const nextRetry = item.retryCount + 1;
            await withQueueLock(async () => {
              const db = await getDb();
              await db.runAsync(
                `UPDATE offline_expenses
                 SET retry_count = ?, next_retry_at = ?, last_error = ?
                 WHERE client_id = ? AND user_id = ?`,
                [
                  nextRetry,
                  computeBackoffIso(nextRetry),
                  error?.message || 'Network unavailable',
                  item.clientId,
                  userId,
                ]
              );
            });
          }
          continue;
        }

        // Upload offline receipt if attached (best-effort; expense is already saved)
        const savedTx = data as { id: string };
        if (item.receiptUri && savedTx?.id) {
          try {
            const response = await fetch(item.receiptUri);
            const buffer = await response.arrayBuffer();
            const filePath = `${userId}/${savedTx.id}-${Date.now()}.jpg`;
            const { error: uploadErr } = await supabase.storage
              .from('documents')
              .upload(filePath, buffer, { contentType: 'image/jpeg', upsert: false });
            if (!uploadErr) {
              const { data: docData } = await supabase
                .from('documents')
                .insert({ user_id: userId, type: 'receipt', file_path: filePath })
                .select('id')
                .single();
              if (docData) {
                await supabase
                  .from('captures')
                  .update({ document_id: (docData as { id: string }).id })
                  .eq('transaction_id', savedTx.id)
                  .eq('user_id', userId);
              }
            }
          } catch {
            // Receipt upload failure must not re-queue an already synced transaction
          }
        }

        await deleteOfflineExpense(item.clientId, userId);
        synced++;
      } catch (err) {
        const nextRetry = item.retryCount + 1;
        await withQueueLock(async () => {
          const db = await getDb();
          await db.runAsync(
            `UPDATE offline_expenses
             SET retry_count = ?, next_retry_at = ?, last_error = ?
             WHERE client_id = ? AND user_id = ?`,
            [
              nextRetry,
              computeBackoffIso(nextRetry),
              err instanceof Error ? err.message : 'Network error',
              item.clientId,
              userId,
            ]
          );
        });
      }
    }

    const remainingList = await getOfflineQueue(userId, familyId);
    return { synced, failed, remaining: remainingList.length };
  })().finally(() => {
    activeFlushPromise = null;
  });

  return activeFlushPromise;
}
