import fs from 'fs';
import path from 'path';
import {
  amountNumberToPaise,
  formatIstDateTime,
  generateClientUuid,
  paiseToAmountString,
  parseAmountToPaise,
} from '../money';

describe('Phase 5 paise money helpers', () => {
  it('parses INR strings to exact integer paise without floating-point drift', () => {
    expect(parseAmountToPaise('19.99')).toBe(1999);
    expect(parseAmountToPaise('₹1,250.5')).toBe(125050);
    expect(parseAmountToPaise('0')).toBeNull();
    expect(parseAmountToPaise('-50')).toBeNull();
    expect(parseAmountToPaise('12.345')).toBeNull();
  });

  it('formats integer paise to exact decimal strings', () => {
    const sumPaise = (parseAmountToPaise('0.10') ?? 0) + (parseAmountToPaise('0.20') ?? 0);
    expect(paiseToAmountString(sumPaise)).toBe('0.30');
    expect(amountNumberToPaise(499.5)).toBe(49950);
  });

  it('formats UTC timestamps in IST and generates UUID v4 client_ids', () => {
    expect(formatIstDateTime('2026-12-27T12:00:00Z')).toContain('05:30');
    expect(generateClientUuid()).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
    );
  });
});

describe('Phase 5 SQL security checks', () => {
  const sql = fs.readFileSync(
    path.resolve(__dirname, '../../../../../backend/supabase/migrations/0007_expense_security.sql'),
    'utf8'
  );

  it('enforces client_id idempotency, owner immutability, and private storage bucket', () => {
    expect(sql).toContain('CREATE OR REPLACE FUNCTION public.save_manual_expense');
    expect(sql).toContain('ON CONFLICT (client_id) DO NOTHING');
    expect(sql).toContain('trg_prevent_transaction_owner_change');
    expect(sql).toContain("AND (storage.foldername(name))[1] = auth.uid()::text");
  });
});
