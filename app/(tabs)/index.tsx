import React, { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LogOut, Moon, Sparkles, Sun, Wallet } from 'lucide-react-native';
import { useAuth } from '../../src/auth/AuthProvider';
import {
  Amount,
  BottomSheet,
  Button,
  Card,
  Chip,
  EmptyState,
  Input,
  Toast,
} from '../../src/components';
import { useTheme } from '../../src/theme/ThemeProvider';

const SAMPLE_CHIPS = ['Food', 'Fuel', 'Groceries', 'Travel', 'Bills'] as const;

export default function HomePreviewScreen() {
  const { theme, mode, toggleMode } = useTheme();
  const { user, profile, signOut } = useAuth();
  const { colors, fonts, spacing } = theme;

  const [selectedChip, setSelectedChip] = useState<string>('Fuel');
  const [note, setNote] = useState('');
  const [showErrorInput, setShowErrorInput] = useState(false);
  const [toastVisible, setToastVisible] = useState(false);
  const [toastText, setToastText] = useState('Expense saved to preview');
  const [sheetVisible, setSheetVisible] = useState(false);

  const triggerToast = (msg: string) => {
    setToastText(msg);
    setToastVisible(true);
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]} edges={['top']}>
      <ScrollView
        contentContainerStyle={[
          styles.scroll,
          { padding: spacing.lg, gap: spacing.xl, paddingBottom: spacing.xxl },
        ]}
      >
        <View style={styles.headerRow}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.brand, { color: colors.text, fontFamily: fonts.bold }]}>
              XpenZa
            </Text>
            <Text style={[styles.subtitle, { color: colors.textMuted, fontFamily: fonts.medium }]}>
              {profile?.name || user?.email || 'Signed in'} · {mode}
            </Text>
          </View>
          <View style={styles.headerActions}>
            <Button
              label={mode === 'dark' ? 'Light' : 'Dark'}
              variant="primary"
              testID="theme-toggle-button"
              icon={
                mode === 'dark' ? (
                  <Sun size={18} color={colors.onAccent} strokeWidth={2.5} />
                ) : (
                  <Moon size={18} color={colors.onAccent} strokeWidth={2.5} />
                )
              }
              onPress={toggleMode}
            />
            <Button
              label="Log out"
              variant="surface"
              testID="logout-button"
              icon={<LogOut size={18} color={colors.text} strokeWidth={2.5} />}
              onPress={() => void signOut()}
            />
          </View>
        </View>

        <Card tone="yellow">
          <Text style={[styles.sectionTag, { color: colors.onAccent, fontFamily: fonts.bold }]}>
            AMOUNT &amp; DEVANAGARI
          </Text>
          <Amount value={124500} size="hero" onAccentBackground />
          <View style={styles.amountRow}>
            <Amount value={2450.5} size="lg" polarity="expense" showSign onAccentBackground />
            <Amount value={15000} size="lg" polarity="income" showSign onAccentBackground />
          </View>
          <Text
            style={[
              styles.devanagariSample,
              { color: colors.onAccent, fontFamily: fonts.devanagariBold },
            ]}
          >
            ₹200 पेट्रोल पर खर्च · 200 petrol pe kharcha kiya
          </Text>
        </Card>

        <View style={{ gap: spacing.md }}>
          <Text style={[styles.sectionTitle, { color: colors.text, fontFamily: fonts.bold }]}>
            Buttons
          </Text>
          <View style={styles.wrapRow}>
            <Button label="Primary" variant="primary" onPress={() => triggerToast('Primary tapped')} />
            <Button label="Blue" variant="blue" onPress={() => triggerToast('Blue tapped')} />
            <Button label="Green" variant="green" onPress={() => triggerToast('Green tapped')} />
            <Button label="Pink" variant="pink" onPress={() => triggerToast('Pink tapped')} />
            <Button label="Red" variant="red" onPress={() => triggerToast('Red tapped')} />
            <Button label="Surface" variant="surface" onPress={() => triggerToast('Surface tapped')} />
            <Button label="Disabled" disabled onPress={() => {}} />
            <Button label="Loading" loading onPress={() => {}} />
          </View>
        </View>

        <View style={{ gap: spacing.md }}>
          <Text style={[styles.sectionTitle, { color: colors.text, fontFamily: fonts.bold }]}>
            Chips
          </Text>
          <View style={styles.wrapRow}>
            {SAMPLE_CHIPS.map((chip) => (
              <Chip
                key={chip}
                label={chip}
                selected={selectedChip === chip}
                tone="blue"
                onPress={() => setSelectedChip(chip)}
              />
            ))}
          </View>
        </View>

        <View style={{ gap: spacing.md }}>
          <Text style={[styles.sectionTitle, { color: colors.text, fontFamily: fonts.bold }]}>
            Inputs
          </Text>
          <Input
            label="Expense note"
            placeholder="e.g. 200 petrol pe kharcha kiya"
            value={note}
            onChangeText={setNote}
            hint="Supports English, Hindi, and Hinglish"
          />
          <Input
            label="Amount (validation preview)"
            placeholder="Enter amount in INR"
            keyboardType="numeric"
            error={showErrorInput ? 'Amount must be greater than ₹0' : undefined}
          />
          <Button
            label={showErrorInput ? 'Clear input error' : 'Preview input error'}
            variant="secondary"
            onPress={() => setShowErrorInput((prev) => !prev)}
          />
        </View>

        <View style={{ gap: spacing.md }}>
          <Text style={[styles.sectionTitle, { color: colors.text, fontFamily: fonts.bold }]}>
            Cards &amp; accents
          </Text>
          <View style={{ gap: spacing.md }}>
            <Card tone="surface">
              <Text style={[styles.cardTitle, { color: colors.text, fontFamily: fonts.bold }]}>
                Surface card
              </Text>
              <Text style={[styles.cardBody, { color: colors.textMuted, fontFamily: fonts.regular }]}>
                High-contrast 3px border with 4px hard offset shadow and zero blur.
              </Text>
            </Card>
            <Card tone="blue">
              <Text style={[styles.cardTitle, { color: colors.onAccent, fontFamily: fonts.bold }]}>
                Blue accent card
              </Text>
              <Text style={[styles.cardBody, { color: colors.onAccent, fontFamily: fonts.medium }]}>
                Text on accent blocks stays pure black for crisp readability.
              </Text>
            </Card>
            <Card tone="green">
              <Text style={[styles.cardTitle, { color: colors.onAccent, fontFamily: fonts.bold }]}>
                Green accent card · On track
              </Text>
            </Card>
            <Card tone="red">
              <Text style={[styles.cardTitle, { color: colors.onAccent, fontFamily: fonts.bold }]}>
                Red accent card · Over by ₹450
              </Text>
            </Card>
          </View>
        </View>

        <View style={{ gap: spacing.md }}>
          <Text style={[styles.sectionTitle, { color: colors.text, fontFamily: fonts.bold }]}>
            Toast &amp; bottom sheet
          </Text>
          <View style={styles.wrapRow}>
            <Button
              label="Show toast"
              variant="green"
              onPress={() => triggerToast('Added ₹200 for Fuel')}
            />
            <Button
              label="Open bottom sheet"
              variant="pink"
              icon={<Sparkles size={18} color={colors.onAccent} strokeWidth={2.5} />}
              onPress={() => setSheetVisible(true)}
            />
          </View>
          <Toast
            visible={toastVisible}
            tone="green"
            message={toastText}
            actionLabel="Undo"
            onAction={() => {
              setToastVisible(false);
            }}
            onDismiss={() => setToastVisible(false)}
          />
        </View>

        <View style={{ gap: spacing.md }}>
          <Text style={[styles.sectionTitle, { color: colors.text, fontFamily: fonts.bold }]}>
            Empty state
          </Text>
          <EmptyState
            icon={<Wallet size={24} color={colors.onAccent} strokeWidth={2.5} />}
            title="No expenses yet"
            description="Tap + below to add your first expense, scan a bill, or load sample data later."
            actionLabel="Try + button"
            onAction={() => triggerToast('Tap the yellow + button in the tab bar')}
          />
        </View>
      </ScrollView>

      <BottomSheet
        visible={sheetVisible}
        title="Component sheet"
        onClose={() => setSheetVisible(false)}
      >
        <View style={{ gap: spacing.md }}>
          <Text style={[styles.cardBody, { color: colors.text, fontFamily: fonts.regular }]}>
            This reusable BottomSheet supports 56dp+ close targets, neo-brutalist borders, and
            light/dark modes.
          </Text>
          <Button
            label="Got it"
            variant="primary"
            fullWidth
            onPress={() => setSheetVisible(false)}
          />
        </View>
      </BottomSheet>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
  },
  scroll: {
    flexGrow: 1,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  brand: {
    fontSize: 28,
    lineHeight: 34,
  },
  subtitle: {
    fontSize: 13,
  },
  sectionTag: {
    fontSize: 12,
    letterSpacing: 0.8,
    marginBottom: 4,
  },
  amountRow: {
    flexDirection: 'row',
    gap: 16,
    marginTop: 8,
  },
  devanagariSample: {
    fontSize: 15,
    marginTop: 10,
  },
  sectionTitle: {
    fontSize: 18,
  },
  wrapRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  cardTitle: {
    fontSize: 16,
  },
  cardBody: {
    fontSize: 14,
    marginTop: 4,
    lineHeight: 20,
  },
});
