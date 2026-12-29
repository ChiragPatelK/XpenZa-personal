// Run 30 English/Hindi/Hinglish test sentences against each configured text model via Supabase Edge Function.
// Usage:
//   $env:SUPABASE_URL="https://..."; $env:SUPABASE_ANON_KEY="..."; $env:TEST_EMAIL="..."; $env:TEST_PASSWORD="..."
//   node scripts/benchmark_text_models.mjs

const MODELS = (
  process.env.TEXT_MODEL_ORDER ||
  'groq:openai/gpt-oss-20b,gemini:gemini-3.5-flash-lite,gemini:gemini-3.6-flash,groq:openai/gpt-oss-120b'
)
  .split(',')
  .map((m) => m.trim())
  .filter(Boolean);

const SENTENCES = [
  { s: 'Spent 250 on lunch at cafe', amt: 250, cat: 'Food', off: 0 },
  { s: 'Paid 1200 for petrol yesterday', amt: 1200, cat: 'Fuel', off: -1 },
  { s: 'Groceries 845.50 at Blinkit', amt: 845.5, cat: 'Groceries', off: 0 },
  { s: 'Uber ride 180', amt: 180, cat: 'Travel', off: 0 },
  { s: 'Electricity bill 1450 via UPI', amt: 1450, cat: 'Bills', off: 0 },
  { s: 'Bought medicine 320', amt: 320, cat: 'Health', off: 0 },
  { s: 'Movie tickets 600', amt: 600, cat: 'Entertainment', off: 0 },
  { s: 'School books 450 and shirt 900', amt: 450, cat: 'Education', off: 0 },
  { s: 'Amazon shopping 1999', amt: 1999, cat: 'Shopping', off: 0 },
  { s: 'Paid for lunch', amt: null, cat: 'Food', off: 0 },
  { s: '200 पेट्रोल पर खर्च', amt: 200, cat: 'Fuel', off: 0 },
  { s: 'कल 150 चाय और नाश्ता', amt: 150, cat: 'Food', off: -1 },
  { s: '80 दूध का बिल', amt: 80, cat: 'Groceries', off: 0 },
  { s: 'मेट्रो टिकट 60', amt: 60, cat: 'Travel', off: 0 },
  { s: 'बिजली बिल 1800', amt: 1800, cat: 'Bills', off: 0 },
  { s: 'दवाई 420 नकद', amt: 420, cat: 'Health', off: 0 },
  { s: 'कपड़े 1500', amt: 1500, cat: 'Clothing', off: 0 },
  { s: 'स्कूल फीस 2500', amt: 2500, cat: 'Education', off: 0 },
  { s: 'सब्जी और दूध 300', amt: null, cat: 'Groceries', off: 0 },
  { s: 'सिनेमा 500', amt: 500, cat: 'Entertainment', off: 0 },
  { s: '200 petrol pe kharcha kiya', amt: 200, cat: 'Fuel', off: 0 },
  { s: 'kal 120 chai aur 450 metro', amt: 120, cat: 'Food', off: -1 },
  { s: 'Raju tapri 40', amt: 40, cat: 'Food', off: 0 },
  { s: 'Jio recharge 299 UPI se', amt: 299, cat: 'Bills', off: 0 },
  { s: 'Swiggy se 340 ka khana', amt: 340, cat: 'Food', off: 0 },
  { s: 'kal auto mein 70 diye', amt: 70, cat: 'Travel', off: -1 },
  { s: 'kirana 650 cash', amt: 650, cat: 'Groceries', off: 0 },
  { s: 'dawai ke 210 lage', amt: 210, cat: 'Health', off: 0 },
  { s: 'cleaning detergent 190', amt: 190, cat: 'Household', off: 0 },
  { s: 'random kharcha 100', amt: 100, cat: 'Other', off: 0 },
];

async function main() {
  const SUPABASE_URL = process.env.SUPABASE_URL;
  const SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY;
  const TEST_EMAIL = process.env.TEST_EMAIL;
  const TEST_PASSWORD = process.env.TEST_PASSWORD;
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY || !TEST_EMAIL || !TEST_PASSWORD) {
    console.error('Set SUPABASE_URL, SUPABASE_ANON_KEY, TEST_EMAIL, TEST_PASSWORD first.');
    process.exit(1);
  }

  const authRes = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: SUPABASE_ANON_KEY },
    body: JSON.stringify({ email: TEST_EMAIL, password: TEST_PASSWORD }),
  });
  const authJson = await authRes.json();
  const token = authJson.access_token;
  if (!token) {
    console.error('Sign-in failed:', authJson);
    process.exit(1);
  }

  console.log('| Model | Passed | Accuracy | Avg ms |');
  console.log('|---|---|---|---|');

  for (const model of MODELS) {
    let passed = 0;
    let totalMs = 0;
    for (const tc of SENTENCES) {
      const t0 = Date.now();
      const res = await fetch(`${SUPABASE_URL}/functions/v1/parse-expense-text`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
          apikey: SUPABASE_ANON_KEY,
        },
        body: JSON.stringify({ sentence: tc.s, modelOverride: model }),
      });
      totalMs += Date.now() - t0;
      if (!res.ok) continue;
      const json = await res.json();
      const d = json.drafts?.[0];
      if (d && d.amount === tc.amt && d.category_name === tc.cat && d.day_offset === tc.off) {
        passed++;
      }
    }
    const pct = Math.round((passed / SENTENCES.length) * 100);
    const avg = Math.round(totalMs / SENTENCES.length);
    console.log(`| ${model} | ${passed}/30 | ${pct}% | ${avg} |`);
  }
}

main();
