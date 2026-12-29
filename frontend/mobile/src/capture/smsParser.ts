export type SmsIgnoreReason =
  | 'untrusted_sender'
  | 'otp'
  | 'failed_or_request'
  | 'credit'
  | 'balance_or_promo'
  | 'non_payment'
  | 'missing_amount';

export type SmsParseOutcome =
  | {
      kind: 'ignored';
      reason: SmsIgnoreReason;
      sender: string;
      dateMs: number;
    }
  | {
      kind: 'reversal';
      sender: string;
      dateMs: number;
      amount: number;
      referenceNo: string | null;
      payee: string | null;
      maskedSnippet: string;
      fingerprint: string;
    }
  | {
      kind: 'needs_ai';
      sender: string;
      dateMs: number;
      amount: number;
      payee: string | null;
      paymentMethod: 'UPI' | 'Card' | 'Bank';
      referenceNo: string | null;
      maskedSnippet: string;
      fingerprint: string;
    }
  | {
      kind: 'debit';
      sender: string;
      dateMs: number;
      amount: number;
      payee: string | null;
      paymentMethod: 'UPI' | 'Card' | 'Bank';
      referenceNo: string | null;
      isTransfer: boolean;
      needsReview: boolean;
      confidence: 'high' | 'low';
      maskedSnippet: string;
      fingerprint: string;
    };

const TRUSTED_SENDER_TOKENS = [
  'HDFC',
  'ICICI',
  'SBI',
  'AXIS',
  'KOTAK',
  'INDUS',
  'YESB',
  'PNB',
  'BOB',
  'CANARA',
  'CANBNK',
  'UNION',
  'IDFC',
  'RBL',
  'FED',
  'SCB',
  'CITI',
  'HSBC',
  'AMEX',
  'PAYTM',
  'PHONEP',
  'GPAY',
  'BHIM',
  'AMAZON',
  'AMZPAY',
  'CRED',
  'SLICE',
  'ONECAR',
  'JUPIT',
  'MOBIKW',
  'FREECH',
  'AIRTEL',
  'JIOPAY',
  'BAJAJ',
  'AUFB',
  'BANDHN',
  'DBS',
  'FIAPP',
  'NIYOX',
  'UPI',
];

/**
 * Only trust Indian DLT/TRAI bank & payment sender IDs (e.g., AD-HDFCBK, VM-SBIINB, BP-PAYTM).
 * Personal 10-digit numbers (+9198...) and unknown/promo senders return false.
 * Dev-only allowlist is strictly gated behind __DEV__.
 */
export function isTrustedBankOrPaymentSender(
  address: string,
  allowedTestSenders?: string[]
): boolean {
  const clean = address.trim().toUpperCase();
  if (!clean) return false;

  const digitsOnly = clean.replace(/[^0-9]/g, '');

  if (
    typeof __DEV__ !== 'undefined' &&
    __DEV__ &&
    allowedTestSenders &&
    allowedTestSenders.length > 0
  ) {
    const matchedTest = allowedTestSenders.some((raw) => {
      const t = raw.trim().toUpperCase();
      if (!t) return false;
      if (t === clean) return true;
      const tDigits = t.replace(/[^0-9]/g, '');
      return (
        tDigits.length >= 7 &&
        digitsOnly.length >= 7 &&
        (digitsOnly === tDigits || digitsOnly.slice(-10) === tDigits.slice(-10))
      );
    });
    if (matchedTest) return true;
  }

  // Reject phone numbers (7+ digits, optional + or spaces/hyphens)
  if (digitsOnly.length >= 7) return false;

  // Match DLT format: 2-letter prefix + '-' + sender code (+ optional -S/-T/-P)
  const dltMatch = clean.match(/^[A-Z]{2}-([A-Z0-9]{3,12})(?:-[A-Z])?$/);
  const code = dltMatch ? dltMatch[1] : clean;

  return TRUSTED_SENDER_TOKENS.some((tok) => code.includes(tok));
}

/**
 * Strictly mask PII before sending any SMS snippet to AI:
 * account/card numbers, 10-digit phone numbers, emails, personal UPI handles,
 * 6+ digit IDs, and the user's own name (while keeping merchant names).
 */
export function maskSensitiveSms(body: string, userName?: string | null): string {
  let out = body
    .replace(/\b(?:a\/c|acct?|account|card)\s*(?:no\.?|ending|xx+|\*+)?\s*[x*]*\d{2,16}\b/gi, 'A/c XX****')
    .replace(/\b[x*]{2,}\d{2,6}\b/gi, 'XX****')
    .replace(/(?:\+91[\s-]?)?\b[6-9]\d{9}\b/g, '[PHONE]')
    .replace(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, '[EMAIL]')
    .replace(/\b([A-Za-z0-9._-]+)@([A-Za-z]{2,15})\b/g, (_full, local: string, handle: string) => {
      const lowerLocal = local.toLowerCase();
      const lowerHandle = handle.toLowerCase();
      const isPhoneOrNumeric = /^\+?\d{6,}$/.test(lowerLocal) || /^(?:\+?91)?[6-9]\d{9}$/.test(lowerLocal);
      const isPersonalHandle = /^(?:ok[a-z]+|ybl|ibl|axl)$/.test(lowerHandle) && /^[a-z]+\d{1,4}$/.test(lowerLocal);
      if (isPhoneOrNumeric || isPersonalHandle) {
        return '[UPI]';
      }
      const merchantPrefix = local.replace(/(?:\.[A-Za-z0-9.]+|[0-9]{2,}[A-Za-z0-9.]*)$/g, '');
      return `${merchantPrefix || local}@upi`;
    })
    .replace(/\b\d{6,18}\b/g, '******');

  if (userName && userName.trim()) {
    const tokens = userName
      .trim()
      .split(/\s+/)
      .map((t) => t.replace(/[^A-Za-z]/g, ''))
      .filter((t) => t.length >= 3);
    for (const tok of tokens) {
      const escaped = tok.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      out = out.replace(new RegExp(`\\b${escaped}\\b`, 'gi'), '[NAME]');
    }
  }

  return out.replace(/\s+/g, ' ').trim().slice(0, 480);
}

export function computeSmsFingerprint(sender: string, dateMs: number, body: string): string {
  const sec = Math.floor(dateMs / 1000);
  const norm = `${sender.trim().toUpperCase()}|${sec}|${body.replace(/\s+/g, ' ').trim()}`;
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < norm.length; i++) {
    const c = norm.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= c + i;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  const hex = `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
  return `sms:${hex}`;
}

function extractAmount(body: string): number | null {
  const match = body.match(/(?:rs\.?|inr|₹)\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)/i);
  if (!match) return null;
  const num = Number(match[1].replace(/,/g, ''));
  if (!Number.isFinite(num) || num <= 0) return null;
  return Math.round(num * 100) / 100;
}

function extractReference(body: string): string | null {
  const patterns = [
    /\b(?:utr|rrn|upi\s*ref(?:\s*no)?|ref(?:\s*no)?|txn\s*(?:id|no)|id)[:.\s#-]*([a-z0-9]{6,24})\b/i,
    /\binfo[-:\s]+upi\/([0-9]{6,24})\//i,
    /\/([0-9]{12})\//,
  ];
  for (const pat of patterns) {
    const m = body.match(pat);
    if (m?.[1]) return m[1].toUpperCase();
  }
  return null;
}

function extractPayee(body: string): string | null {
  const patterns = [
    // to VPA <id> (<PAYEE>)
    /\bto\s+vpa\s+[A-Za-z0-9._-]+@[A-Za-z0-9]+\s*\(([^)]{1,40})\)/i,
    // Info-UPI/<ref>/<PAYEE> or Info: UPI/<ref>/<PAYEE>
    /\binfo[-:\s]+upi\/[a-z0-9]+\/([A-Za-z0-9][A-Za-z0-9 .&@_-]{1,40}?)(?=\s+(?:on|ref|utr|avl|bal)\b|[.;,\n]|$)/i,
    // ICICI: ; <PAYEE> credited
    /;\s*([A-Za-z0-9][A-Za-z0-9 .&@_-]{1,40}?)\s+credited\b/i,
    // Cr. to <PAYEE> (e.g. BOB "Dr. from A/C ... Cr. to Swiggy")
    /\bcr\.?\s+to\s+([A-Za-z0-9][A-Za-z0-9 .&@_-]{1,40}?)(?=\s+(?:on|via|ref|utr|avl|bal|not|if)\b|[.;,\n]|$)/i,
    // trf to <PAYEE>
    /\btrf\s+to\s+([A-Za-z0-9][A-Za-z0-9 .&@_-]{1,40}?)(?=\s+(?:on|via|ref|utr|avl|bal|not|if)\b|[.;,\n]|$)/i,
    // at/to/towards <PAYEE>
    /\b(?:at|to|towards)\s+([A-Za-z0-9][A-Za-z0-9 .&@_-]{1,40}?)(?=\s+(?:on|via|ref|utr|avl|bal|not|if|using|for)\b|[.;,\n]|$)/i,
    // vpa <id>
    /\bvpa\s+([A-Za-z0-9._-]+@[A-Za-z0-9]+)/i,
    // info: <PAYEE>
    /\binfo[:\s]+([A-Za-z0-9][A-Za-z0-9 .&@_-]{1,40}?)(?=\s+(?:on|ref|avl|bal)\b|[.;,\n]|$)/i,
  ];
  for (const pat of patterns) {
    const m = body.match(pat);
    if (m?.[1]) {
      const cleaned = m[1]
        .replace(/^(?:merchant|vpa)\s+/i, '')
        .replace(/\s+/g, ' ')
        .trim();
      if (cleaned && !/^(?:your|own|self|a\/c|account|card)$/i.test(cleaned)) {
        return cleaned.slice(0, 60);
      }
    }
  }
  return null;
}

function detectPaymentMethod(body: string): 'UPI' | 'Card' | 'Bank' {
  if (/\b(?:upi|vpa|gpay|phonepe|paytm|bhim)\b|@/i.test(body)) return 'UPI';
  if (/\b(?:card|visa|mastercard|rupay|pos|amex|debit\s*card|credit\s*card)\b/i.test(body)) {
    return 'Card';
  }
  return 'Bank';
}

function isDebitSms(body: string): boolean {
  // Primary unambiguous debit/spend indicators
  const hasPrimaryDebit =
    /\b(debited|dr\.?|spent|paid|withdrawn|deducted|transferred|sent\s*(?:rs|inr|₹)|purchase\s*of|charged)\b/i.test(
      body
    );
  if (hasPrimaryDebit) return true;

  // Secondary Indian bank phrases ONLY when paired with a debit/spend indicator
  const hasSecondaryPhrase =
    /\b(transaction\s+of|payment\s+of|made\s+on|spent\s+on|using\s+upi|via\s+upi|upi\s+txn)\b/i.test(
      body
    );
  const hasAccountDebitContext =
    /\b(?:from\s+(?:your\s+)?(?:a\/c|acct?|account|card)|debited|dr\.?|spent|paid|withdrawn|deducted|transferred)\b/i.test(
      body
    );

  return hasSecondaryPhrase && hasAccountDebitContext;
}

export function parseSmsMessage(
  input: {
    address: string;
    body: string;
    dateMs: number;
  },
  options?: { allowedTestSenders?: string[]; userName?: string | null }
): SmsParseOutcome {
  const sender = input.address.trim();
  const body = input.body.replace(/\s+/g, ' ').trim();
  const dateMs = input.dateMs;

  // 1. Trusted sender check
  if (!isTrustedBankOrPaymentSender(sender, options?.allowedTestSenders)) {
    return { kind: 'ignored', reason: 'untrusted_sender', sender, dateMs };
  }

  // 2. OTP exclusion
  if (
    /\b(otp|one[\s-]*time[\s-]*password|verification\s*code|auth\s*code|mpin|cvv)\b/i.test(body) ||
    /do not share.*(?:code|otp|pin)/i.test(body)
  ) {
    return { kind: 'ignored', reason: 'otp', sender, dateMs };
  }

  // 3. Failed / declined / payment request / bill-due reminder exclusion
  if (
    /\b(failed|declined|unsuccessful|could not be processed|insufficient\s*(?:bal|balance|funds)|collect\s*request|requested\s*(?:rs|inr|₹)|has\s+requested|approve\s*to\s*pay|mandate\s*created|bill\s+due|due\s+on|minimum\s+due|pay\s+before|payment\s+reminder|upcoming\s+bill)\b/i.test(
      body
    )
  ) {
    return { kind: 'ignored', reason: 'failed_or_request', sender, dateMs };
  }

  const amount = extractAmount(body);
  const referenceNo = extractReference(body);
  const maskedSnippet = maskSensitiveSms(body, options?.userName);
  const fingerprint = computeSmsFingerprint(sender, dateMs, body);

  // 4. Reversal / refund detection -> flag for review, never silently ignore
  if (
    /\b(reversed|reversal|chargeback|refund(?:ed)?\s*(?:for|against|of)|credited\s*back)\b/i.test(
      body
    )
  ) {
    if (amount === null) {
      return { kind: 'ignored', reason: 'missing_amount', sender, dateMs };
    }
    return {
      kind: 'reversal',
      sender,
      dateMs,
      amount,
      referenceNo,
      payee: extractPayee(body),
      maskedSnippet,
      fingerprint,
    };
  }

  // 5. Debit detection (before credit/balance/promo)
  if (!isDebitSms(body)) {
    if (/\b(credited|received|deposited)\b/i.test(body)) {
      return { kind: 'ignored', reason: 'credit', sender, dateMs };
    }
    if (
      /\b(avl\s*bal|available\s*bal|balance\s*is|e-statement|mini\s*statement|offer|cashback\s*offer|apply\s*now|pre-approved)\b/i.test(
        body
      )
    ) {
      return { kind: 'ignored', reason: 'balance_or_promo', sender, dateMs };
    }
    if (amount === null) {
      return { kind: 'ignored', reason: 'non_payment', sender, dateMs };
    }
    // Step 3 (Hybrid Pipeline): unrecognized trusted-sender SMS WITH an amount -> AI fallback
    return {
      kind: 'needs_ai',
      sender,
      dateMs,
      amount,
      payee: extractPayee(body),
      paymentMethod: detectPaymentMethod(body),
      referenceNo,
      maskedSnippet,
      fingerprint,
    };
  }

  if (amount === null) {
    return { kind: 'ignored', reason: 'missing_amount', sender, dateMs };
  }

  const paymentMethod = detectPaymentMethod(body);
  const payee = extractPayee(body);

  // 6. Self-transfer & explicit credit card bill payment vs shop card payment
  const isExplicitCcBill =
    /\b(?:credit\s*card\s*bill|cc\s*bill|towards\s*(?:your\s*)?credit\s*card|card\s*bill\s*payment|credit\s*card\s*payment\s*(?:received|confirmed))\b/i.test(
      body
    );
  const isExplicitSelfTransfer =
    /\b(?:self\s*transfer|to\s*self|own\s*a\/c|own\s*account|transfer\s*to\s*self)\b/i.test(body);
  const isTransfer = isExplicitCcBill || isExplicitSelfTransfer;

  const isAmbiguousCardPayment =
    !isTransfer &&
    /\bcard\s*payment\b/i.test(body) &&
    payee === null;

  const needsReview = isAmbiguousCardPayment || (!isTransfer && payee === null);

  return {
    kind: 'debit',
    sender,
    dateMs,
    amount,
    payee,
    paymentMethod,
    referenceNo,
    isTransfer,
    needsReview,
    confidence: needsReview ? 'low' : 'high',
    maskedSnippet,
    fingerprint,
  };
}
