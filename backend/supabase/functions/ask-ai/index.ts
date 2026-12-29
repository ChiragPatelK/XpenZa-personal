// XpenZa Phase 14: Safe AI Chat & Monthly Summary Edge Function
// Deploy in Supabase Dashboard -> Edge Functions -> ask-ai
// Security: Chooses only from fixed permission-checked RPCs. No free-form SQL.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const DEFAULT_TEXT_MODEL_ORDER =
  'groq:openai/gpt-oss-20b,gemini:gemini-3.5-flash-lite,gemini:gemini-3.6-flash,groq:openai/gpt-oss-120b';

type ToolName =
  | 'spend_summary'
  | 'top_categories'
  | 'vendor_spend'
  | 'budget_status'
  | 'loans_summary'
  | 'upcoming_bills';

interface IntentPlan {
  tool: ToolName;
  range: 'today' | 'this_week' | 'this_month' | 'last_month';
  category_name: string | null;
  vendor_query: string | null;
  scope: 'family' | 'personal';
}

function canonicalizeCategory(name: string | null, categories: string[]): string | null {
  if (!name) return null;
  const clean = name.trim().toLowerCase();
  return categories.find((c) => c.toLowerCase() === clean) ?? null;
}

function getIstDateBounds(range: IntentPlan['range']): { start: string; end: string; monthKey: string } {
  const now = new Date();
  const istNow = new Date(now.getTime() + 5.5 * 60 * 60 * 1000);
  const y = istNow.getUTCFullYear();
  const m = istNow.getUTCMonth();
  const d = istNow.getUTCDate();

  const pad = (n: number) => String(n).padStart(2, '0');
  const monthKey = `${y}-${pad(m + 1)}`;

  if (range === 'today') {
    const day = `${y}-${pad(m + 1)}-${pad(d)}`;
    return { start: `${day}T00:00:00+05:30`, end: `${day}T23:59:59+05:30`, monthKey };
  }
  if (range === 'this_week') {
    const startDt = new Date(Date.UTC(y, m, d - 6));
    const sy = startDt.getUTCFullYear();
    const sm = pad(startDt.getUTCMonth() + 1);
    const sd = pad(startDt.getUTCDate());
    const ed = `${y}-${pad(m + 1)}-${pad(d)}`;
    return { start: `${sy}-${sm}-${sd}T00:00:00+05:30`, end: `${ed}T23:59:59+05:30`, monthKey };
  }
  if (range === 'last_month') {
    const lm = new Date(Date.UTC(y, m - 1, 1));
    const ly = lm.getUTCFullYear();
    const lmNum = lm.getUTCMonth() + 1;
    const lastDay = new Date(Date.UTC(ly, lmNum, 0)).getUTCDate();
    const lKey = `${ly}-${pad(lmNum)}`;
    return { start: `${lKey}-01T00:00:00+05:30`, end: `${lKey}-${pad(lastDay)}T23:59:59+05:30`, monthKey: lKey };
  }
  const lastDay = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return { start: `${monthKey}-01T00:00:00+05:30`, end: `${monthKey}-${pad(lastDay)}T23:59:59+05:30`, monthKey };
}

function localFallbackPlan(question: string, categories: string[]): IntentPlan {
  const q = question.toLowerCase();
  const range: IntentPlan['range'] = /\b(aaj|today)\b/.test(q)
    ? 'today'
    : /\b(week|hafte|7 days)\b/.test(q)
      ? 'this_week'
      : /\b(last month|pichle mahine)\b/.test(q)
        ? 'last_month'
        : 'this_month';
  const scope: IntentPlan['scope'] = /\b(mera|my|personal|maine)\b/.test(q) ? 'personal' : 'family';

  if (/\b(loan|udhar|owe|borrow|lend)\b/.test(q)) {
    return { tool: 'loans_summary', range, category_name: null, vendor_query: null, scope };
  }
  if (/\b(upcoming|reminder|due)\b/.test(q)) {
    return { tool: 'upcoming_bills', range, category_name: null, vendor_query: null, scope };
  }
  if (/\b(budget|limit|baki|left)\b/.test(q)) {
    return { tool: 'budget_status', range, category_name: null, vendor_query: null, scope };
  }
  if (/\b(top|highest|zyada|most|breakdown|categories)\b/.test(q)) {
    return { tool: 'top_categories', range, category_name: null, vendor_query: null, scope };
  }

  const matchedCat = categories.find((c) => q.includes(c.toLowerCase())) ?? null;
  return {
    tool: 'spend_summary',
    range,
    category_name: matchedCat,
    vendor_query: null,
    scope,
  };
}

async function callTextModel(params: {
  system: string;
  user: string;
  jsonMode: boolean;
  groqKey: string;
  geminiKey: string;
  modelOrder: string[];
}): Promise<string | null> {
  for (const spec of params.modelOrder.slice(0, 3)) {
    const [provider, ...rest] = spec.split(':');
    const modelName = rest.join(':');
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12_000);
    try {
      if (provider === 'groq' && params.groqKey) {
        const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
          method: 'POST',
          signal: controller.signal,
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${params.groqKey}` },
          body: JSON.stringify({
            model: modelName,
            temperature: 0.1,
            ...(params.jsonMode ? { response_format: { type: 'json_object' } } : {}),
            messages: [
              { role: 'system', content: params.system },
              { role: 'user', content: params.user },
            ],
          }),
        });
        if (res.ok) {
          const j = await res.json();
          const c = j?.choices?.[0]?.message?.content;
          if (typeof c === 'string' && c.trim()) return c.trim();
        }
      } else if (provider === 'gemini' && params.geminiKey) {
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelName)}:generateContent?key=${encodeURIComponent(params.geminiKey)}`;
        const res = await fetch(url, {
          method: 'POST',
          signal: controller.signal,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: params.system }] },
            contents: [{ role: 'user', parts: [{ text: params.user }] }],
            generationConfig: {
              temperature: 0.1,
              ...(params.jsonMode ? { responseMimeType: 'application/json' } : {}),
            },
          }),
        });
        if (res.ok) {
          const j = await res.json();
          const c = j?.candidates?.[0]?.content?.parts?.[0]?.text;
          if (typeof c === 'string' && c.trim()) return c.trim();
        }
      }
    } catch {
      // try next model
    } finally {
      clearTimeout(timer);
    }
  }
  return null;
}

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), { status: 405 });
  }
  const authHeader = req.headers.get('Authorization');
  if (!authHeader) {
    return new Response(JSON.stringify({ error: 'Missing authorization' }), { status: 401 });
  }

  const supabase = createClient(
    Deno.env.get('SUPABASE_URL') ?? '',
    Deno.env.get('SUPABASE_ANON_KEY') ?? '',
    { global: { headers: { Authorization: authHeader } } }
  );

  const { data: { user }, error: authErr } = await supabase.auth.getUser();
  if (authErr || !user) {
    return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401 });
  }

  let body: { mode?: unknown; question?: unknown; monthKey?: unknown };
  try {
    body = await req.json();
  } catch {
    return new Response(JSON.stringify({ error: 'Invalid JSON body' }), { status: 400 });
  }

  const modelOrder = (Deno.env.get('TEXT_MODEL_ORDER') || DEFAULT_TEXT_MODEL_ORDER)
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const groqKey = Deno.env.get('GROQ_API_KEY') ?? '';
  const geminiKey = Deno.env.get('GEMINI_API_KEY') ?? '';

  if (body.mode === 'monthly_summary') {
    const monthKey = typeof body.monthKey === 'string' && /^\d{4}-\d{2}$/.test(body.monthKey)
      ? body.monthKey
      : getIstDateBounds('this_month').monthKey;
    const [yStr, mStr] = monthKey.split('-');
    const lastDay = new Date(Date.UTC(Number(yStr), Number(mStr), 0)).getUTCDate();
    const start = `${monthKey}-01T00:00:00+05:30`;
    const end = `${monthKey}-${String(lastDay).padStart(2, '0')}T23:59:59+05:30`;

    const [
      { data: sumData, error: sumErr },
      { data: catData, error: catErr },
      { data: budData, error: budErr },
    ] = await Promise.all([
      supabase.rpc('ai_query_spend_summary', { p_start: start, p_end: end }),
      supabase.rpc('ai_query_top_categories', { p_start: start, p_end: end, p_limit: 5 }),
      supabase.rpc('ai_query_budget_status', { p_month_key: monthKey }),
    ]);

    if (sumErr || catErr || budErr) {
      const msg = sumErr?.message || catErr?.message || budErr?.message || 'Database query failed';
      return new Response(JSON.stringify({ error: `Unable to load financial summary: ${msg}` }), {
        status: 500,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const payload = { monthKey, summary: sumData, topCategories: catData, budgets: budData };
    const aiText = await callTextModel({
      system:
        'Summarize this household month strictly from the provided JSON numbers (in INR ₹). Include 2 short practical saving tips. Never invent numbers.',
      user: JSON.stringify(payload),
      jsonMode: false,
      groqKey,
      geminiKey,
      modelOrder,
    });

    const fallbackText =
      `Month ${monthKey}: Net spend ₹${Number(sumData?.net_spend ?? 0).toFixed(2)} across ${sumData?.expense_count ?? 0} expenses, Income ₹${Number(sumData?.income ?? 0).toFixed(2)}.`;
    const finalContent = aiText || fallbackText;

    await supabase
      .from('monthly_summaries')
      .upsert({ user_id: user.id, month: monthKey, content: finalContent }, { onConflict: 'user_id,month' });

    return new Response(JSON.stringify({ monthKey, summary: finalContent, data: payload }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const question = typeof body.question === 'string' ? body.question.trim() : '';
  if (!question || question.length > 400) {
    return new Response(JSON.stringify({ error: 'Question must be 1 to 400 characters' }), { status: 400 });
  }

  const { data: catRows } = await supabase.from('categories').select('name');
  const categories = (catRows ?? []).map((c: { name: string }) => c.name);

  const planRaw = await callTextModel({
    system: [
      'You are an intent router for an Indian family expense tracker.',
      'Understand ANY natural-language question in English, Hindi, or Hinglish, INCLUDING spelling typos (e.g., "fod"->"Food", "swigy"->"Swiggy", "iss mahine"->"this_month", "khana"->"Food").',
      'Return strict JSON for ONE query tool:',
      '{"tool":"spend_summary"|"top_categories"|"vendor_spend"|"budget_status"|"loans_summary"|"upcoming_bills","range":"today"|"this_week"|"this_month"|"last_month","category_name":string|null,"vendor_query":string|null,"scope":"family"|"personal"}',
      `Available categories (if the user asks about a category or its Hindi/typo equivalent, use tool="spend_summary" and pick the exact matching category_name): ${JSON.stringify(categories)}.`,
      'If the user asks about a specific merchant/brand (corrected for typos, e.g. "Swiggy", "Zomato", "Uber"), use tool="vendor_spend" with vendor_query.',
      'Default range is "this_month" and scope is "family" unless the user says my/mera/maine/personal.',
    ].join('\n'),
    user: `<question>${question}</question>`,
    jsonMode: true,
    groqKey,
    geminiKey,
    modelOrder,
  });

  let plan: IntentPlan = localFallbackPlan(question, categories);
  if (planRaw) {
    try {
      const p = JSON.parse(planRaw.replace(/^```json\s*/i, '').replace(/```$/i, '').trim()) as Partial<IntentPlan>;
      const validTools: ToolName[] = ['spend_summary', 'top_categories', 'vendor_spend', 'budget_status', 'loans_summary', 'upcoming_bills'];
      if (p.tool && validTools.includes(p.tool)) {
        const canonicalCat = canonicalizeCategory(p.category_name ?? null, categories);
        const vendorAsCat = canonicalizeCategory(p.vendor_query ?? null, categories);
        if (p.tool === 'vendor_spend' && vendorAsCat) {
          plan = {
            tool: 'spend_summary',
            range: p.range === 'today' || p.range === 'this_week' || p.range === 'last_month' ? p.range : 'this_month',
            category_name: vendorAsCat,
            vendor_query: null,
            scope: p.scope === 'personal' ? 'personal' : 'family',
          };
        } else {
          plan = {
            tool: p.tool,
            range: p.range === 'today' || p.range === 'this_week' || p.range === 'last_month' ? p.range : 'this_month',
            category_name: canonicalCat,
            vendor_query: typeof p.vendor_query === 'string' ? p.vendor_query.trim() : null,
            scope: p.scope === 'personal' ? 'personal' : 'family',
          };
        }
      }
    } catch {
      // keep fallback plan
    }
  }

  const bounds = getIstDateBounds(plan.range);
  let dbResult: Record<string, unknown> = {};
  let rpcError: string | null = null;

  if (plan.tool === 'spend_summary') {
    const { data, error } = await supabase.rpc('ai_query_spend_summary', {
      p_start: bounds.start,
      p_end: bounds.end,
      p_category_name: plan.category_name,
      p_scope: plan.scope,
    });
    if (error) rpcError = error.message;
    dbResult = (data as Record<string, unknown>) ?? {};
  } else if (plan.tool === 'top_categories') {
    const { data, error } = await supabase.rpc('ai_query_top_categories', {
      p_start: bounds.start,
      p_end: bounds.end,
      p_limit: 5,
    });
    if (error) rpcError = error.message;
    dbResult = (data as Record<string, unknown>) ?? {};
  } else if (plan.tool === 'vendor_spend') {
    const { data, error } = await supabase.rpc('ai_query_vendor_spend', {
      p_vendor_query: plan.vendor_query || '',
      p_start: bounds.start,
      p_end: bounds.end,
    });
    if (error) rpcError = error.message;
    dbResult = (data as Record<string, unknown>) ?? {};
    // If vendor search found nothing, also include category breakdown so AI can give a helpful answer
    if (!rpcError && dbResult.found === false) {
      const { data: fallbackCats, error: fbErr } = await supabase.rpc('ai_query_top_categories', {
        p_start: bounds.start,
        p_end: bounds.end,
        p_limit: 8,
      });
      if (fbErr) rpcError = fbErr.message;
      dbResult = { vendorSearch: dbResult, monthBreakdown: fallbackCats };
    }
  } else if (plan.tool === 'budget_status') {
    const { data, error } = await supabase.rpc('ai_query_budget_status', {
      p_month_key: bounds.monthKey,
    });
    if (error) rpcError = error.message;
    dbResult = (data as Record<string, unknown>) ?? {};
  } else if (plan.tool === 'loans_summary') {
    const { data, error } = await supabase.rpc('ai_query_loans_summary');
    if (error) rpcError = error.message;
    dbResult = (data as Record<string, unknown>) ?? {};
  } else {
    const { data, error } = await supabase.rpc('ai_query_upcoming_bills', { p_days: 7 });
    if (error) rpcError = error.message;
    dbResult = (data as Record<string, unknown>) ?? {};
  }

  if (rpcError) {
    return new Response(
      JSON.stringify({ error: `Database query failed (${plan.tool}): ${rpcError}` }),
      { status: 500, headers: { 'Content-Type': 'application/json' } }
    );
  }

  const answer = await callTextModel({
    system:
      'Answer the user question concisely in the same language (English, Hindi, or Hinglish) using ONLY the returned database JSON. Format currency as ₹. If nothing matches, say so clearly and never invent numbers.',
    user: `Question: ${question}\nDatabase result (${plan.tool}): ${JSON.stringify(dbResult)}`,
    jsonMode: false,
    groqKey,
    geminiKey,
    modelOrder,
  });

  return new Response(
    JSON.stringify({
      tool: plan.tool,
      answer: answer || `Query (${plan.tool}) returned: ${JSON.stringify(dbResult)}`,
      data: dbResult,
    }),
    { status: 200, headers: { 'Content-Type': 'application/json' } }
  );
});
