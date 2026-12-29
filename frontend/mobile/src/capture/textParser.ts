import { generateClientUuid, parseAmountToPaise } from '../expenses/money';
import type { Category, Vendor, VendorRule } from '../types/database';

export type ResolutionSource = 'family_rule' | 'known_vendor' | 'ai' | 'fallback';

export interface ParsedExpenseDraft {
  clientId: string;
  amountPaise: number | null;
  dayOffset: number;
  occurredAtIso: string;
  vendorId: string | null;
  vendorName: string | null;
  categoryId: string;
  categoryName: string;
  paymentMethod: string | null;
  note: string;
  confidence: 'high' | 'low';
  source: ResolutionSource;
  matchKey: string | null;
}

const KEYWORD_CATEGORY_MAP: [RegExp, string][] = [
  [/\b(petrol|diesel|fuel|cng)\b|पेट्रोल|डीजल/i, 'Fuel'],
  [/\b(chai|coffee|tea|lunch|dinner|breakfast|nashta|biryani|pizza|burger|samosa|khana|restaurant|cafe|zomato|swiggy)\b|चाय|कॉफी|नाश्ता|खाना/i, 'Food'],
  [/\b(milk|doodh|sabzi|sabji|vegetable|fruits|grocery|groceries|kirana|atta|rice|dal|bread|eggs|blinkit|zepto|bigbasket|dmart)\b|दूध|सब्जी|सब्ज़ी|किराना|राशन/i, 'Groceries'],
  [/\b(metro|bus|train|auto|rickshaw|cab|taxi|uber|ola|flight|ticket|irctc|toll|parking)\b|मेट्रो|ऑटो|टिकट|किराया/i, 'Travel'],
  [/\b(electricity|bijli|water|pani|wifi|internet|broadband|recharge|mobile|jio|airtel|gas|cylinder|rent|bill)\b|बिजली|बिल|रिचार्ज|किराया/i, 'Bills'],
  [/\b(medicine|dawai|pharmacy|doctor|clinic|hospital|apollo|health|checkup)\b|दवाई|दवा|डॉक्टर|अस्पताल/i, 'Health'],
  [/\b(shirt|jeans|shoes|clothes|cloth|kapde|saree|kurta|myntra)\b|कपड़े|जूते/i, 'Clothing'],
  [/\b(school|college|tuition|books|book|notebook|pen|course|exam|fees)\b|किताब|स्कूल|फीस/i, 'Education'],
  [/\b(movie|cinema|netflix|spotify|game|bookmyshow|concert)\b|मूवी|सिनेमा/i, 'Entertainment'],
  [/\b(detergent|soap|broom|cleaning|maid|household|furniture|repair)\b|सफाई|बर्तन/i, 'Household'],
  [/\b(amazon|flipkart|shopping|gift)\b|शॉपिंग|गिफ्ट/i, 'Shopping'],
];

export function applyDayOffsetIstIso(dayOffset: number, now: Date = new Date()): string {
  const safeOffset = Math.min(0, Math.max(-30, Math.trunc(dayOffset)));
  const target = new Date(now.getTime() + safeOffset * 24 * 60 * 60 * 1000);
  return target.toISOString();
}

export function detectDayOffset(text: string): number {
  if (/(?:^|\s)(kal|yesterday|कल)(?:\s|$|[.,!?])/i.test(text)) {
    return -1;
  }
  return 0;
}

export function resolveVendorAndCategory(params: {
  text: string;
  vendorName?: string | null;
  aiCategoryName?: string | null;
  vendorRules: VendorRule[];
  vendors: Vendor[];
  categories: Category[];
}): {
  vendorId: string | null;
  vendorName: string | null;
  categoryId: string;
  categoryName: string;
  source: ResolutionSource;
  matchKey: string | null;
} {
  const { text, vendorName, aiCategoryName, vendorRules, vendors, categories } = params;
  const lowerText = text.toLowerCase();
  const lowerVendor = (vendorName ?? '').trim().toLowerCase();

  const catById = new Map(categories.map((c) => [c.id, c]));
  const catByName = new Map(categories.map((c) => [c.name.toLowerCase(), c]));
  const fallbackCat = catByName.get('other') ?? categories[0];

  // 1. User-saved family rule first
  for (const rule of vendorRules) {
    const m = rule.match_text.trim().toLowerCase();
    if (!m) continue;
    if (lowerText.includes(m) || (lowerVendor && lowerVendor.includes(m))) {
      const cat = catById.get(rule.category_id) ?? fallbackCat;
      return {
        vendorId: rule.vendor_id,
        vendorName: vendorName?.trim() || rule.match_text,
        categoryId: cat.id,
        categoryName: cat.name,
        source: 'family_rule',
        matchKey: m,
      };
    }
  }

  // 2. Known vendor alias
  for (const v of vendors) {
    const vn = v.name.toLowerCase();
    if (lowerText.includes(vn) || (lowerVendor && lowerVendor === vn)) {
      const cat = (v.default_category_id ? catById.get(v.default_category_id) : undefined) ?? fallbackCat;
      return {
        vendorId: v.id,
        vendorName: v.name,
        categoryId: cat.id,
        categoryName: cat.name,
        source: 'known_vendor',
        matchKey: vn,
      };
    }
  }

  // 3. AI guess (or keyword match)
  if (aiCategoryName) {
    const aiCat = catByName.get(aiCategoryName.trim().toLowerCase());
    if (aiCat && aiCat.name.toLowerCase() !== 'other') {
      return {
        vendorId: null,
        vendorName: vendorName?.trim() || null,
        categoryId: aiCat.id,
        categoryName: aiCat.name,
        source: 'ai',
        matchKey: vendorName?.trim().toLowerCase() || null,
      };
    }
  }

  // 4. Fallback ("Other" / Uncategorised)
  return {
    vendorId: null,
    vendorName: vendorName?.trim() || null,
    categoryId: fallbackCat.id,
    categoryName: fallbackCat.name,
    source: 'fallback',
    matchKey: vendorName?.trim().toLowerCase() || null,
  };
}

export function parseTextLocally(params: {
  sentence: string;
  vendorRules: VendorRule[];
  vendors: Vendor[];
  categories: Category[];
  now?: Date;
}): ParsedExpenseDraft[] {
  const { sentence, vendorRules, vendors, categories, now = new Date() } = params;
  const trimmed = sentence.trim();
  if (!trimmed) return [];

  const sentenceOffset = detectDayOffset(trimmed);

  // Split multi-expense clauses on aur / and / , / ; / और / &
  const rawClauses = trimmed
    .split(/\s*(?:,|;|\band\b|\baur\b|&|और)\s*/i)
    .map((c) => c.trim())
    .filter(Boolean);

  const clauses = rawClauses.length > 0 ? rawClauses : [trimmed];

  return clauses.map((clause) => {
    const clauseOffset = detectDayOffset(clause);
    const dayOffset = clauseOffset !== 0 ? clauseOffset : sentenceOffset;

    const amountMatch = clause.match(/(?:₹|rs\.?|inr)?\s*(\d[\d,]*(?:\.\d{1,2})?)/i);
    const amountPaise = amountMatch?.[1] ? parseAmountToPaise(amountMatch[1]) : null;

    let guessedCategory: string | null = null;
    for (const [pattern, catName] of KEYWORD_CATEGORY_MAP) {
      if (pattern.test(clause)) {
        guessedCategory = catName;
        break;
      }
    }

    const resolved = resolveVendorAndCategory({
      text: clause,
      vendorName: null,
      aiCategoryName: guessedCategory,
      vendorRules,
      vendors,
      categories,
    });

    const isLowConfidence = amountPaise === null || resolved.source === 'fallback';

    return {
      clientId: generateClientUuid(),
      amountPaise,
      dayOffset,
      occurredAtIso: applyDayOffsetIstIso(dayOffset, now),
      vendorId: resolved.vendorId,
      vendorName: resolved.vendorName,
      categoryId: resolved.categoryId,
      categoryName: resolved.categoryName,
      paymentMethod: /\b(upi|gpay|phonepe|paytm)\b/i.test(clause)
        ? 'UPI'
        : /\b(card|credit|debit)\b/i.test(clause)
          ? 'Card'
          : /\bcash\b|नकद/i.test(clause)
            ? 'Cash'
            : null,
      note: clause.slice(0, 120),
      confidence: isLowConfidence ? 'low' : 'high',
      source: resolved.source,
      matchKey: resolved.matchKey,
    };
  });
}
