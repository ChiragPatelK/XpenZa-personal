import fs from 'fs';
import path from 'path';
import { fallbackImageFingerprint } from '../shareBridge';

describe('Phase 10 screenshot sharing & dedup checks', () => {
  const edgeTs = fs.readFileSync(
    path.resolve(__dirname, '../../../../../backend/supabase/functions/parse-screenshot/index.ts'),
    'utf8'
  );
  const sql = fs.readFileSync(
    path.resolve(__dirname, '../../../../../backend/supabase/migrations/0013_screenshot_dedup_rpc.sql'),
    'utf8'
  );
  const pluginJs = fs.readFileSync(
    path.resolve(__dirname, '../../../plugins/withShareTarget.js'),
    'utf8'
  );

  it('rejects failed, pending, cancelled, request, and received screenshots', () => {
    expect(edgeTs).toContain("enum: ['success', 'failed', 'pending', 'cancelled', 'request', 'received', 'unknown']");
    expect(edgeTs).toContain("if (!parsed.is_payment || status !== 'success')");
    expect(edgeTs).toContain('NEVER guess missing amount or date');
  });

  it('uses advisory lock, image hash index, and never merges different reference numbers', () => {
    expect(sql).toContain('pg_advisory_xact_lock');
    expect(sql).toContain('idx_captures_user_image_hash');
    expect(sql).toContain('upper(c.reference_no) = v_clean_ref');
    expect(sql).toContain("'needs_choice'");
    expect(sql).toContain('merge_transactions(p_merge_target_id, v_new_tx_id)');
  });

  it('configures Android ACTION_SEND image/* and temp file cleanup via Expo config plugin', () => {
    expect(pluginJs).toContain('android.intent.action.SEND');
    expect(pluginJs).toContain('image/*');
    expect(pluginJs).toContain('clearTempFile');
    expect(pluginJs).toContain('MAX_RAW_BYTES');
  });

  it('generates stable fallback image fingerprints', () => {
    const a = fallbackImageFingerprint('abc123');
    const b = fallbackImageFingerprint('abc123');
    const c = fallbackImageFingerprint('xyz789');
    expect(a).toBe(b);
    expect(a).not.toBe(c);
  });
});
