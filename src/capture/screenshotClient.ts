import { supabase } from '../lib/supabase';

const SCREENSHOT_TIMEOUT_MS = 26_000;

export interface ParsedScreenshotResult {
  accepted: boolean;
  rejection_reason: string | null;
  payment_status: string;
  amount: number | null;
  payee: string | null;
  occurred_at: string | null;
  reference_no: string | null;
  payment_method: string | null;
  category_name: string;
}

export async function parsePaymentScreenshot(params: {
  imageBase64: string;
  mimeType?: string;
}): Promise<{ screenshot: ParsedScreenshotResult | null; error: string | null }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), SCREENSHOT_TIMEOUT_MS);

  try {
    const { data: sessionData } = await supabase.auth.getSession();
    const token = sessionData.session?.access_token;
    const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL ?? '';
    const supabaseAnonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? '';

    if (!token || !supabaseUrl || !supabaseAnonKey) {
      return { screenshot: null, error: 'Sign in and configure Supabase first.' };
    }

    const res = await fetch(`${supabaseUrl}/functions/v1/parse-screenshot`, {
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
      screenshot?: ParsedScreenshotResult;
      error?: string;
    };

    if (!res.ok || !json.screenshot) {
      return {
        screenshot: null,
        error: json.error || 'Could not read screenshot. You can enter the expense manually.',
      };
    }

    return { screenshot: json.screenshot, error: null };
  } catch (err) {
    const isTimeout = err instanceof DOMException && err.name === 'AbortError';
    return {
      screenshot: null,
      error: isTimeout
        ? 'Screenshot scan timed out. Please retry or enter manually.'
        : 'No internet or scan error. You can enter the expense manually.',
    };
  } finally {
    clearTimeout(timer);
  }
}
