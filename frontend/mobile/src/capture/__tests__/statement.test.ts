import { supabase } from '../../lib/supabase';
import { confirmStatementSelection, loadAndMatchStatement } from '../statementClient';
import {
  computeStatementRowFingerprint,
  parseCsvStatement,
} from '../statementParser';

const mockFileText = jest.fn();
const mockFileBase64 = jest.fn();

jest.mock('expo-file-system', () => ({
  File: jest.fn().mockImplementation(() => ({
    text: mockFileText,
    base64: mockFileBase64,
  })),
}));

jest.mock('../../lib/supabase', () => ({
  supabase: {
    rpc: jest.fn(),
    functions: {
      invoke: jest.fn(),
    },
  },
}));

describe('Phase 12 Bank Statement Parser & Import', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('1. Parses Indian bank CSV with metadata lines, quotes, ATM/self-transfer, refund, and valid running balances', () => {
    const csv = [
      'Account No: XXXX1234',
      'Date,Narration,Ref No,Debit,Credit,Balance',
      '01/12/2026,"UPI/DR/512345678901/SWIGGY, BLR",512345678901,450.00,,9550.00',
      '02/12/2026,ATM CASH WITHDRAWAL,998877665544,2000.00,,7550.00',
      '03/12/2026,SELF TRANSFER TO OWN A/C,112233445566,1000.00,,6550.00',
      '04/12/2026,REFUND SWIGGY ORDER,512345678901,,450.00,7000.00',
      '05/12/2026,NEFT SALARY CREDIT,778899001122,,25000.00,32000.00',
    ].join('\n');

    const res = parseCsvStatement(csv);
    expect(res.rows).toHaveLength(5);
    expect(res.parsedDebitTotal).toBe(3450);
    expect(res.parsedCreditTotal).toBe(25450);
    expect(res.unreadRowCount).toBe(0);
    expect(res.balanceWarnings).toHaveLength(0);

    expect(res.rows[0].rowKind).toBe('expense');
    expect(res.rows[0].payee).toBe('SWIGGY');
    expect(res.rows[1].rowKind).toBe('transfer'); // ATM
    expect(res.rows[2].rowKind).toBe('transfer'); // Self transfer
    expect(res.rows[3].rowKind).toBe('refund'); // Refund for review
    expect(res.rows[4].rowKind).toBe('ignored_credit'); // Salary
  });

  test('2. Warns on unread rows and running balance discrepancies (never silently drops)', () => {
    const csv = [
      'Date,Narration,Debit,Credit,Balance',
      '01/12/2026,SWIGGY,400.00,,9600.00',
      'BAD_DATE_ROW,CORRUPTED,100.00,,9500.00',
      '02/12/2026,ZOMATO,200.00,,9000.00', // expected 9400, given 9000 -> balance warning
    ].join('\n');

    const res = parseCsvStatement(csv);
    expect(res.rows).toHaveLength(2);
    expect(res.unreadRowCount).toBe(1);
    expect(res.unreadWarnings[0]).toContain('Line 3');
    expect(res.balanceWarnings).toHaveLength(1);
    expect(res.balanceWarnings[0]).toContain('9000.00');
  });

  test('3. Cross-format fingerprint includes date, amount, direction, reference, and balance', () => {
    const fpCsv = computeStatementRowFingerprint({
      dateStr: '2026-12-01',
      amount: 450,
      direction: 'debit',
      referenceNo: '512345678901',
      balance: 9550,
    });
    const fpPdf = computeStatementRowFingerprint({
      dateStr: '2026-12-01',
      amount: 450.0,
      direction: 'debit',
      referenceNo: '512345678901',
      balance: 9550.0,
    });
    const fpDifferentBal = computeStatementRowFingerprint({
      dateStr: '2026-12-01',
      amount: 450,
      direction: 'debit',
      referenceNo: '512345678901',
      balance: 9100,
    });

    expect(fpCsv).toBe(fpPdf);
    expect(fpCsv.startsWith('stmt:')).toBe(true);
    expect(fpCsv).not.toBe(fpDifferentBal);
  });

  test('4. Wrong PDF password returns needsPassword & wrongPassword without crashing', async () => {
    mockFileBase64.mockResolvedValue('JVBERi0xLjQK');
    (supabase.functions.invoke as jest.Mock).mockResolvedValue({
      data: {
        error: 'Incorrect PDF password. Please try again.',
        needsPassword: true,
        wrongPassword: true,
      },
      error: null,
    });

    const res = await loadAndMatchStatement({
      uri: 'file:///statement.pdf',
      name: 'statement.pdf',
      sizeBytes: 1024,
      password: 'wrong',
      categories: [{ id: 'c-other', name: 'Other' }],
      vendorRules: [],
    });

    expect(res.needsPassword).toBe(true);
    expect(res.wrongPassword).toBe(true);
    expect(res.rows).toHaveLength(0);
  });

  test('5. Overlapping CSV matching & atomic confirm_statement_import', async () => {
    const csv = [
      'Date,Narration,Ref No,Debit,Credit,Balance',
      '01/12/2026,SWIGGY,111122223333,350.00,,9650.00',
      '02/12/2026,ZOMATO,444455556666,500.00,,9150.00',
    ].join('\n');

    mockFileText.mockResolvedValue(csv);
    (supabase.rpc as jest.Mock)
      .mockResolvedValueOnce({
        data: [
          { fingerprint: 'fp1', matchStatus: 'already_imported', matchedTransactionId: 'tx-1' },
          { fingerprint: 'fp2', matchStatus: 'missing' },
        ],
        error: null,
      })
      .mockResolvedValueOnce({
        data: { imported: 1, skipped: 0 },
        error: null,
      });

    const loaded = await loadAndMatchStatement({
      uri: 'file:///stmt.csv',
      name: 'stmt.csv',
      sizeBytes: 512,
      categories: [
        { id: 'c-food', name: 'Food' },
        { id: 'c-other', name: 'Other' },
      ],
      vendorRules: [],
    });

    expect(loaded.rows).toHaveLength(2);
    expect(loaded.rows[0].matchStatus).toBe('already_imported');
    expect(loaded.rows[0].selected).toBe(false);
    expect(loaded.rows[1].matchStatus).toBe('missing');
    expect(loaded.rows[1].selected).toBe(true);
    expect(loaded.rows[1].categoryId).toBe('c-food');

    const imported = await confirmStatementSelection(loaded.rows);
    expect(imported).toEqual({ imported: 1, skipped: 0 });
    expect(supabase.rpc).toHaveBeenLastCalledWith(
      'confirm_statement_import',
      expect.objectContaining({
        p_items: [
          expect.objectContaining({
            amount: 500,
            categoryId: 'c-food',
            action: 'import_expense',
          }),
        ],
      })
    );
  });
});
