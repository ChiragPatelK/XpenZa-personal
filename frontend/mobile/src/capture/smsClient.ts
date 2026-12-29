import * as SecureStore from 'expo-secure-store';
import { supabase } from '../lib/supabase';
import { hasSmsPermission, RawSmsMessage, readInboxSmsPageBatch } from './smsBridge';
import {
  computeSmsFingerprint,
  maskSensitiveSms,
  parseSmsMessage,
  SmsParseOutcome,
} from './smsParser';

const LAST_SYNC_KEY = 'xpenza_sms_last_sync_ms';
const CONTINUATION_CURSOR_KEY = 'xpenza_sms_continuation_v1';
const AUTO_SYNC_KEY = 'xpenza_sms_auto_sync_mode';
const DEV_TEST_KEY = 'xpenza_sms_dev_test_cfg';

export interface SmsContinuationState {
  upperBoundMs: number;
  sinceMs: number;
  beforeMs: number;
  beforeId: string;
}

export async function getSmsContinuationState(): Promise<SmsContinuationState | null> {
  try {
    const raw = await SecureStore.getItemAsync(CONTINUATION_CURSOR_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SmsContinuationState>;
    if (
      typeof parsed.upperBoundMs === 'number' &&
      typeof parsed.sinceMs === 'number' &&
      typeof parsed.beforeMs === 'number' &&
      typeof parsed.beforeId === 'string'
    ) {
      return parsed as SmsContinuationState;
    }
    return null;
  } catch {
    return null;
  }
}

export async function setSmsContinuationState(state: SmsContinuationState | null): Promise<void> {
  try {
    if (!state) {
      await SecureStore.deleteItemAsync(CONTINUATION_CURSOR_KEY);
    } else {
      await SecureStore.setItemAsync(CONTINUATION_CURSOR_KEY, JSON.stringify(state));
    }
  } catch {
    // ignore in non-native tests
  }
}

export type SmsAutoSyncMode = 'off' | 'on_app_open';

export interface SmsDevTestConfig {
  enabled: boolean;
  sendersText: string;
}

export interface SmsSkipDetail {
  id: string;
  sender: string;
  dateMs: number;
  reason: string;
  preview: string;
  canPromoteToPayment: boolean;
  rawMessage?: RawSmsMessage;
  extractedAmount?: number | null;
}

export interface SmsReviewItem {
  id: string;
  kind: 'needs_choice' | 'reversal_flagged' | 'flagged_uncertain';
  parsed: Extract<SmsParseOutcome, { kind: 'debit' | 'reversal' }>;
  rawPayee: string | null;
  categoryId: string;
  categoryName: string;
  candidateId?: string | null;
  candidateNote?: string | null;
  candidateOccurredAt?: string | null;
  transactionId?: string | null;
}

export interface SmsSyncSummary {
  totalRead: number;
  saved: number;
  transfers: number;
  flagged: number;
  duplicatesSkipped: number;
  ignoredOtpOrPromo: number;
  ignoredOther: number;
  pendingRetry: number;
  errors: string[];
  pendingMessages: RawSmsMessage[];
  skippedDetails: SmsSkipDetail[];
  reviewItems: SmsReviewItem[];
}

const VERIFIED_CORPORATE_ALIASES: [RegExp, string, string][] = [
  [/\b(?:eternal\s+limited|zomato\s+limited)\b/i, 'Zomato', 'Food'],
  [/\bbundl\s+technologies\b/i, 'Swiggy', 'Food'],
  [/\bani\s+technologies\b/i, 'Ola', 'Travel'],
  [/\bavenue\s+supermarts\b/i, 'DMart', 'Groceries'],
  [/\bsupermarket\s+grocery\b/i, 'BigBasket', 'Groceries'],
  [/\brailsbi/i, 'Indian Railways', 'Travel'],
  [/\bamzn/i, 'Amazon', 'Shopping'],
];

export async function getLastSmsSyncMs(): Promise<number | null> {
  try {
    const val = await SecureStore.getItemAsync(LAST_SYNC_KEY);
    if (!val) return null;
    const num = Number(val);
    return Number.isFinite(num) && num > 0 ? num : null;
  } catch {
    return null;
  }
}

export async function setLastSmsSyncMs(ms: number): Promise<void> {
  try {
    await SecureStore.setItemAsync(LAST_SYNC_KEY, String(Math.floor(ms)));
  } catch {
    // Ignore secure store errors in tests/non-native
  }
}

export async function getSmsAutoSyncMode(): Promise<SmsAutoSyncMode> {
  try {
    const val = await SecureStore.getItemAsync(AUTO_SYNC_KEY);
    return val === 'on_app_open' ? 'on_app_open' : 'off';
  } catch {
    return 'off';
  }
}

export async function setSmsAutoSyncMode(mode: SmsAutoSyncMode): Promise<void> {
  try {
    await SecureStore.setItemAsync(AUTO_SYNC_KEY, mode);
  } catch {
    // Ignore secure store errors in tests/non-native
  }
}

export async function getSmsDevTestConfig(): Promise<SmsDevTestConfig> {
  if (!__DEV__) return { enabled: false, sendersText: '' };
  try {
    const raw = await SecureStore.getItemAsync(DEV_TEST_KEY);
    if (!raw) return { enabled: false, sendersText: '' };
    const parsed = JSON.parse(raw) as Partial<SmsDevTestConfig>;
    return {
      enabled: Boolean(parsed.enabled),
      sendersText: typeof parsed.sendersText === 'string' ? parsed.sendersText : '',
    };
  } catch {
    return { enabled: false, sendersText: '' };
  }
}

export async function setSmsDevTestConfig(cfg: SmsDevTestConfig): Promise<void> {
  if (!__DEV__) return;
  try {
    await SecureStore.setItemAsync(
      DEV_TEST_KEY,
      JSON.stringify({ enabled: cfg.enabled, sendersText: cfg.sendersText })
    );
  } catch {
    // Ignore secure store errors in tests/non-native
  }
}

export function parseTestSenderList(sendersText: string): string[] {
  return sendersText
    .split(/[\n,;]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function makeClientUuid(): string {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = Math.floor(Math.random() * 16);
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function matchSavedVendorRule(
  payee: string | null,
  maskedSnippet: string,
  categories: { id: string; name: string }[],
  vendorRules: { match_text: string; category_id: string | null }[]
): { id: string; name: string; ruleText: string } | null {
  const lowerPayee = (payee ?? '').toLowerCase();
  const lowerSnippet = maskedSnippet.toLowerCase();

  for (const rule of vendorRules) {
    const needle = rule.match_text.trim().toLowerCase();
    if (!needle || !rule.category_id) continue;
    if ((lowerPayee && lowerPayee.includes(needle)) || lowerSnippet.includes(needle)) {
      const cat = categories.find((c) => c.id === rule.category_id);
      if (cat) {
        return { id: cat.id, name: cat.name, ruleText: rule.match_text };
      }
    }
  }
  return null;
}

function inferCategoryLocally(
  payee: string | null,
  maskedSnippet: string,
  isTransfer: boolean,
  categories: { id: string; name: string }[],
  vendorRules: { match_text: string; category_id: string | null }[]
): {
  id: string;
  name: string;
  matchedLocally: boolean;
  overriddenByRule: boolean;
  normalizedPayee: string | null;
} {
  const other = categories.find((c) => c.name.toLowerCase() === 'other') ?? categories[0];

  if (isTransfer) {
    const transferCat = categories.find((c) => c.name.toLowerCase() === 'other') ?? other;
    return {
      id: transferCat.id,
      name: transferCat.name,
      matchedLocally: true,
      overriddenByRule: false,
      normalizedPayee: payee,
    };
  }

  // 1. Saved family vendor_rules ALWAYS take precedence
  const ruleMatch = matchSavedVendorRule(payee, maskedSnippet, categories, vendorRules);
  if (ruleMatch) {
    return {
      id: ruleMatch.id,
      name: ruleMatch.name,
      matchedLocally: true,
      overriddenByRule: true,
      normalizedPayee: payee,
    };
  }

  // 2. Verified corporate aliases (e.g. ETERNAL LIMITED -> Zomato)
  const searchTarget = `${payee ?? ''} ${maskedSnippet}`;
  for (const [pat, aliasName, catName] of VERIFIED_CORPORATE_ALIASES) {
    if (pat.test(searchTarget)) {
      const cat = categories.find((c) => c.name.toLowerCase() === catName.toLowerCase());
      if (cat) {
        return {
          id: cat.id,
          name: cat.name,
          matchedLocally: true,
          overriddenByRule: false,
          normalizedPayee: aliasName,
        };
      }
    }
  }

  // 3. Built-in common Indian merchant keywords (matching 0003_seed_defaults.sql categories)
  const lowerPayee = (payee ?? '').toLowerCase();
  if (lowerPayee) {
    const keywordMap: [RegExp, string, string | null][] = [
      [/\bswiggy/i, 'Food', 'Swiggy'],
      [/\bzomato/i, 'Food', 'Zomato'],
      [/dominos|pizza|cafe|restaurant|bakery|tea|coffee/i, 'Food', null],
      [/\bzepto/i, 'Groceries', 'Zepto'],
      [/\bblinkit/i, 'Groceries', 'Blinkit'],
      [/instamart|bigbasket|dmart|reliance\s*fresh|grocer|supermarket/i, 'Groceries', null],
      [/petrol|diesel|fuel|hpcl|bpcl|iocl|shell/i, 'Fuel', null],
      [/\brailsbi|\birctc|rail(?:way)?/i, 'Travel', 'Indian Railways'],
      [/\buber/i, 'Travel', 'Uber'],
      [/\bola\b/i, 'Travel', 'Ola'],
      [/rapido|metro|flight|indigo|makemytrip/i, 'Travel', null],
      [/\b(?:amazon|amzn)/i, 'Shopping', 'Amazon'],
      [/flipkart|myntra|ajio|nykaa|meesho/i, 'Shopping', null],
      [/airtel|jio|vi|bsnl|bescom|tata\s*power|electricity|water|gas|broadband/i, 'Bills', null],
      [/apollo|pharma|medplus|1mg|hospital|clinic|doctor/i, 'Health', null],
    ];

    for (const [pat, catName, normalizedName] of keywordMap) {
      if (pat.test(lowerPayee)) {
        const cat = categories.find((c) => c.name.toLowerCase() === catName.toLowerCase());
        if (cat) {
          return {
            id: cat.id,
            name: cat.name,
            matchedLocally: true,
            overriddenByRule: false,
            normalizedPayee: normalizedName ?? payee,
          };
        }
      }
    }
  }

  return {
    id: other.id,
    name: other.name,
    matchedLocally: false,
    overriddenByRule: false,
    normalizedPayee: payee,
  };
}

interface SmsAiResponse {
  classification: 'expense' | 'transfer' | 'credit' | 'ignore';
  amount: number | null;
  vendor_name: string | null;
  category_name: string;
  payment_method: string | null;
  confidence: 'high' | 'low';
}

async function callParseSmsEdge(maskedSnippet: string): Promise<SmsAiResponse | null> {
  try {
    const { data, error } = await supabase.functions.invoke('parse-sms', {
      body: { maskedSms: maskedSnippet.slice(0, 480) },
    });
    if (error || !data?.result) return null;
    return data.result as SmsAiResponse;
  } catch {
    return null;
  }
}

async function inferCategoryWithMaskedTextAi(
  maskedSnippet: string,
  categories: { id: string; name: string }[]
): Promise<{ id: string; name: string; payee: string | null; confidence: 'high' | 'low' } | null> {
  const ai = await callParseSmsEdge(maskedSnippet);
  if (!ai) return null;
  const matched =
    categories.find((c) => c.name.toLowerCase() === String(ai.category_name || '').toLowerCase()) ??
    categories.find((c) => c.name.toLowerCase() === 'other') ??
    categories[0];
  return {
    id: matched.id,
    name: matched.name,
    payee: ai.vendor_name,
    confidence: ai.confidence,
  };
}

export async function processSmsBatch(params: {
  messages: RawSmsMessage[];
  categories: { id: string; name: string }[];
  vendorRules: { match_text: string; category_id: string | null }[];
  useAiFallback?: boolean;
  allowedTestSenders?: string[];
  userName?: string | null;
}): Promise<SmsSyncSummary> {
  const {
    messages,
    categories,
    vendorRules,
    useAiFallback = true,
    allowedTestSenders,
    userName,
  } = params;
  const devSenders = __DEV__ ? allowedTestSenders : undefined;

  const summary: SmsSyncSummary = {
    totalRead: messages.length,
    saved: 0,
    transfers: 0,
    flagged: 0,
    duplicatesSkipped: 0,
    ignoredOtpOrPromo: 0,
    ignoredOther: 0,
    pendingRetry: 0,
    errors: [],
    pendingMessages: [],
    skippedDetails: [],
    reviewItems: [],
  };

  const ordered = [...messages].sort((a, b) => a.dateMs - b.dateMs);

  for (let i = 0; i < ordered.length; i++) {
    const msg = ordered[i];
    const detailId = `${msg.id || i}:${msg.dateMs}`;
    const parsed = parseSmsMessage(msg, { allowedTestSenders: devSenders, userName });

    if (parsed.kind === 'ignored') {
      if (parsed.reason === 'otp' || parsed.reason === 'balance_or_promo') {
        summary.ignoredOtpOrPromo++;
      } else {
        summary.ignoredOther++;
      }
      const amtMatch = msg.body.match(/(?:rs\.?|inr|₹)\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)/i);
      const extractedAmt = amtMatch ? Number(amtMatch[1].replace(/,/g, '')) : null;
      const canPromote =
        parsed.reason !== 'otp' &&
        parsed.reason !== 'untrusted_sender' &&
        extractedAmt !== null &&
        Number.isFinite(extractedAmt) &&
        extractedAmt > 0;

      summary.skippedDetails.push({
        id: detailId,
        sender: parsed.sender,
        dateMs: parsed.dateMs,
        reason: parsed.reason,
        preview:
          parsed.reason === 'otp' || parsed.reason === 'untrusted_sender'
            ? `[${parsed.reason}]`
            : maskSensitiveSms(msg.body, userName).slice(0, 90),
        canPromoteToPayment: canPromote,
        rawMessage: canPromote ? msg : undefined,
        extractedAmount: canPromote ? extractedAmt : null,
      });
      continue;
    }

    if (parsed.kind === 'reversal') {
      const otherCat = categories.find((c) => c.name.toLowerCase() === 'other') ?? categories[0];
      const { data, error } = await supabase.rpc('save_sms_capture', {
        p_client_id: makeClientUuid(),
        p_amount: parsed.amount,
        p_category_id: otherCat.id,
        p_occurred_at: new Date(parsed.dateMs).toISOString(),
        p_payee: parsed.payee,
        p_payment_method: 'Bank',
        p_reference_no: parsed.referenceNo,
        p_sms_fingerprint: parsed.fingerprint,
        p_is_transfer: false,
        p_needs_review: true,
        p_is_reversal: true,
      });
      if (error || !data) {
        const errMsg = error?.message || 'Unknown error saving reversal SMS';
        summary.errors.push(errMsg);
        summary.skippedDetails.push({
          id: detailId,
          sender: parsed.sender,
          dateMs: parsed.dateMs,
          reason: 'error',
          preview: errMsg,
          canPromoteToPayment: false,
        });
        continue;
      }
      if (data.outcome === 'duplicate_sms') {
        summary.duplicatesSkipped++;
        summary.skippedDetails.push({
          id: detailId,
          sender: parsed.sender,
          dateMs: parsed.dateMs,
          reason: 'duplicate_sms',
          preview: `₹${parsed.amount} reversal already synced`,
          canPromoteToPayment: false,
        });
      } else if (data.outcome === 'reversal_flagged') {
        summary.flagged++;
        summary.reviewItems.push({
          id: parsed.fingerprint,
          kind: 'reversal_flagged',
          parsed,
          rawPayee: parsed.payee,
          categoryId: otherCat.id,
          categoryName: otherCat.name,
          candidateId: data.matched_transaction_id ?? null,
          candidateNote: data.matched_note ?? null,
          candidateOccurredAt: data.matched_occurred_at ?? null,
        });
      } else {
        summary.ignoredOther++;
        summary.skippedDetails.push({
          id: detailId,
          sender: parsed.sender,
          dateMs: parsed.dateMs,
          reason: String(data.outcome || 'reversal_skipped'),
          preview: `₹${parsed.amount} reversal (${data.outcome || 'skipped'})`,
          canPromoteToPayment: false,
        });
      }
      continue;
    }

    // Step 3 (Hybrid Pipeline): unrecognized bank SMS with an amount -> AI Edge Function
    if (parsed.kind === 'needs_ai') {
      if (!useAiFallback) {
        summary.pendingRetry++;
        summary.pendingMessages.push(msg);
        continue;
      }
      const aiRes = await callParseSmsEdge(parsed.maskedSnippet);
      if (!aiRes) {
        // Condition 3: AI failed or rate-limited -> keep pending for retry, NEVER mark ignored!
        summary.pendingRetry++;
        summary.pendingMessages.push(msg);
        continue;
      }

      if (aiRes.classification === 'credit' || aiRes.classification === 'ignore') {
        summary.ignoredOther++;
        summary.skippedDetails.push({
          id: detailId,
          sender: parsed.sender,
          dateMs: parsed.dateMs,
          reason: `ai_${aiRes.classification}`,
          preview: parsed.maskedSnippet.slice(0, 90),
          canPromoteToPayment: true,
          rawMessage: msg,
          extractedAmount: parsed.amount,
        });
        continue;
      }

      // Condition 2: Verify AI amount matches SMS amount; mismatch or low confidence -> flagged
      const amountMatches =
        aiRes.amount !== null && Math.abs(aiRes.amount - parsed.amount) <= 0.01;
      const isTransfer = aiRes.classification === 'transfer';
      const ruleOverride = matchSavedVendorRule(
        aiRes.vendor_name || parsed.payee,
        parsed.maskedSnippet,
        categories,
        vendorRules
      );
      const otherCat = categories.find((c) => c.name.toLowerCase() === 'other') ?? categories[0];
      const aiCat =
        categories.find(
          (c) => c.name.toLowerCase() === String(aiRes.category_name || '').toLowerCase()
        ) ?? otherCat;
      const finalCat = ruleOverride
        ? { id: ruleOverride.id, name: ruleOverride.name }
        : aiCat;
      const finalPayee = aiRes.vendor_name || parsed.payee;
      const lowConf =
        !amountMatches ||
        aiRes.confidence === 'low' ||
        (!isTransfer && finalCat.name.toLowerCase() === 'other');

      const { data, error } = await supabase.rpc('save_sms_capture', {
        p_client_id: makeClientUuid(),
        p_amount: parsed.amount,
        p_category_id: finalCat.id,
        p_occurred_at: new Date(parsed.dateMs).toISOString(),
        p_payee: finalPayee,
        p_payment_method: aiRes.payment_method || parsed.paymentMethod,
        p_reference_no: parsed.referenceNo,
        p_sms_fingerprint: parsed.fingerprint,
        p_is_transfer: isTransfer,
        p_needs_review: lowConf,
        p_is_reversal: false,
      });

      if (error || !data) {
        const errMsg = error?.message || 'Unknown error saving AI SMS';
        summary.errors.push(errMsg);
        summary.skippedDetails.push({
          id: detailId,
          sender: parsed.sender,
          dateMs: parsed.dateMs,
          reason: 'error',
          preview: errMsg,
          canPromoteToPayment: false,
        });
        continue;
      }

      const debitShape: Extract<SmsParseOutcome, { kind: 'debit' }> = {
        kind: 'debit',
        sender: parsed.sender,
        dateMs: parsed.dateMs,
        amount: parsed.amount,
        payee: finalPayee,
        paymentMethod: parsed.paymentMethod,
        referenceNo: parsed.referenceNo,
        isTransfer,
        needsReview: lowConf,
        confidence: lowConf ? 'low' : 'high',
        maskedSnippet: parsed.maskedSnippet,
        fingerprint: parsed.fingerprint,
      };

      if (data.outcome === 'duplicate' || data.outcome === 'duplicate_sms') {
        summary.duplicatesSkipped++;
        summary.skippedDetails.push({
          id: detailId,
          sender: parsed.sender,
          dateMs: parsed.dateMs,
          reason: data.outcome === 'duplicate_sms' ? 'duplicate_sms' : 'duplicate_ref',
          preview: `₹${parsed.amount} ${finalPayee || ''}`.trim(),
          canPromoteToPayment: false,
        });
      } else if (data.outcome === 'needs_choice') {
        summary.flagged++;
        summary.reviewItems.push({
          id: parsed.fingerprint,
          kind: 'needs_choice',
          parsed: debitShape,
          rawPayee: parsed.payee,
          categoryId: finalCat.id,
          categoryName: finalCat.name,
          candidateId: data.candidate_id ?? null,
          candidateNote: data.candidate_note ?? null,
          candidateOccurredAt: data.candidate_occurred_at ?? null,
        });
      } else if (data.outcome === 'flagged') {
        summary.flagged++;
        summary.reviewItems.push({
          id: parsed.fingerprint,
          kind: 'flagged_uncertain',
          parsed: debitShape,
          rawPayee: parsed.payee,
          categoryId: finalCat.id,
          categoryName: finalCat.name,
          transactionId: data.transaction_id ?? null,
        });
      } else if (isTransfer) {
        summary.transfers++;
      } else {
        summary.saved++;
      }
      continue;
    }

    // Standard local debit SMS
    const rawPayee = parsed.payee;
    let cat = inferCategoryLocally(
      rawPayee,
      parsed.maskedSnippet,
      parsed.isTransfer,
      categories,
      vendorRules
    );
    let finalPayee = cat.normalizedPayee;
    let resolvedByAi = false;

    if (!cat.matchedLocally && !parsed.isTransfer && useAiFallback) {
      const aiGuess = await inferCategoryWithMaskedTextAi(parsed.maskedSnippet, categories);
      if (aiGuess) {
        if (aiGuess.payee) {
          finalPayee = aiGuess.payee;
        }
        const isOther = aiGuess.name.toLowerCase() === 'other';
        cat = {
          id: aiGuess.id,
          name: aiGuess.name,
          matchedLocally: !isOther,
          overriddenByRule: false,
          normalizedPayee: finalPayee,
        };
        resolvedByAi = !isOther && Boolean(finalPayee) && aiGuess.confidence === 'high';
      }
    }

    const isUnknownOrUncertain =
      parsed.needsReview ||
      (!parsed.isTransfer &&
        (!cat.matchedLocally || cat.name.toLowerCase() === 'other' || !finalPayee) &&
        !resolvedByAi);

    const { data, error } = await supabase.rpc('save_sms_capture', {
      p_client_id: makeClientUuid(),
      p_amount: parsed.amount,
      p_category_id: cat.id,
      p_occurred_at: new Date(parsed.dateMs).toISOString(),
      p_payee: finalPayee,
      p_payment_method: parsed.paymentMethod,
      p_reference_no: parsed.referenceNo,
      p_sms_fingerprint: parsed.fingerprint,
      p_is_transfer: parsed.isTransfer,
      p_needs_review: isUnknownOrUncertain,
      p_is_reversal: false,
    });

    if (error || !data) {
      const errMsg = error?.message || 'Unknown error saving SMS expense';
      summary.errors.push(errMsg);
      summary.skippedDetails.push({
        id: detailId,
        sender: parsed.sender,
        dateMs: parsed.dateMs,
        reason: 'error',
        preview: errMsg,
        canPromoteToPayment: false,
      });
      continue;
    }

    if (data.outcome === 'duplicate' || data.outcome === 'duplicate_sms') {
      summary.duplicatesSkipped++;
      summary.skippedDetails.push({
        id: detailId,
        sender: parsed.sender,
        dateMs: parsed.dateMs,
        reason: data.outcome === 'duplicate_sms' ? 'duplicate_sms' : 'duplicate_ref',
        preview: `₹${parsed.amount} ${finalPayee || ''} (${
          data.outcome === 'duplicate_sms' ? 'already synced SMS' : `same ref ${parsed.referenceNo}`
        })`.trim(),
        canPromoteToPayment: false,
      });
    } else if (data.outcome === 'needs_choice') {
      summary.flagged++;
      summary.reviewItems.push({
        id: parsed.fingerprint,
        kind: 'needs_choice',
        parsed: { ...parsed, payee: finalPayee },
        rawPayee,
        categoryId: cat.id,
        categoryName: cat.name,
        candidateId: data.candidate_id ?? null,
        candidateNote: data.candidate_note ?? null,
        candidateOccurredAt: data.candidate_occurred_at ?? null,
      });
    } else if (data.outcome === 'flagged') {
      summary.flagged++;
      summary.reviewItems.push({
        id: parsed.fingerprint,
        kind: 'flagged_uncertain',
        parsed: { ...parsed, payee: finalPayee },
        rawPayee,
        categoryId: cat.id,
        categoryName: cat.name,
        transactionId: data.transaction_id ?? null,
      });
    } else if (parsed.isTransfer) {
      summary.transfers++;
    } else {
      summary.saved++;
    }
  }

  return summary;
}

export async function shouldRunForegroundAutoSync(): Promise<boolean> {
  const [mode, lastSyncMs] = await Promise.all([getSmsAutoSyncMode(), getLastSmsSyncMs()]);
  return mode !== 'off' && lastSyncMs !== null;
}

let activeSmsSyncPromise: Promise<SmsSyncSummary | null> | null = null;

export async function runSmsSync(params: {
  lookbackDays?: number;
  forceRescan7Days?: boolean;
  rescanDays?: number;
  categories: { id: string; name: string }[];
  vendorRules: { match_text: string; category_id: string | null }[];
  userName?: string | null;
}): Promise<SmsSyncSummary | null> {
  if (activeSmsSyncPromise) {
    return activeSmsSyncPromise;
  }

  activeSmsSyncPromise = (async () => {
    const granted = await hasSmsPermission();
    if (!granted || params.categories.length === 0) return null;

    const now = Date.now();
    const lastSyncMs = await getLastSmsSyncMs();
    const savedContinuation = await getSmsContinuationState();
    const explicitRescanDays =
      typeof params.rescanDays === 'number' && params.rescanDays > 0
        ? params.rescanDays
        : params.forceRescan7Days
          ? 7
          : null;

    const isResuming = savedContinuation !== null && explicitRescanDays === null;
    const upperBoundMs = isResuming ? savedContinuation.upperBoundMs : now;
    const sinceMs = isResuming
      ? savedContinuation.sinceMs
      : explicitRescanDays !== null
        ? now - explicitRescanDays * 24 * 60 * 60 * 1000
        : lastSyncMs !== null
          ? Math.max(0, lastSyncMs - 5 * 60 * 1000)
          : now - (params.lookbackDays ?? 7) * 24 * 60 * 60 * 1000;

    const devCfg = await getSmsDevTestConfig();
    const allowedTestSenders =
      __DEV__ && devCfg.enabled ? parseTestSenderList(devCfg.sendersText) : undefined;

    const batch = await readInboxSmsPageBatch(sinceMs, {
      beforeMs: isResuming ? savedContinuation.beforeMs : upperBoundMs,
      beforeId: isResuming ? savedContinuation.beforeId : '',
      pageSize: 500,
      maxMessages: 5000,
    });

    const result = await processSmsBatch({
      messages: batch.messages,
      categories: params.categories,
      vendorRules: params.vendorRules,
      useAiFallback: true,
      allowedTestSenders,
      userName: params.userName,
    });

    const cleanBatch = result.errors.length === 0 && result.pendingRetry === 0;
    if (cleanBatch && batch.hasMore && batch.nextCursor) {
      await setSmsContinuationState({
        upperBoundMs,
        sinceMs,
        beforeMs: batch.nextCursor.beforeMs,
        beforeId: batch.nextCursor.beforeId,
      });
    } else if (cleanBatch && !batch.hasMore) {
      await setSmsContinuationState(null);
      await setLastSmsSyncMs(upperBoundMs);
    }
    return result;
  })();

  try {
    return await activeSmsSyncPromise;
  } finally {
    activeSmsSyncPromise = null;
  }
}

export async function promoteIgnoredSmsToPayment(params: {
  detail: SmsSkipDetail;
  categories: { id: string; name: string }[];
}): Promise<{ ok: boolean; transactionId?: string | null; error?: string }> {
  const { detail, categories } = params;
  if (!detail.rawMessage || !detail.extractedAmount) {
    return { ok: false, error: 'Cannot promote SMS without an extracted amount' };
  }
  const otherCat = categories.find((c) => c.name.toLowerCase() === 'other') ?? categories[0];
  const fp = computeSmsFingerprint(
    detail.rawMessage.address,
    detail.rawMessage.dateMs,
    detail.rawMessage.body
  );
  const { data, error } = await supabase.rpc('save_sms_capture', {
    p_client_id: makeClientUuid(),
    p_amount: detail.extractedAmount,
    p_category_id: otherCat.id,
    p_occurred_at: new Date(detail.rawMessage.dateMs).toISOString(),
    p_payee: null,
    p_payment_method: 'Bank',
    p_reference_no: null,
    p_sms_fingerprint: fp,
    p_is_transfer: false,
    p_needs_review: true,
    p_is_reversal: false,
  });
  if (error || !data) {
    return { ok: false, error: error?.message || 'Failed to save payment' };
  }
  return { ok: true, transactionId: data.transaction_id ?? null };
}

export async function resolveSmsReviewItem(params: {
  item: SmsReviewItem;
  resolution: 'merge' | 'keep_both' | 'ack_reversal';
}): Promise<{ ok: boolean; error?: string }> {
  const { item, resolution } = params;
  const { parsed } = item;
  const { data, error } = await supabase.rpc('save_sms_capture', {
    p_client_id: makeClientUuid(),
    p_amount: parsed.amount,
    p_category_id: item.categoryId,
    p_occurred_at: new Date(parsed.dateMs).toISOString(),
    p_payee: parsed.payee,
    p_payment_method: parsed.kind === 'debit' ? parsed.paymentMethod : 'Bank',
    p_reference_no: parsed.referenceNo,
    p_sms_fingerprint: parsed.fingerprint,
    p_is_transfer: parsed.kind === 'debit' ? parsed.isTransfer : false,
    p_needs_review: false,
    p_is_reversal: parsed.kind === 'reversal',
    p_resolution: resolution,
    p_merge_target_id: resolution === 'merge' ? item.candidateId ?? null : null,
  });
  if (error || !data) {
    return { ok: false, error: error?.message || 'Failed to resolve item' };
  }
  return { ok: true };
}
