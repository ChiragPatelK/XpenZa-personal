import { useEffect, useState } from 'react';
import { AccessibilityInfo, LayoutAnimation, Platform, Pressable, StyleSheet, Text, UIManager, View } from 'react-native';
import { ChevronDown, ChevronUp } from 'lucide-react-native';
import { useTheme } from '../theme/ThemeProvider';

if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

export interface WalletStackCard {
  id: string;
  eyebrow: string;
  title: string;
  amountText: string;
  subtitle: string;
  tone: 'primary' | 'secondary' | 'neutral';
  details?: string;
  onPressAction?: () => void;
  actionLabel?: string;
}

export interface WalletStackProps {
  cards: WalletStackCard[];
}

/**
 * Apple Wallet-inspired restrained stack of financial cards.
 * Primary card is always expanded; secondary cards stack cleanly underneath
 * and expand on tap with smooth LayoutAnimation.
 */
export function WalletStack({ cards }: WalletStackProps) {
  const { theme } = useTheme();
  const { colors, fonts, radii, spacing } = theme;
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [reduceMotion, setReduceMotion] = useState(false);

  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled()
      .then(setReduceMotion)
      .catch(() => {});
  }, []);

  if (cards.length === 0) return null;

  const toggleExpand = (id: string) => {
    if (!reduceMotion) {
      LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    }
    setExpandedId((prev) => (prev === id ? null : id));
  };

  return (
    <View style={styles.stack}>
      {cards.map((card, index) => {
        const isPrimary = index === 0;
        const isExpanded = isPrimary || expandedId === card.id;
        const bg =
          card.tone === 'primary'
            ? colors.walletCard
            : card.tone === 'secondary'
              ? colors.walletCardAlt
              : colors.surface;
        const fg =
          card.tone === 'primary'
            ? colors.walletCardText
            : colors.text;
        const muted =
          card.tone === 'primary'
            ? 'rgba(255,255,255,0.78)'
            : colors.textMuted;

        return (
          <Pressable
            key={card.id}
            accessibilityRole={isPrimary ? 'summary' : 'button'}
            accessibilityLabel={`${card.title}: ${card.amountText}`}
            accessibilityState={isPrimary ? undefined : { expanded: isExpanded }}
            onPress={() => {
              if (!isPrimary) toggleExpand(card.id);
            }}
            style={[
              styles.card,
              {
                backgroundColor: bg,
                borderRadius: radii.xl,
                padding: spacing.lg,
                marginTop: index === 0 ? 0 : -10,
                borderColor: card.tone === 'neutral' ? colors.border : 'transparent',
                borderWidth: card.tone === 'neutral' ? 1 : 0,
                shadowColor: colors.shadow,
              },
            ]}
          >
            <View style={styles.topRow}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.eyebrow, { color: muted, fontFamily: fonts.medium }]}>
                  {card.eyebrow}
                </Text>
                <Text style={[styles.title, { color: fg, fontFamily: fonts.bold }]}>
                  {card.title}
                </Text>
              </View>
              {!isPrimary ? (
                <View style={styles.chevronRow}>
                  <Text style={[styles.collapsedAmt, { color: fg, fontFamily: fonts.bold }]}>
                    {card.amountText}
                  </Text>
                  {isExpanded ? (
                    <ChevronUp size={18} color={muted} strokeWidth={2.2} />
                  ) : (
                    <ChevronDown size={18} color={muted} strokeWidth={2.2} />
                  )}
                </View>
              ) : null}
            </View>

            {isExpanded ? (
              <View style={{ marginTop: isPrimary ? spacing.md : spacing.sm, gap: 4 }}>
                {isPrimary ? (
                  <Text
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    style={[styles.heroAmount, { color: fg, fontFamily: fonts.bold }]}
                  >
                    {card.amountText}
                  </Text>
                ) : null}
                <Text style={[styles.subtitle, { color: muted, fontFamily: fonts.medium }]}>
                  {card.subtitle}
                </Text>
                {card.details ? (
                  <Text style={[styles.details, { color: muted, fontFamily: fonts.regular }]}>
                    {card.details}
                  </Text>
                ) : null}
                {card.onPressAction && card.actionLabel ? (
                  <Pressable
                    onPress={card.onPressAction}
                    style={[styles.actionLink, { marginTop: spacing.xs }]}
                  >
                    <Text
                      style={[
                        styles.actionText,
                        { color: card.tone === 'primary' ? colors.yellow : colors.primary, fontFamily: fonts.bold },
                      ]}
                    >
                      {card.actionLabel}
                    </Text>
                  </Pressable>
                ) : null}
              </View>
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  stack: {
    gap: 0,
  },
  card: {
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08,
    shadowRadius: 12,
    elevation: 3,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  eyebrow: {
    fontSize: 12,
    letterSpacing: 0.3,
  },
  title: {
    fontSize: 17,
    marginTop: 2,
  },
  chevronRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  collapsedAmt: {
    fontSize: 16,
    fontVariant: ['tabular-nums'],
  },
  heroAmount: {
    fontSize: 36,
    lineHeight: 42,
    fontVariant: ['tabular-nums'],
  },
  subtitle: {
    fontSize: 14,
  },
  details: {
    fontSize: 13,
  },
  actionLink: {
    alignSelf: 'flex-start',
    paddingVertical: 4,
  },
  actionText: {
    fontSize: 14,
  },
});
