import { generateClientUuid, amountNumberToPaise } from '../expenses/money';
import { supabase } from '../lib/supabase';
import type { Category, Vendor, VendorRule } from '../types/database';
import {
  ParsedExpenseDraft,
  applyDayOffsetIstIso,
  parseTextLocally,
  resolveVendorAndCategory,
} from './textParser';

const EDGE_TIMEOUT_MS = 26_000;

interface EdgeDraft {
  amount: number | null;
  day_offset: number;
  vendor_name: string | null;
  category_name: string;
  payment_method: string | null;
  note: string;
  confidence: 'high' | 'low';
}

export interface ParseTextResponse {
  drafts: ParsedExpenseDraft[];
  usedFallback: boolean;
  warning: string | null;
}

export async function parseExpenseText(params: {
  sentence: string;
  vendorRules: VendorRule[];
  vendors: Vendor[];
  categories: Category[];
}): Promise<ParseTextResponse> {
  const { sentence, vendorRules, vendors, categories } = params;
  const trimmed = sentence.trim();
  if (!trimmed) {
    return { drafts: [], usedFallback: false, warning: 'Enter a sentence first.' };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), EDGE_TIMEOUT_MS);

  try {
    const { data: sessionData } = await supabase.auth.getSession();
    const token = sessionData.session?.access_token;
    const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL ?? '';
    const supabaseAnonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? '';

    if (!token || !supabaseUrl || !supabaseAnonKey) {
      return {
        drafts: parseTextLocally({ sentence: trimmed, vendorRules, vendors, categories }),
        usedFallback: true,
        warning: 'Using offline parser (sign in or check Supabase config for AI).',
      };
    }

    const res = await fetch(`${supabaseUrl}/functions/v1/parse-expense-text`, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
        apikey: supabaseAnonKey,
      },
      body: JSON.stringify({ sentence: trimmed }),
    });

    if (res.status === 429) {
      return {
        drafts: parseTextLocally({ sentence: trimmed, vendorRules, vendors, categories }),
        usedFallback: true,
        warning: 'AI rate limit reached — parsed locally. Review drafts before saving.',
      };
    }

    if (!res.ok) {
      let detail = '';
      try {
        const errJson = (await res.json()) as { detail?: string; geminiStatus?: number };
        if (errJson.detail) detail = ` (${errJson.geminiStatus ?? res.status}: ${errJson.detail})`;
      } catch {
        // ignore
      }
      return {
        drafts: parseTextLocally({ sentence: trimmed, vendorRules, vendors, categories }),
        usedFallback: true,
        warning: `AI unavailable${detail} — parsed locally. Review drafts before saving.`,
      };
    }

    const json = (await res.json()) as { drafts?: EdgeDraft[] };
    if (!Array.isArray(json.drafts) || json.drafts.length === 0) {
      return {
        drafts: parseTextLocally({ sentence: trimmed, vendorRules, vendors, categories }),
        usedFallback: true,
        warning: 'AI returned no drafts — parsed locally.',
      };
    }

    const now = new Date();
    const resolvedDrafts: ParsedExpenseDraft[] = json.drafts.map((d) => {
      const resolved = resolveVendorAndCategory({
        text: `${d.note} ${d.vendor_name ?? ''}`,
        vendorName: d.vendor_name,
        aiCategoryName: d.category_name,
        vendorRules,
        vendors,
        categories,
      });

      const amountPaise =
        typeof d.amount === 'number' && d.amount > 0 ? amountNumberToPaise(d.amount) : null;

      return {
        clientId: generateClientUuid(),
        amountPaise,
        dayOffset: d.day_offset ?? 0,
        occurredAtIso: applyDayOffsetIstIso(d.day_offset ?? 0, now),
        vendorId: resolved.vendorId,
        vendorName: resolved.vendorName,
        categoryId: resolved.categoryId,
        categoryName: resolved.categoryName,
        paymentMethod: d.payment_method ?? null,
        note: d.note || trimmed,
        confidence:
          amountPaise === null || resolved.source === 'fallback' ? 'low' : d.confidence,
        source: resolved.source,
        matchKey: resolved.matchKey,
      };
    });

    return { drafts: resolvedDrafts, usedFallback: false, warning: null };
  } catch (err) {
    const isTimeout = err instanceof DOMException && err.name === 'AbortError';
    return {
      drafts: parseTextLocally({ sentence: trimmed, vendorRules, vendors, categories }),
      usedFallback: true,
      warning: isTimeout
        ? 'AI timed out — parsed locally. Your text is preserved.'
        : 'Offline or AI error — parsed locally. Your text is preserved.',
    };
  } finally {
    clearTimeout(timer);
  }
}
