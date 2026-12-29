import React, { useState } from 'react';
import {
  LayoutAnimation,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  UIManager,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { ArrowLeft, ChevronDown, ChevronUp } from 'lucide-react-native';
import { useAuth } from '../src/auth/AuthProvider';
import { Button } from '../src/components';
import { useTheme } from '../src/theme/ThemeProvider';

if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

interface FeatureCardDef {
  id: string;
  title: string;
  subtitle: string;
  detail: string;
  bg: string;
  fg: string;
  subFg: string;
}

const WALLET_FEATURE_CARDS: FeatureCardDef[] = [
  {
    id: 'scan',
    title: 'Scan bill and split',
    subtitle: 'AI reads items, GST and discounts',
    detail:
      'Snap a photo of any Indian receipt or supermarket bill. XpenZa extracts line items, handles GST & round-off, groups by category, and lets you edit before saving.',
    bg: '#F59E0B',
    fg: '#111827',
    subFg: 'rgba(17,24,39,0.78)',
  },
  {
    id: 'sms',
    title: 'Bank SMS auto-sync',
    subtitle: 'On-device masking. No OTPs or chats sent',
    detail:
      'Reads only trusted bank & UPI alerts, masks account/card/phone numbers on-device before AI normalization, and detects duplicates by reference number.',
    bg: '#FACC15',
    fg: '#111827',
    subFg: 'rgba(17,24,39,0.78)',
  },
  {
    id: 'vendor',
    title: 'Vendor memory',
    subtitle: 'Rename yash@okhdfc once, remembered next time',
    detail:
      'Turn cryptic UPI handles into clean merchant names and assign a category once — every future expense from that merchant is auto-categorized automatically.',
    bg: '#22C55E',
    fg: '#052E16',
    subFg: 'rgba(5,46,22,0.8)',
  },
  {
    id: 'nle',
    title: 'Natural language entry',
    subtitle: 'English, Hindi or Hinglish',
    detail:
      'Type or paste everyday sentences like "Chai 40 aur auto 60" or "Paid 450 for petrol via UPI" and review structured drafts before saving.',
    bg: '#38BDF8',
    fg: '#082F49',
    subFg: 'rgba(8,47,73,0.8)',
  },
  {
    id: 'split',
    title: 'Family splitting',
    subtitle: 'Equal or custom. Paid vs share stays clear',
    detail:
      'Split any new or existing expense equally or by custom amounts. Family spending counts each bill once while tracking who paid and each member’s share.',
    bg: '#2563EB',
    fg: '#FFFFFF',
    subFg: 'rgba(255,255,255,0.86)',
  },
  {
    id: 'private',
    title: 'Private expenses',
    subtitle: 'Family sees the amount, never details',
    detail:
      'Mark personal entries Private so only you can view the note, category, vendor, and receipt — while keeping your personal dashboard accurate.',
    bg: '#7C3AED',
    fg: '#FFFFFF',
    subFg: 'rgba(255,255,255,0.86)',
  },
  {
    id: 'budgets',
    title: 'Budgets and heatmap',
    subtitle: 'Category limits and safe daily allowance',
    detail:
      'Set monthly limits per category, track your available daily allowance, and spot spending patterns with a 5-step calendar heatmap and treemap.',
    bg: '#BE123C',
    fg: '#FFFFFF',
    subFg: 'rgba(255,255,255,0.86)',
  },
  {
    id: 'ai',
    title: 'Ask XpenZa AI',
    subtitle: 'Answers from verified family totals',
    detail:
      'Ask questions like "Is mahine Food pe kitna kharcha hua?" or "Who paid the most this month?" and jump straight to the matching transactions.',
    bg: '#F8FAFC',
    fg: '#14171D',
    subFg: '#4B5563',
  },
];

export default function FeaturesShowcaseScreen() {
  const router = useRouter();
  const { session } = useAuth();
  const { theme } = useTheme();
  const { colors, fonts, radii, spacing } = theme;
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const toggleCard = (id: string) => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setExpandedId((prev) => (prev === id ? null : id));
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]}>
      <ScrollView
        contentContainerStyle={[
          styles.scroll,
          { padding: spacing.lg, gap: spacing.md, paddingBottom: 40 },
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

        {/* Hero Heading */}
        <View style={{ gap: 6 }}>
          <Text style={[styles.brand, { color: colors.text, fontFamily: fonts.bold }]}>
            XpenZa
          </Text>
          <Text style={[styles.sub, { color: colors.textMuted, fontFamily: fonts.medium }]}>
            Every family expense, in one place. Built for Indian households: fast capture,
            accurate splits, and complete privacy.
          </Text>
        </View>

        {/* Top Auth Actions */}
        {!session ? (
          <View style={{ flexDirection: 'row', gap: spacing.sm }}>
            <Pressable
              testID="features-signup-button"
              onPress={() =>
                router.push({ pathname: '/(auth)/sign-in', params: { mode: 'signup' } })
              }
              style={[styles.primaryCta, { backgroundColor: colors.text, flex: 1 }]}
            >
              <Text style={[styles.primaryCtaText, { color: colors.background, fontFamily: fonts.bold }]}>
                Create account
              </Text>
            </Pressable>
            <Pressable
              testID="features-login-button"
              onPress={() =>
                router.push({ pathname: '/(auth)/sign-in', params: { mode: 'login' } })
              }
              style={[
                styles.secondaryCta,
                { backgroundColor: colors.surface, borderColor: colors.border, flex: 1 },
              ]}
            >
              <Text style={[styles.secondaryCtaText, { color: colors.text, fontFamily: fonts.bold }]}>
                Log in
              </Text>
            </Pressable>
          </View>
        ) : null}

        {/* Live Natural-Language Preview Card */}
        <View
          style={[
            styles.previewCard,
            {
              backgroundColor: colors.surface,
              borderColor: colors.border,
              borderRadius: radii.xl,
            },
          ]}
        >
          <Text style={[styles.previewEyebrow, { color: colors.textMuted, fontFamily: fonts.medium }]}>
            You type
          </Text>
          <Text style={[styles.previewSentence, { color: colors.text, fontFamily: fonts.bold }]}>
            Chai 40 aur auto 60
          </Text>
          <View style={[styles.previewRow, { borderTopColor: colors.border }]}>
            <Text style={[styles.previewItem, { color: colors.text, fontFamily: fonts.medium }]}>
              Chai
            </Text>
            <Text style={[styles.previewAmt, { color: colors.text, fontFamily: fonts.bold }]}>
              ₹40
            </Text>
          </View>
          <View style={[styles.previewRow, { borderTopColor: colors.border }]}>
            <Text style={[styles.previewItem, { color: colors.text, fontFamily: fonts.medium }]}>
              Auto
            </Text>
            <Text style={[styles.previewAmt, { color: colors.text, fontFamily: fonts.bold }]}>
              ₹60
            </Text>
          </View>
        </View>

        {/* Apple Wallet Stacked Expandable Feature Cards */}
        <View style={{ marginTop: 4 }}>
          {WALLET_FEATURE_CARDS.map((card, idx) => {
            const isExpanded = expandedId === card.id;
            return (
              <Pressable
                key={card.id}
                onPress={() => toggleCard(card.id)}
                accessibilityRole="button"
                accessibilityState={{ expanded: isExpanded }}
                style={[
                  styles.walletCard,
                  {
                    backgroundColor: card.bg,
                    marginTop: idx === 0 ? 0 : -14,
                    zIndex: idx + 1,
                    paddingBottom: idx === WALLET_FEATURE_CARDS.length - 1 || isExpanded ? 18 : 26,
                  },
                ]}
              >
                <View style={styles.cardHeaderRow}>
                  <View style={{ flex: 1, gap: 3 }}>
                    <Text style={[styles.cardTitle, { color: card.fg, fontFamily: fonts.bold }]}>
                      {card.title}
                    </Text>
                    <Text style={[styles.cardSub, { color: card.subFg, fontFamily: fonts.medium }]}>
                      {card.subtitle}
                    </Text>
                  </View>
                  {isExpanded ? (
                    <ChevronUp size={18} color={card.fg} />
                  ) : (
                    <ChevronDown size={18} color={card.subFg} />
                  )}
                </View>

                {isExpanded ? (
                  <Text
                    style={[
                      styles.cardDetail,
                      { color: card.fg, fontFamily: fonts.medium },
                    ]}
                  >
                    {card.detail}
                  </Text>
                ) : null}
              </Pressable>
            );
          })}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { flexGrow: 1 },
  topRow: { flexDirection: 'row', alignItems: 'center' },
  brand: { fontSize: 34, letterSpacing: -0.8 },
  sub: { fontSize: 15, lineHeight: 22 },
  previewCard: {
    padding: 16,
    borderWidth: 1,
    gap: 8,
  },
  previewEyebrow: { fontSize: 12 },
  previewSentence: { fontSize: 20, marginBottom: 4 },
  previewRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingTop: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  previewItem: { fontSize: 15 },
  previewAmt: { fontSize: 15 },
  walletCard: {
    borderRadius: 20,
    paddingHorizontal: 18,
    paddingTop: 15,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: -2 },
    shadowOpacity: 0.16,
    shadowRadius: 6,
    elevation: 4,
  },
  cardHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  cardTitle: { fontSize: 16 },
  cardSub: { fontSize: 13 },
  cardDetail: {
    marginTop: 10,
    fontSize: 13,
    lineHeight: 19,
  },
  primaryCta: {
    height: 52,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryCtaText: { fontSize: 16 },
  secondaryCta: {
    height: 52,
    borderRadius: 16,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryCtaText: { fontSize: 16 },
});
