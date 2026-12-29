import React, { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { ArrowRight, ShieldCheck, Sparkles, Wallet } from 'lucide-react-native';
import { Button, Card } from '../src/components';
import { useTheme } from '../src/theme/ThemeProvider';

const SLIDES = [
  {
    tone: 'yellow' as const,
    title: 'Capture expenses in seconds',
    body: 'Log cash, type in English/Hindi/Hinglish, scan bills, share payment screenshots, sync bank SMS, or import CSV/PDF statements.',
    icon: (c: string) => <Wallet size={28} color={c} strokeWidth={2.5} />,
  },
  {
    tone: 'green' as const,
    title: 'Private by default, built for families',
    body: 'Every member keeps their own login. Private entries show only the amount to others—never the note, vendor, category, or receipt.',
    icon: (c: string) => <ShieldCheck size={28} color={c} strokeWidth={2.5} />,
  },
  {
    tone: 'blue' as const,
    title: 'Budgets, Insights & Ask AI',
    body: 'Track category budgets, get 80%/100% alerts, manage allowances & loans, and ask questions in plain English, Hindi, or Hinglish.',
    icon: (c: string) => <Sparkles size={28} color={c} strokeWidth={2.5} />,
  },
];

export default function OnboardingScreen() {
  const router = useRouter();
  const { theme } = useTheme();
  const { colors, fonts, spacing } = theme;
  const [step, setStep] = useState(0);

  const slide = SLIDES[step];
  const isLast = step === SLIDES.length - 1;

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]} edges={['top', 'bottom']}>
      <ScrollView contentContainerStyle={[styles.scroll, { padding: spacing.lg, gap: spacing.lg }]}>
        <Text style={[styles.brand, { color: colors.text, fontFamily: fonts.bold }]}>
          Welcome to XpenZa
        </Text>

        <Card tone={slide.tone}>
          <View style={{ gap: spacing.md, paddingVertical: spacing.md }}>
            {slide.icon(colors.onAccent)}
            <Text style={[styles.title, { color: colors.onAccent, fontFamily: fonts.bold }]}>
              {slide.title}
            </Text>
            <Text style={[styles.body, { color: colors.onAccent, fontFamily: fonts.medium }]}>
              {slide.body}
            </Text>
          </View>
        </Card>

        <Text style={[styles.stepText, { color: colors.textMuted, fontFamily: fonts.medium }]}>
          Step {step + 1} of {SLIDES.length}
        </Text>

        <Button
          label={isLast ? 'Get Started' : 'Next'}
          variant="primary"
          fullWidth
          icon={<ArrowRight size={18} color={colors.onAccent} strokeWidth={2.5} />}
          onPress={() => {
            if (isLast) router.back();
            else setStep((s) => s + 1);
          }}
        />
        <Button label="Skip" variant="surface" fullWidth onPress={() => router.back()} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { flexGrow: 1, justifyContent: 'center' },
  brand: { fontSize: 28 },
  title: { fontSize: 22 },
  body: { fontSize: 15, lineHeight: 22 },
  stepText: { fontSize: 13, textAlign: 'center' },
});
