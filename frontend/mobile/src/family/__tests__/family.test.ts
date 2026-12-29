import fs from 'fs';
import path from 'path';
import {
  buildInviteLink,
  extractInviteCodeFromUrl,
  normalizeInviteCode,
  validateInviteCode,
} from '../invite';

describe('Family invite helpers', () => {
  it('normalizes and validates 8-character invite codes', () => {
    expect(normalizeInviteCode(' ab-cd 2345 ')).toBe('ABCD2345');
    expect(validateInviteCode('')).toBe('Invite code is required');
    expect(validateInviteCode('ABC')).toBe('Invite code must be 8 characters');
    expect(validateInviteCode('abcd2345')).toBeNull();
  });

  it('builds and extracts deep-link invite codes', () => {
    expect(buildInviteLink('abcd2345')).toBe('https://xpenza.app/join/ABCD2345');
    expect(extractInviteCodeFromUrl('https://xpenza.app/join/abcd2345')).toBe('ABCD2345');
    expect(extractInviteCodeFromUrl('xpenza://join/abcd2345')).toBe('ABCD2345');
    expect(extractInviteCodeFromUrl('xpenza://join/short')).toBeNull();
  });
});

describe('Phase 4 SQL security checks', () => {
  const rpcsSql = fs.readFileSync(
    path.resolve(__dirname, '../../../../../backend/supabase/migrations/0006_family_rpcs.sql'),
    'utf8'
  );

  it('revokes SECURITY DEFINER functions from PUBLIC and anon and sets safe search_path', () => {
    expect(rpcsSql).toContain('SET search_path = public, pg_temp');
    expect(rpcsSql).toContain('REVOKE ALL ON FUNCTION public.create_family(text, text) FROM PUBLIC, anon;');
    expect(rpcsSql).toContain('REVOKE ALL ON FUNCTION public.join_family_by_code(text, text) FROM PUBLIC, anon;');
    expect(rpcsSql).toContain('REVOKE ALL ON FUNCTION public.leave_family() FROM PUBLIC, anon;');
  });

  it('rate limits repeated wrong invite code attempts and scrubs private details on leave/remove', () => {
    expect(rpcsSql).toContain('CREATE TABLE IF NOT EXISTS public.invite_attempts');
    expect(rpcsSql).toContain('Too many wrong invite code attempts');
    expect(rpcsSql).toContain('AND is_private = true');
  });
});
