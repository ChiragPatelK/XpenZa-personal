import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import {
  ArrowLeft,
  Brain,
  Camera,
  Lock,
  MessageSquare,
  MessageSquareText,
  PiggyBank,
  Sparkles,
  Split,
} from 'lucide-react-native';
import { useAuth } from '../src/auth/AuthProvider';
import { Button, Card } from '../src/components';
import { useTheme } from '../src/theme/ThemeProvider';

const TOP_FEATURES = [
  {
    title: 'Scan Bill & Receipt Split',
    desc: 'Capture camera or gallery bills — AI extracts items, GST, discounts, and splits by category.',
    icon: Camera,
  },
  {
    title: 'Bank SMS Auto-Sync',
    desc: 'Reads bank & UPI alerts with on-device privacy masking. Never sends OTPs or personal chats.',
    icon: MessageSquare,
  },
  {
    title: 'Vendor Memory & Auto-Recognition',
    desc: 'Rename raw VPAs like yash@okhdfc once and XpenZa auto-detects and categorizes them next time.',
    icon: Brain,
  },
  {
    title: 'Natural Language Entry',
    desc: 'Log expenses in plain English, Hindi, or Hinglish like "Chai 40 aur auto 60".',
    icon: MessageSquareText,
  },
  {
    title: 'Family Expense Splitting',
    desc: 'Split any expense equally or with custom amounts while keeping Paid vs Share crystal clear.',
    icon: Split,
  },
  {
    title: 'Private Expenses',
    desc: 'Keep personal entries private within your family — others see only the amount, never details.',
    icon: Lock,
  },
  {
    title: 'Smart Budgets & Calendar Heatmap',
    desc: 'Track monthly category limits, daily safe allowance, and daily spending intensity.',
    icon: PiggyBank,
  },
  {
    title: 'Ask XpenZa AI',
    desc: 'Ask spending questions in English, Hindi, or Hinglish backed by verified family totals.',
    icon: Sparkles,
  },
];

export default function FeaturesShowcaseScreen() {
  const router = useRouter();
  const { session } = useAuth();
  const { theme } = useTheme();
  const { colors, fonts, radii, spacing } = theme;

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]}>
      <ScrollView
        contentContainerStyle={[
          styles.scroll,
          { padding: spacing.lg, gap: spacing.lg, paddingBottom: 40 },
        ]}
      >
        {session ? (
          <View style={styles.topRow}>
            <Button
              label="Back"
              variant="surface"
              icon={<ArrowLeft size={18} color={colors.text} strokeWidth={2.5} />}
              onPress={() => router.back()}
            />
          </View>
        ) : null}

        <View style={{ gap: 6 }}>
          <Text style={[styles.brand, { color: colors.text, fontFamily: fonts.bold }]}>
            XpenZa
          </Text>
          <Text style={[styles.headline, { color: colors.text, fontFamily: fonts.bold }]}>
            Every family expense, in one place.
          </Text>
          <Text style={[styles.sub, { color: colors.textMuted, fontFamily: fonts.medium }]}>
            Built for Indian households — fast capture, accurate splits, and complete privacy.
          </Text>
        </View>

        <View style={{ gap: spacing.sm }}>
          {TOP_FEATURES.map((f) => {
            const Icon = f.icon;
            return (
              <Card key={f.title} tone="surface">
                <View style={styles.featureRow}>
                  <View
                    style={[
                      styles.iconWrap,
                      { backgroundColor: colors.softPrimary, borderRadius: radii.md },
                    ]}
                  >
                    <Icon size={20} color={colors.primary} strokeWidth={2.2} />
                  </View>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={[styles.featTitle, { color: colors.text, fontFamily: fonts.bold }]}>
                      {f.title}
                    </Text>
                    <Text style={[styles.featDesc, { color: colors.textMuted, fontFamily: fonts.medium }]}>
                      {f.desc}
                    </Text>
                  </View>
                </View>
              </Card>
            );
          })}
        </View>

        {!session ? (
          <View style={{ gap: spacing.sm, marginTop: spacing.xs }}>
            <Button
              label="Log in"
              variant="primary"
              fullWidth
              testID="features-login-button"
              onPress={() =>
                router.push({ pathname: '/(auth)/sign-in', params: { mode: 'login' } })
              }
            />
            <Button
              label="Create account"
              variant="surface"
              fullWidth
              testID="features-signup-button"
              onPress={() =>
                router.push({ pathname: '/(auth)/sign-in', params: { mode: 'signup' } })
              }
            />
          </View>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { flexGrow: 1 },
  topRow: { flexDirection: 'row', alignItems: 'center' },
  brand: { fontSize: 32, letterSpacing: -0.7 },
  headline: { fontSize: 22, lineHeight: 28 },
  sub: { fontSize: 14, lineHeight: 20 },
  featureRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  iconWrap: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  featTitle: { fontSize: 15 },
  featDesc: { fontSize: 13, lineHeight: 18 },
});
