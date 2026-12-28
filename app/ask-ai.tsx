import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { ArrowLeft, Send, Sparkles } from 'lucide-react-native';
import { useAuth } from '../src/auth/AuthProvider';
import { getIstMonthKey } from '../src/budgets/calculations';
import { Button, Card, Chip, Input } from '../src/components';
import { useExpenses } from '../src/expenses/ExpensesProvider';
import {
  computeMonthForecast,
  detectPriceHikes,
  detectUnusualSpend,
} from '../src/insights/insights';
import { supabase } from '../src/lib/supabase';
import { useTheme } from '../src/theme/ThemeProvider';
import type { BillReminder } from '../src/types/database';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
}

const SAMPLE_PROMPTS = [
  'How much did we spend this month?',
  'Is mahine Food pe kitna kharcha hua?',
  'What are my upcoming bills?',
  'Show my loan balance',
];

export default function AskAiScreen() {
  const router = useRouter();
  const { theme } = useTheme();
  const { colors, fonts, spacing } = theme;
  const { user } = useAuth();
  const { expenses } = useExpenses();

  const [question, setQuestion] = useState('');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [asking, setAsking] = useState(false);
  const [summaryText, setSummaryText] = useState<string | null>(null);
  const [summarizing, setSummarizing] = useState(false);
  const [reminders, setReminders] = useState<BillReminder[]>([]);
  const msgSeqRef = useRef(0);

  useEffect(() => {
    let active = true;
    if (!user?.id) return;
    supabase
      .from('bill_reminders')
      .select('*')
      .eq('user_id', user.id)
      .then(({ data }) => {
        if (active && Array.isArray(data)) {
          setReminders(data as BillReminder[]);
        }
      });
    return () => {
      active = false;
    };
  }, [user?.id]);

  const monthKey = getIstMonthKey();
  const insights = useMemo(() => {
    const unusual = detectUnusualSpend(expenses, user?.id ?? null);
    const hikes = detectPriceHikes(expenses, user?.id ?? null);
    const forecast = computeMonthForecast({
      transactions: expenses,
      reminders,
      monthKey,
    });
    return { unusual, hikes, forecast };
  }, [expenses, reminders, user?.id, monthKey]);

  const handleAsk = async (qOverride?: string) => {
    const q = (qOverride ?? question).trim();
    if (!q || asking) return;
    if (!qOverride) setQuestion('');

    msgSeqRef.current += 1;
    const userMsg: ChatMessage = { id: `u-${msgSeqRef.current}`, role: 'user', text: q };
    setMessages((prev) => [...prev, userMsg]);
    setAsking(true);

    try {
      const { data, error } = await supabase.functions.invoke('ask-ai', {
        body: { mode: 'chat', question: q },
      });
      const reply =
        error || !data?.answer
          ? 'Could not reach AI right now. Please try again.'
          : String(data.answer);
      msgSeqRef.current += 1;
      setMessages((prev) => [
        ...prev,
        { id: `a-${msgSeqRef.current}`, role: 'assistant', text: reply },
      ]);
    } finally {
      setAsking(false);
    }
  };

  const handleMonthlySummary = async () => {
    if (summarizing) return;
    setSummarizing(true);
    try {
      const { data, error } = await supabase.functions.invoke('ask-ai', {
        body: { mode: 'monthly_summary', monthKey },
      });
      if (!error && data?.summary) {
        setSummaryText(String(data.summary));
      } else {
        setSummaryText('Could not generate monthly summary right now.');
      }
    } finally {
      setSummarizing(false);
    }
  };

  return (
    <SafeAreaView
      style={[styles.safe, { backgroundColor: colors.background }]}
      edges={['top', 'bottom']}
    >
      <ScrollView
        contentContainerStyle={[
          styles.scroll,
          { padding: spacing.lg, gap: spacing.lg, paddingBottom: spacing.xxl },
        ]}
      >
        <View style={styles.headerRow}>
          <Button
            label="Back"
            variant="surface"
            icon={<ArrowLeft size={18} color={colors.text} strokeWidth={2.5} />}
            onPress={() => router.back()}
          />
          <Text style={[styles.title, { color: colors.text, fontFamily: fonts.bold }]}>
            Ask AI &amp; Insights
          </Text>
        </View>

        <Card tone="yellow">
          <View style={{ gap: spacing.xs }}>
            <Text style={[styles.cardTitle, { color: colors.onAccent, fontFamily: fonts.bold }]}>
              Month-end forecast ({monthKey})
            </Text>
            <Text style={[styles.body, { color: colors.onAccent, fontFamily: fonts.medium }]}>
              Projected spend: ₹{(insights.forecast.projectedTotalPaise / 100).toFixed(0)} (₹
              {(insights.forecast.spendSoFarPaise / 100).toFixed(0)} so far ·{' '}
              {insights.forecast.daysLeft} days left)
            </Text>
            {insights.unusual.length > 0 ? (
              <Text style={[styles.body, { color: colors.onAccent, fontFamily: fonts.bold }]}>
                Unusual spend: {insights.unusual[0].categoryName} ₹
                {insights.unusual[0].amount} ({insights.unusual[0].ratio}× median)
              </Text>
            ) : null}
            {insights.hikes.length > 0 ? (
              <Text style={[styles.body, { color: colors.onAccent, fontFamily: fonts.bold }]}>
                Price hike: {insights.hikes[0].vendor} ₹{insights.hikes[0].previousAmount} → ₹
                {insights.hikes[0].latestAmount}
              </Text>
            ) : null}
          </View>
        </Card>

        <Card tone="surface">
          <View style={{ gap: spacing.sm }}>
            <Button
              label={summarizing ? 'Generating...' : `Generate ${monthKey} Summary & Tips`}
              variant="blue"
              fullWidth
              loading={summarizing}
              icon={<Sparkles size={18} color={colors.onAccent} strokeWidth={2.5} />}
              onPress={() => void handleMonthlySummary()}
            />
            {summaryText ? (
              <Text style={[styles.body, { color: colors.text, fontFamily: fonts.medium }]}>
                {summaryText}
              </Text>
            ) : null}
          </View>
        </Card>

        <View style={styles.chipRow}>
          {SAMPLE_PROMPTS.map((p) => (
            <Chip key={p} label={p} onPress={() => void handleAsk(p)} />
          ))}
        </View>

        {messages.map((m) => (
          <Card key={m.id} tone={m.role === 'user' ? 'green' : 'surface'}>
            <Text
              style={[
                styles.body,
                {
                  color: m.role === 'user' ? colors.onAccent : colors.text,
                  fontFamily: m.role === 'user' ? fonts.bold : fonts.medium,
                },
              ]}
            >
              {m.text}
            </Text>
          </Card>
        ))}

        <View style={{ gap: spacing.sm }}>
          <Input
            label="Ask in English, Hindi, or Hinglish"
            value={question}
            onChangeText={setQuestion}
            placeholder="e.g. Is mahine Food pe kitna kharcha hua?"
          />
          <Button
            label={asking ? 'Thinking...' : 'Ask AI'}
            variant="primary"
            fullWidth
            loading={asking}
            icon={<Send size={18} color={colors.onAccent} strokeWidth={2.5} />}
            onPress={() => void handleAsk()}
          />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { flexGrow: 1 },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  title: { fontSize: 22 },
  cardTitle: { fontSize: 16 },
  body: { fontSize: 14, lineHeight: 20 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
