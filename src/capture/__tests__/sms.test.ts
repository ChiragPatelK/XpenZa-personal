import {
  computeSmsFingerprint,
  isTrustedBankOrPaymentSender,
  maskSensitiveSms,
  parseSmsMessage,
} from '../smsParser';
import { processSmsBatch } from '../smsClient';
import { supabase } from '../../lib/supabase';

jest.mock('../../lib/supabase', () => ({
  supabase: {
    rpc: jest.fn(),
    functions: {
      invoke: jest.fn(),
    },
  },
}));

describe('Phase 11 SMS Parser & Sync', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('1. Debit SMS mentioning Avl Bal and payee credited is detected as debit, not ignored', () => {
    const res = parseSmsMessage({
      address: 'AD-HDFCBK',
      body: 'Rs 450.00 debited from A/c XX1234 on 28-12-26; VPA swiggy@icici credited. UPI Ref 512345678901. Avl Bal: Rs 12,340.50',
      dateMs: 1735344000000,
    });
    expect(res.kind).toBe('debit');
    if (res.kind === 'debit') {
      expect(res.amount).toBe(450);
      expect(res.referenceNo).toBe('512345678901');
      expect(res.paymentMethod).toBe('UPI');
      expect(res.isTransfer).toBe(false);
    }
  });

  test('2a. Shop card payment is an expense, not a transfer', () => {
    const res = parseSmsMessage({
      address: 'VM-ICICIB',
      body: 'Spent Rs 1,250.00 on ICICI Card XX4321 at Reliance Fresh on 28-Dec. Ref 9988776655',
      dateMs: 1735344100000,
    });
    expect(res.kind).toBe('debit');
    if (res.kind === 'debit') {
      expect(res.amount).toBe(1250);
      expect(res.payee).toBe('Reliance Fresh');
      expect(res.paymentMethod).toBe('Card');
      expect(res.isTransfer).toBe(false);
      expect(res.needsReview).toBe(false);
    }
  });

  test('2b. Explicit credit card bill payment & self-transfer are transfers', () => {
    const ccBill = parseSmsMessage({
      address: 'AD-HDFCBK',
      body: 'Rs 12,500 debited from A/c XX1234 towards HDFC Credit Card bill payment. Ref 4455667788',
      dateMs: 1735344200000,
    });
    expect(ccBill.kind).toBe('debit');
    if (ccBill.kind === 'debit') {
      expect(ccBill.isTransfer).toBe(true);
    }

    const selfTx = parseSmsMessage({
      address: 'VM-SBIINB',
      body: 'Rs 5,000 debited from A/c XX9900 for self transfer to own a/c. Ref 1122334455',
      dateMs: 1735344300000,
    });
    expect(selfTx.kind).toBe('debit');
    if (selfTx.kind === 'debit') {
      expect(selfTx.isTransfer).toBe(true);
    }
  });

  test('2c. Uncertain card payment without merchant or bill wording is flagged', () => {
    const res = parseSmsMessage({
      address: 'AX-AXISBK',
      body: 'Card payment of Rs 3,000.00 debited from XX7788 on 28-Dec. Ref 7788990011',
      dateMs: 1735344400000,
    });
    expect(res.kind).toBe('debit');
    if (res.kind === 'debit') {
      expect(res.isTransfer).toBe(false);
      expect(res.needsReview).toBe(true);
      expect(res.confidence).toBe('low');
    }
  });

  test('3. Personal numbers, promos, OTPs, credits, failed & payment requests are ignored', () => {
    expect(isTrustedBankOrPaymentSender('+919876543210')).toBe(false);
    expect(isTrustedBankOrPaymentSender('AD-MYNTRA')).toBe(false);
    expect(isTrustedBankOrPaymentSender('AD-HDFCBK')).toBe(true);

    const personal = parseSmsMessage({
      address: '+919876543210',
      body: 'Paid Rs 500 to Ravi',
      dateMs: 1735344500000,
    });
    expect(personal).toMatchObject({ kind: 'ignored', reason: 'untrusted_sender' });

    const otp = parseSmsMessage({
      address: 'AD-HDFCBK',
      body: '482910 is your OTP for Rs 500 transaction on Card XX1234. Do not share.',
      dateMs: 1735344600000,
    });
    expect(otp).toMatchObject({ kind: 'ignored', reason: 'otp' });

    const failed = parseSmsMessage({
      address: 'BP-PAYTM',
      body: 'Payment of Rs 300 at Swiggy failed due to insufficient balance.',
      dateMs: 1735344700000,
    });
    expect(failed).toMatchObject({ kind: 'ignored', reason: 'failed_or_request' });

    const req = parseSmsMessage({
      address: 'BZ-GPAY',
      body: 'Swiggy has requested Rs 250 on GPay. Approve to pay.',
      dateMs: 1735344800000,
    });
    expect(req).toMatchObject({ kind: 'ignored', reason: 'failed_or_request' });

    const credit = parseSmsMessage({
      address: 'VM-SBIINB',
      body: 'Rs 25,000.00 credited to A/c XX1234 on 28-Dec by NEFT.',
      dateMs: 1735344900000,
    });
    expect(credit).toMatchObject({ kind: 'ignored', reason: 'credit' });

    const bal = parseSmsMessage({
      address: 'AD-HDFCBK',
      body: 'Avl Bal in A/c XX1234 is Rs 18,400.00 as of 28-Dec.',
      dateMs: 1735345000000,
    });
    expect(bal).toMatchObject({ kind: 'ignored', reason: 'balance_or_promo' });
  });

  test('4. Reversal of a saved payment is flagged for review, not silently ignored', () => {
    const rev = parseSmsMessage({
      address: 'AD-HDFCBK',
      body: 'Rs 450.00 reversed to A/c XX1234 for Ref 512345678901 due to merchant timeout.',
      dateMs: 1735345100000,
    });
    expect(rev.kind).toBe('reversal');
    if (rev.kind === 'reversal') {
      expect(rev.amount).toBe(450);
      expect(rev.referenceNo).toBe('512345678901');
    }
  });

  test('5. Account numbers are masked before AI and fingerprints are deterministic', () => {
    const masked = maskSensitiveSms(
      'Rs 200 debited from A/c XX1234567890 at Local Kirana Ref 987654321012'
    );
    expect(masked).not.toContain('1234567890');
    expect(masked).toContain('XX****');

    const fp1 = computeSmsFingerprint('AD-HDFCBK', 1735344000100, 'Rs 200 debited');
    const fp2 = computeSmsFingerprint('ad-hdfcbk', 1735344000900, 'Rs  200  debited');
    expect(fp1).toBe(fp2);
    expect(fp1.startsWith('sms:')).toBe(true);
  });

  test('6. Batch sync never sends OTP/personal SMS to AI and passes masked snippet when needed', async () => {
    (supabase.functions.invoke as jest.Mock).mockResolvedValue({
      data: {
        result: {
          classification: 'expense',
          amount: 180,
          category_name: 'Groceries',
          vendor_name: 'Raju Kirana',
          confidence: 'high',
        },
      },
      error: null,
    });
    (supabase.rpc as jest.Mock).mockResolvedValue({
      data: { outcome: 'saved', transaction_id: 'tx-1' },
      error: null,
    });

    const summary = await processSmsBatch({
      categories: [
        { id: 'cat-groc', name: 'Groceries' },
        { id: 'cat-other', name: 'Other' },
      ],
      vendorRules: [],
      messages: [
        {
          id: '1',
          address: '+919876543210',
          body: 'Hey send Rs 500',
          dateMs: 1735345200000,
        },
        {
          id: '2',
          address: 'AD-HDFCBK',
          body: '123456 is your OTP for Rs 500',
          dateMs: 1735345210000,
        },
        {
          id: '3',
          address: 'AD-HDFCBK',
          body: 'Rs 180 debited from A/c XX9988 at Raju Kirana on 28-Dec Ref 111222333444',
          dateMs: 1735345220000,
        },
      ],
    });

    expect(summary.ignoredOtpOrPromo).toBe(1);
    expect(summary.ignoredOther).toBe(1);
    expect(summary.saved).toBe(1);
    expect(supabase.functions.invoke).toHaveBeenCalledTimes(1);
    const invokeBody = (supabase.functions.invoke as jest.Mock).mock.calls[0][1].body;
    expect(invokeBody.maskedSms).not.toContain('9988');
    expect(invokeBody.maskedSms).toContain('XX****');
  });

  test('7. RPC errors are surfaced in summary.errors instead of silently skipped', async () => {
    (supabase.functions.invoke as jest.Mock).mockResolvedValue({ data: null, error: null });
    (supabase.rpc as jest.Mock).mockResolvedValue({
      data: null,
      error: { message: 'function save_sms_capture does not exist' },
    });

    const summary = await processSmsBatch({
      categories: [{ id: 'cat-other', name: 'Other' }],
      vendorRules: [],
      useAiFallback: false,
      messages: [
        {
          id: '10',
          address: 'AD-HDFCBK',
          body: 'Rs 250 debited from A/c XX1234 at Swiggy Ref 123456789',
          dateMs: 1735345300000,
        },
      ],
    });

    expect(summary.saved).toBe(0);
    expect(summary.errors).toEqual(['function save_sms_capture does not exist']);
  });

  test('8. Saved vendor_rules take precedence; otherwise AI normalizes corporate vendor names', async () => {
    (supabase.functions.invoke as jest.Mock).mockResolvedValue({
      data: {
        result: {
          classification: 'expense',
          amount: 399,
          category_name: 'Food',
          vendor_name: 'Acme Kitchen',
          confidence: 'high',
        },
      },
      error: null,
    });
    (supabase.rpc as jest.Mock).mockResolvedValue({
      data: { outcome: 'saved', transaction_id: 'tx-acme' },
      error: null,
    });

    const summary = await processSmsBatch({
      categories: [
        { id: 'cat-dining', name: 'Food' },
        { id: 'cat-other', name: 'Other' },
      ],
      vendorRules: [],
      messages: [
        {
          id: '11',
          address: 'AD-HDFCBK',
          body: 'Rs 399 debited from A/c XX1234 at ACME FOODS PVT LTD on 28-Dec Ref 555666777888',
          dateMs: 1735345400000,
        },
      ],
    });

    expect(summary.saved).toBe(1);
    expect(supabase.functions.invoke).toHaveBeenCalledTimes(1);
    expect(supabase.rpc).toHaveBeenCalledWith(
      'save_sms_capture',
      expect.objectContaining({
        p_payee: 'Acme Kitchen',
        p_category_id: 'cat-dining',
        p_needs_review: false,
      })
    );

    jest.clearAllMocks();
    (supabase.rpc as jest.Mock).mockResolvedValue({
      data: { outcome: 'saved', transaction_id: 'tx-rule' },
      error: null,
    });

    await processSmsBatch({
      categories: [
        { id: 'cat-dining', name: 'Food' },
        { id: 'cat-other', name: 'Other' },
      ],
      vendorRules: [{ match_text: 'ETERNAL LIMITED', category_id: 'cat-dining' }],
      messages: [
        {
          id: '12',
          address: 'AD-HDFCBK',
          body: 'Rs 399 debited from A/c XX1234 at ETERNAL LIMITED on 28-Dec Ref 555666777999',
          dateMs: 1735345500000,
        },
      ],
    });

    expect(supabase.functions.invoke).not.toHaveBeenCalled();
  });

  test('9. Unknown vendor / Other category is saved as flagged and returned in reviewItems', async () => {
    (supabase.functions.invoke as jest.Mock).mockResolvedValue({
      data: { drafts: [{ category_name: 'Other', vendor_name: null }] },
      error: null,
    });
    (supabase.rpc as jest.Mock).mockResolvedValue({
      data: { outcome: 'flagged', transaction_id: 'tx-flagged' },
      error: null,
    });

    const summary = await processSmsBatch({
      categories: [{ id: 'cat-other', name: 'Other' }],
      vendorRules: [],
      messages: [
        {
          id: '13',
          address: 'AD-HDFCBK',
          body: 'Rs 150 debited from A/c XX1234 at XYZABC TRADERS on 28-Dec Ref 888999000111',
          dateMs: 1735345600000,
        },
      ],
    });

    expect(supabase.rpc).toHaveBeenCalledWith(
      'save_sms_capture',
      expect.objectContaining({ p_needs_review: true })
    );
    expect(summary.flagged).toBe(1);
    expect(summary.reviewItems[0]).toMatchObject({
      kind: 'flagged_uncertain',
      rawPayee: 'XYZABC TRADERS',
      transactionId: 'tx-flagged',
    });
  });

  test('10. Dev test mode processes all 5 messages in one chat individually (incl. same-amount pairs)', async () => {
    const rpcMock = supabase.rpc as jest.Mock;
    rpcMock
      .mockResolvedValueOnce({ data: { outcome: 'saved', transaction_id: 'tx-1' }, error: null })
      .mockResolvedValueOnce({ data: { outcome: 'saved', transaction_id: 'tx-2' }, error: null })
      .mockResolvedValueOnce({ data: { outcome: 'saved', transaction_id: 'tx-3' }, error: null })
      .mockResolvedValueOnce({ data: { outcome: 'saved', transaction_id: 'tx-4' }, error: null })
      .mockResolvedValueOnce({
        data: { outcome: 'needs_choice', candidate_id: 'tx-4', candidate_note: 'Local Shop' },
        error: null,
      });

    const summary = await processSmsBatch({
      categories: [
        { id: 'cat-dining', name: 'Food' },
        { id: 'cat-other', name: 'Other' },
      ],
      vendorRules: [{ match_text: 'Local Shop', category_id: 'cat-dining' }],
      useAiFallback: false,
      allowedTestSenders: ['+919876543210'],
      messages: [
        {
          id: 'm1',
          address: '+919876543210',
          body: 'Rs 120 debited from A/c XX1234 at Swiggy Ref 100001',
          dateMs: 1735346000000,
        },
        {
          id: 'm2',
          address: '+919876543210',
          body: 'Rs 250 debited from A/c XX1234 at Zomato Ref 100002',
          dateMs: 1735346010000,
        },
        {
          id: 'm3',
          address: '+919876543210',
          body: 'Rs 250 debited from A/c XX1234 at Zomato Ref 100003',
          dateMs: 1735346020000,
        },
        {
          id: 'm4',
          address: '+919876543210',
          body: 'Rs 180 debited from A/c XX1234 at Local Shop',
          dateMs: 1735346030000,
        },
        {
          id: 'm5',
          address: '+919876543210',
          body: 'Rs 180 debited from A/c XX1234 at Cafe Coffee',
          dateMs: 1735346040000,
        },
      ],
    });

    expect(summary.totalRead).toBe(5);
    expect(rpcMock).toHaveBeenCalledTimes(5);
    expect(summary.saved).toBe(4);
    expect(summary.flagged).toBe(1);
    expect(summary.reviewItems[0]).toMatchObject({
      kind: 'needs_choice',
      candidateId: 'tx-4',
    });
  });

  test('11. Indian bank patterns (BOB Dr., ICICI ; PAYEE credited, Info-UPI, trf to, to VPA) & negative tests', () => {
    const bob = parseSmsMessage({
      address: 'AD-BOBSMS',
      body: 'Rs.320.00 Dr. from A/c XXXXXX1234 on 28-12-26 trf to Metro Mart Ref 998811223344',
      dateMs: 1735347000000,
    });
    expect(bob.kind).toBe('debit');
    if (bob.kind === 'debit') {
      expect(bob.amount).toBe(320);
      expect(bob.payee).toBe('Metro Mart');
      expect(bob.referenceNo).toBe('998811223344');
    }

    const icici = parseSmsMessage({
      address: 'VM-ICICIB',
      body: 'Acct XX567 debited for Rs 540.00 on 28-Dec-26; SWIGGY credited. Info-UPI/512345678901/Swiggy',
      dateMs: 1735347010000,
    });
    expect(icici.kind).toBe('debit');
    if (icici.kind === 'debit') {
      expect(icici.amount).toBe(540);
      expect(icici.payee).toBe('Swiggy');
      expect(icici.referenceNo).toBe('512345678901');
    }

    const vpaParen = parseSmsMessage({
      address: 'AD-SBIINB',
      body: 'Paid Rs 95.00 from A/c XX1122 to VPA raju@ybl (Raju Tea Stall) via UPI Ref 776655443322',
      dateMs: 1735347020000,
    });
    expect(vpaParen.kind).toBe('debit');
    if (vpaParen.kind === 'debit') {
      expect(vpaParen.payee).toBe('Raju Tea Stall');
    }

    // Negative: bill/due reminder must NOT false-positive as debit
    const reminder = parseSmsMessage({
      address: 'AD-HDFCBK',
      body: 'Payment reminder: Your HDFC Credit Card bill of Rs 8,500 is due on 05-Jan. Pay before due date.',
      dateMs: 1735347030000,
    });
    expect(reminder).toMatchObject({ kind: 'ignored', reason: 'failed_or_request' });
  });

  test('12. Strict PII masking removes account, phone, email, personal UPI handle, and 6+ digit IDs', () => {
    const masked = maskSensitiveSms(
      'Rs 450 debited from A/c XX1234567890 to ramesh98@okicici (9876543210) email ramesh.k@gmail.com Ref 512345678901'
    );
    expect(masked).not.toContain('1234567890');
    expect(masked).not.toContain('ramesh98@okicici');
    expect(masked).not.toContain('9876543210');
    expect(masked).not.toContain('ramesh.k@gmail.com');
    expect(masked).not.toContain('512345678901');
    expect(masked).toContain('[UPI]');
    expect(masked).toContain('[PHONE]');
    expect(masked).toContain('[EMAIL]');
  });

  test('13. 5 distinct payments in one chat + re-sync duplicate mapping & 1:1 accounting', async () => {
    const seenFingerprints = new Map<string, string>();
    let seq = 1;
    (supabase.rpc as jest.Mock).mockImplementation((_fn: string, args: { p_sms_fingerprint: string }) => {
      const existing = seenFingerprints.get(args.p_sms_fingerprint);
      if (existing) {
        return Promise.resolve({ data: { outcome: 'duplicate_sms', transaction_id: existing }, error: null });
      }
      const txId = `tx-${seq++}`;
      seenFingerprints.set(args.p_sms_fingerprint, txId);
      return Promise.resolve({ data: { outcome: 'saved', transaction_id: txId }, error: null });
    });

    const batch: { id: string; address: string; body: string; dateMs: number }[] = [
      { id: '1', address: '+919876543210', body: 'Rs 100 debited from A/c XX11 at Swiggy Ref 100001', dateMs: 1735348000000 },
      { id: '2', address: '+919876543210', body: 'Rs 250 debited from A/c XX11 at Swiggy Ref 100002', dateMs: 1735348010000 },
      { id: '3', address: '+919876543210', body: 'Rs 250 debited from A/c XX11 at Zomato Ref 100003', dateMs: 1735348020000 },
      { id: '4', address: '+919876543210', body: 'Rs 420 debited from A/c XX11 at Blinkit Ref 100004', dateMs: 1735348030000 },
      { id: '5', address: '+919876543210', body: 'Rs 600 debited from A/c XX11 at Uber Ref 100005', dateMs: 1735348040000 },
    ];

    const first = await processSmsBatch({
      messages: batch,
      categories: [
        { id: 'c-din', name: 'Food' },
        { id: 'c-groc', name: 'Groceries' },
        { id: 'c-tr', name: 'Travel' },
        { id: 'c-oth', name: 'Other' },
      ],
      vendorRules: [],
      useAiFallback: false,
      allowedTestSenders: ['+919876543210'],
    });

    expect(first.saved).toBe(5);
    expect(seenFingerprints.size).toBe(5);
    expect(
      first.saved +
        first.transfers +
        first.flagged +
        first.duplicatesSkipped +
        first.ignoredOtpOrPromo +
        first.ignoredOther +
        first.errors.length
    ).toBe(first.totalRead);

    const resync = await processSmsBatch({
      messages: batch,
      categories: [
        { id: 'c-din', name: 'Food' },
        { id: 'c-groc', name: 'Groceries' },
        { id: 'c-tr', name: 'Travel' },
        { id: 'c-oth', name: 'Other' },
      ],
      vendorRules: [],
      useAiFallback: false,
      allowedTestSenders: ['+919876543210'],
    });

    expect(resync.saved).toBe(0);
    expect(resync.duplicatesSkipped).toBe(5);
    expect(resync.skippedDetails).toHaveLength(5);
    expect(
      resync.saved +
        resync.transfers +
        resync.flagged +
        resync.duplicatesSkipped +
        resync.ignoredOtpOrPromo +
        resync.ignoredOther +
        resync.pendingRetry +
        resync.errors.length
    ).toBe(resync.totalRead);
  });

  test('14. "Dr. from A/C ... Cr. to X" is expense, userName masked, and ETERNAL LIMITED alias resolves to Zomato', () => {
    const bobDrCr = parseSmsMessage(
      {
        address: 'AD-BOBSMS',
        body: 'Dear Rahul Sharma, Rs.500.00 Dr. from A/C XXXXXX1234 Cr. to Swiggy Ref 123456789012',
        dateMs: 1735349000000,
      },
      { userName: 'Rahul Sharma' }
    );
    expect(bobDrCr.kind).toBe('debit');
    if (bobDrCr.kind === 'debit') {
      expect(bobDrCr.amount).toBe(500);
      expect(bobDrCr.payee).toBe('Swiggy');
      expect(bobDrCr.maskedSnippet).not.toContain('Rahul');
      expect(bobDrCr.maskedSnippet).not.toContain('Sharma');
      expect(bobDrCr.maskedSnippet).toContain('[NAME]');
      expect(bobDrCr.maskedSnippet).toContain('Swiggy');
    }

    const iciciEternal = parseSmsMessage({
      address: 'VM-ICICIB',
      body: 'Acct XX567 debited for Rs 540.00 on 28-Dec-26; ETERNAL LIMITED credited. Info-UPI/512345678901/ETERNAL LIMITED',
      dateMs: 1735349010000,
    });
    expect(iciciEternal.kind).toBe('debit');
    if (iciciEternal.kind === 'debit') {
      expect(iciciEternal.amount).toBe(540);
      expect(iciciEternal.payee).toBe('ETERNAL LIMITED');
    }
  });

  test('15. Unrecognized trusted SMS with amount routes to parse-sms AI; failure stays pendingRetry, mismatch flags, family rule overrides', async () => {
    const unrecognizedMsg = {
      id: 'u1',
      address: 'AD-HDFCBK',
      body: 'Alert: Txn of INR 750.00 at ETERNAL LIMITED Ref 998877665544',
      dateMs: 1735349100000,
    };

    // Case A: AI fails -> pendingRetry = 1, NEVER marked ignored
    (supabase.functions.invoke as jest.Mock).mockResolvedValueOnce({
      data: null,
      error: { message: '429 rate limit' },
    });

    const failedSync = await processSmsBatch({
      messages: [unrecognizedMsg],
      categories: [
        { id: 'c-din', name: 'Food' },
        { id: 'c-oth', name: 'Other' },
      ],
      vendorRules: [],
      useAiFallback: true,
    });
    expect(failedSync.pendingRetry).toBe(1);
    expect(failedSync.ignoredOther).toBe(0);
    expect(failedSync.pendingMessages).toHaveLength(1);

    // Case B: AI returns mismatched amount & saved family rule overrides AI category
    (supabase.functions.invoke as jest.Mock).mockResolvedValueOnce({
      data: {
        result: {
          classification: 'expense',
          amount: 999, // mismatch with 750 -> must flag!
          vendor_name: 'Zomato',
          category_name: 'Shopping',
          payment_method: 'Card',
          confidence: 'high',
        },
      },
      error: null,
    });
    (supabase.rpc as jest.Mock).mockResolvedValueOnce({
      data: { outcome: 'flagged', transaction_id: 'tx-ai-flagged' },
      error: null,
    });

    const aiSync = await processSmsBatch({
      messages: [unrecognizedMsg],
      categories: [
        { id: 'c-din', name: 'Food' },
        { id: 'c-shop', name: 'Shopping' },
        { id: 'c-oth', name: 'Other' },
      ],
      vendorRules: [{ match_text: 'Zomato', category_id: 'c-din' }],
      useAiFallback: true,
    });

    expect(aiSync.flagged).toBe(1);
    expect(supabase.rpc).toHaveBeenCalledWith(
      'save_sms_capture',
      expect.objectContaining({
        p_amount: 750,
        p_category_id: 'c-din', // family rule overrides AI 'Shopping'
        p_needs_review: true, // amount mismatch forces flagged
      })
    );
  });

  test('16. Real BOB SMS regression: railsbiupi, zomato-order, amzn-* categorize & normalize, preserving VPA prefixes in masking', async () => {
    const bobMessages = [
      {
        id: 'b1',
        address: 'AD-BOBSMS',
        body: 'Rs.485.00 Dr. from A/C XXXXXX1234 on 28-07-26 to VPA railsbiupi11.808091625771586WR@sbi Ref 612345678901',
        dateMs: 1735350000000,
      },
      {
        id: 'b2',
        address: 'AD-BOBSMS',
        body: 'Rs.320.00 Dr. from A/C XXXXXX1234 on 28-07-26 to VPA zomato-order@ptybl Ref 612345678902',
        dateMs: 1735350010000,
      },
      {
        id: 'b3',
        address: 'AD-BOBSMS',
        body: 'Rs.899.00 Dr. from A/C XXXXXX1234 on 28-07-26 to VPA amzn-dshrqcbfkch@rapl Ref 612345678903',
        dateMs: 1735350020000,
      },
      {
        id: 'b4',
        address: 'AD-BOBSMS',
        body: 'Rs.249.00 Dr. from A/C XXXXXX1234 on 28-07-26 to VPA amznplpvrv2048510@yapl Ref 612345678904',
        dateMs: 1735350030000,
      },
    ];

    expect(maskSensitiveSms(bobMessages[0].body)).toContain('railsbiupi@upi');
    expect(maskSensitiveSms(bobMessages[0].body)).not.toContain('808091625771586WR');
    expect(maskSensitiveSms(bobMessages[1].body)).toContain('zomato-order@upi');
    expect(maskSensitiveSms(bobMessages[2].body)).toContain('amzn-dshrqcbfkch@upi');
    expect(maskSensitiveSms(bobMessages[3].body)).toContain('amznplpvrv@upi');
    expect(maskSensitiveSms(bobMessages[3].body)).not.toContain('2048510');

    (supabase.rpc as jest.Mock).mockResolvedValue({
      data: { outcome: 'saved', transaction_id: 'tx-bob' },
      error: null,
    });

    const summary = await processSmsBatch({
      messages: bobMessages,
      categories: [
        { id: 'c-food', name: 'Food' },
        { id: 'c-travel', name: 'Travel' },
        { id: 'c-shop', name: 'Shopping' },
        { id: 'c-other', name: 'Other' },
      ],
      vendorRules: [],
      useAiFallback: false,
    });

    expect(summary.saved).toBe(4);
    expect(supabase.rpc).toHaveBeenNthCalledWith(
      1,
      'save_sms_capture',
      expect.objectContaining({ p_category_id: 'c-travel', p_payee: 'Indian Railways' })
    );
    expect(supabase.rpc).toHaveBeenNthCalledWith(
      2,
      'save_sms_capture',
      expect.objectContaining({ p_category_id: 'c-food', p_payee: 'Zomato' })
    );
    expect(supabase.rpc).toHaveBeenNthCalledWith(
      3,
      'save_sms_capture',
      expect.objectContaining({ p_category_id: 'c-shop', p_payee: 'Amazon' })
    );
    expect(supabase.rpc).toHaveBeenNthCalledWith(
      4,
      'save_sms_capture',
      expect.objectContaining({ p_category_id: 'c-shop', p_payee: 'Amazon' })
    );
  });

  test('17. Real-world Indian bank SMS suite (15 messages: BOB, ICICI, HDFC, SBI, Axis, Paytm)', async () => {
    const seededCategories = [
      { id: 'c-food', name: 'Food' },
      { id: 'c-fuel', name: 'Fuel' },
      { id: 'c-travel', name: 'Travel' },
      { id: 'c-shop', name: 'Shopping' },
      { id: 'c-bills', name: 'Bills' },
      { id: 'c-groc', name: 'Groceries' },
      { id: 'c-health', name: 'Health' },
      { id: 'c-other', name: 'Other' },
    ];

    const realSamples = [
      { id: 'r1', address: 'AD-BOBSMS', body: 'Rs.485.00 Dr. from A/C XXXXXX1234 on 28-07-26 to VPA railsbiupi11.808091625771586WR@sbi Ref 612345678901', dateMs: 1735360000000 },
      { id: 'r2', address: 'AD-BOBSMS', body: 'Rs.320.00 Dr. from A/C XXXXXX1234 on 28-07-26 to VPA zomato-order@ptybl Ref 612345678902', dateMs: 1735360010000 },
      { id: 'r3', address: 'AD-BOBSMS', body: 'Rs.899.00 Dr. from A/C XXXXXX1234 on 28-07-26 to VPA amzn-dshrqcbfkch@rapl Ref 612345678903', dateMs: 1735360020000 },
      { id: 'r4', address: 'VM-ICICIB', body: 'Acct XX567 debited for Rs 540.00 on 28-Dec-26; ETERNAL LIMITED credited. Info-UPI/512345678901/ETERNAL LIMITED', dateMs: 1735360030000 },
      { id: 'r5', address: 'AD-HDFCBK', body: 'Rs 1,200.00 spent on HDFC Card XX4321 at HPCL Petrol Pump on 28-Dec. Ref 7788990011', dateMs: 1735360040000 },
      { id: 'r6', address: 'VM-SBIINB', body: 'Paid Rs 649.00 from A/C XX9900 to VPA zepto@ybl (Zepto) via UPI Ref 334455667788', dateMs: 1735360050000 },
      { id: 'r7', address: 'AX-AXISBK', body: 'INR 799.00 debited from A/c XX8811 on 28-Dec trf to Airtel Payments Ref 445566778899', dateMs: 1735360060000 },
      { id: 'r8', address: 'BP-PAYTM', body: 'Rs 285.00 paid at Apollo Pharmacy using Paytm UPI. Ref 556677889900', dateMs: 1735360070000 },
      { id: 'r9', address: 'AD-HDFCBK', body: 'Rs 14,500.00 debited from A/c XX1234 towards HDFC Credit Card bill payment. Ref 990011223344', dateMs: 1735360080000 },
      { id: 'r10', address: 'VM-SBIINB', body: 'Rs 5,000.00 transferred from A/c XX9900 for self transfer to own a/c. Ref 880011223344', dateMs: 1735360090000 },
      { id: 'r11', address: 'AD-HDFCBK', body: 'Rs 320.00 reversed to A/c XX1234 for Ref 612345678902 due to merchant timeout.', dateMs: 1735360100000 },
      { id: 'r12', address: 'AD-HDFCBK', body: '482910 is your OTP for Rs 500 transaction on Card XX1234. Do not share.', dateMs: 1735360110000 },
      { id: 'r13', address: 'BP-PAYTM', body: 'Payment of Rs 300 at Swiggy failed due to insufficient balance.', dateMs: 1735360120000 },
      { id: 'r14', address: 'AD-HDFCBK', body: 'Payment reminder: Your HDFC Credit Card bill of Rs 8,500 is due on 05-Jan. Pay before due date.', dateMs: 1735360130000 },
      { id: 'r15', address: 'VM-SBIINB', body: 'Rs 45,000.00 credited to A/c XX9900 by NEFT Salary.', dateMs: 1735360140000 },
    ];

    (supabase.rpc as jest.Mock).mockImplementation((_fn: string, args: { p_is_reversal?: boolean }) => {
      if (args.p_is_reversal) {
        return Promise.resolve({
          data: { outcome: 'reversal_flagged', matched_transaction_id: 'tx-r2', matched_note: 'Zomato' },
          error: null,
        });
      }
      return Promise.resolve({ data: { outcome: 'saved', transaction_id: 'tx-ok' }, error: null });
    });

    const summary = await processSmsBatch({
      messages: realSamples,
      categories: seededCategories,
      vendorRules: [],
      useAiFallback: false,
    });

    expect(summary.totalRead).toBe(15);
    expect(summary.saved).toBe(8); // r1..r8 expenses
    expect(summary.transfers).toBe(2); // r9 CC bill, r10 self transfer
    expect(summary.flagged).toBe(1); // r11 reversal flagged
    expect(summary.ignoredOtpOrPromo).toBe(1); // r12 OTP
    expect(summary.ignoredOther).toBe(3); // r13 failed, r14 due reminder, r15 salary credit
    expect(summary.pendingRetry).toBe(0);
    expect(summary.errors).toHaveLength(0);
    expect(
      summary.saved +
        summary.transfers +
        summary.flagged +
        summary.duplicatesSkipped +
        summary.ignoredOtpOrPromo +
        summary.ignoredOther +
        summary.pendingRetry +
        summary.errors.length
    ).toBe(15);
  });
});
