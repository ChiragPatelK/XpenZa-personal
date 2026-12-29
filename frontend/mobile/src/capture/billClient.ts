import { supabase } from '../lib/supabase';

const SCAN_TIMEOUT_MS = 26_000;

export interface ScannedBillItem {
  name: string;
  amount: number;
  category_name: string;
}

export interface ScannedBillResult {
  readable: boolean;
  reason: string | null;
  vendor_name: string | null;
  occurred_at: string | null;
  items: ScannedBillItem[];
  tax_included_in_items: boolean;
  tax: number;
  service_charge: number;
  discount: number;
  round_off: number;
  bill_total: number;
}

export async function scanBillImage(params: {
  imageBase64: string;
  mimeType?: string;
}): Promise<{ bill: ScannedBillResult | null; error: string | null }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), SCAN_TIMEOUT_MS);

  try {
    const { data: sessionData } = await supabase.auth.getSession();
    const token = sessionData.session?.access_token;
    const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL ?? '';
    const supabaseAnonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? '';

    if (!token || !supabaseUrl || !supabaseAnonKey) {
      return { bill: null, error: 'Sign in and configure Supabase to scan bills.' };
    }

    const res = await fetch(`${supabaseUrl}/functions/v1/scan-bill`, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
        apikey: supabaseAnonKey,
      },
      body: JSON.stringify({
        imageBase64: params.imageBase64,
        mimeType: params.mimeType ?? 'image/jpeg',
      }),
    });

    const json = (await res.json().catch(() => ({}))) as {
      bill?: ScannedBillResult;
      error?: string;
    };

    if (!res.ok || !json.bill) {
      return {
        bill: null,
        error: json.error || 'Could not read bill right now. You can enter the expense manually.',
      };
    }

    return { bill: json.bill, error: null };
  } catch (err) {
    const isTimeout = err instanceof DOMException && err.name === 'AbortError';
    return {
      bill: null,
      error: isTimeout
        ? 'Bill scan timed out. Please try again or enter manually.'
        : 'No internet or scan error. You can enter the expense manually.',
    };
  } finally {
    clearTimeout(timer);
  }
}
