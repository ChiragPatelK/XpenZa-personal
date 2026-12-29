import React, { useEffect, useRef } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { ArrowLeft, Minimize2, Send, Sparkles } from 'lucide-react-native';
import {
  sendAiChatQuestion,
  setAiChatDraft,
  useAiChatStore,
} from '../src/insights/aiChatStore';
import { Chip } from '../src/components';
import { useTheme } from '../src/theme/ThemeProvider';

const SAMPLE_PROMPTS = [
  'Is mahine Food pe kitna kharcha hua?',
  'Who paid the most this month?',
  'Who spent the most this month?',
  'How much did we spend this month?',
  'Why are we over budget?',
];

export default function AskAiScreen() {
  const router = useRouter();
  const { theme } = useTheme();
  const { colors, fonts, radii, spacing } = theme;
  const { messages, draft, asking, returnToSheetOnClose } = useAiChatStore();
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      scrollRef.current?.scrollToEnd({ animated: true });
    }, 60);
    return () => clearTimeout(timer);
  }, [messages.length, asking]);

  return (
    <SafeAreaView
      style={[styles.safe, { backgroundColor: colors.background }]}
      edges={['top', 'bottom']}
    >
      <View
        style={[
          styles.headerRow,
          {
            paddingHorizontal: spacing.lg,
            paddingVertical: spacing.sm,
            borderBottomWidth: StyleSheet.hairlineWidth,
            borderBottomColor: colors.border,
          },
        ]}
      >
        <Pressable
          accessibilityRole="button"
          onPress={() => router.back()}
          style={[styles.headerBtn, { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radii.md }]}
        >
          {returnToSheetOnClose ? (
            <Minimize2 size={18} color={colors.text} />
          ) : (
            <ArrowLeft size={18} color={colors.text} />
          )}
          <Text style={[styles.headerBtnText, { color: colors.text, fontFamily: fonts.semibold }]}>
            {returnToSheetOnClose ? 'Collapse' : 'Back'}
          </Text>
        </Pressable>

        <View style={styles.titleWrap}>
          <Sparkles size={18} color={colors.primary} />
          <Text style={[styles.title, { color: colors.text, fontFamily: fonts.bold }]}>
            Ask XpenZa
          </Text>
        </View>
        <View style={{ width: 72 }} />
      </View>

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : 'padding'}
        keyboardVerticalOffset={0}
      >
        <ScrollView
          ref={scrollRef}
          style={styles.flex}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={[
            styles.scrollContent,
            { padding: spacing.lg, gap: spacing.md },
          ]}
          onContentSizeChange={() => scrollRef.current?.scrollToEnd({ animated: true })}
        >
          {messages.length === 0 ? (
            <View style={{ gap: spacing.md, paddingTop: spacing.md }}>
              <Text style={[styles.emptyTitle, { color: colors.text, fontFamily: fonts.bold }]}>
                Ask about your family spending
              </Text>
              <Text style={[styles.emptySub, { color: colors.textMuted, fontFamily: fonts.medium }]}>
                Ask in English, Hindi, or Hinglish. All answers use your family&apos;s verified spending records.
              </Text>
              <View style={styles.chipsWrap}>
                {SAMPLE_PROMPTS.map((q) => (
                  <Chip
                    key={q}
                    label={q}
                    tone="blue"
                    selected
                    onPress={() => void sendAiChatQuestion(q)}
                  />
                ))}
              </View>
            </View>
          ) : (
            messages.map((m) => (
              <View
                key={m.id}
                style={{
                  alignItems: m.role === 'user' ? 'flex-end' : 'flex-start',
                  gap: 6,
                }}
              >
                <View
                  style={[
                    styles.bubble,
                    {
                      backgroundColor: m.role === 'user' ? colors.walletCard : colors.surface,
                      borderColor: m.role === 'user' ? colors.walletCard : colors.border,
                      borderWidth: m.role === 'user' ? 0 : StyleSheet.hairlineWidth,
                      borderRadius: radii.lg,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.bubbleText,
                      {
                        color: m.role === 'user' ? '#FFFFFF' : colors.text,
                        fontFamily: fonts.medium,
                      },
                    ]}
                  >
                    {m.text}
                  </Text>
                </View>

                {m.actions && m.actions.length > 0 ? (
                  <View style={styles.chipsWrap}>
                    {m.actions.map((act) => (
                      <Chip
                        key={act.label}
                        label={act.label}
                        tone="blue"
                        selected
                        onPress={() =>
                          router.push({ pathname: act.pathname, params: act.params })
                        }
                      />
                    ))}
                  </View>
                ) : null}
              </View>
            ))
          )}
        </ScrollView>

        {/* Anchored Composer Above Keyboard */}
        <View
          style={[
            styles.composerRow,
            {
              backgroundColor: colors.surface,
              borderTopColor: colors.border,
              borderTopWidth: StyleSheet.hairlineWidth,
              paddingHorizontal: spacing.md,
              paddingVertical: spacing.sm,
              gap: spacing.sm,
            },
          ]}
        >
          <TextInput
            value={draft}
            onChangeText={setAiChatDraft}
            placeholder="Ask in English, Hindi, or Hinglish..."
            placeholderTextColor={colors.textMuted}
            multiline
            maxLength={500}
            returnKeyType="send"
            onSubmitEditing={() => void sendAiChatQuestion()}
            style={[
              styles.composerInput,
              {
                backgroundColor: colors.background,
                color: colors.text,
                borderColor: colors.border,
                borderRadius: radii.lg,
                fontFamily: fonts.medium,
              },
            ]}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Send question"
            disabled={asking || !draft.trim()}
            onPress={() => void sendAiChatQuestion()}
            style={[
              styles.sendBtn,
              {
                backgroundColor: draft.trim() ? colors.primary : colors.surfaceAlt,
                borderRadius: radii.lg,
              },
            ]}
          >
            <Send size={18} color={draft.trim() ? '#FFFFFF' : colors.textMuted} />
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  flex: { flex: 1 },
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  headerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderWidth: 1,
  },
  headerBtnText: { fontSize: 13 },
  titleWrap: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  title: { fontSize: 17 },
  scrollContent: { flexGrow: 1 },
  emptyTitle: { fontSize: 20 },
  emptySub: { fontSize: 14, lineHeight: 20 },
  chipsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  bubble: { maxWidth: '86%', paddingHorizontal: 14, paddingVertical: 10 },
  bubbleText: { fontSize: 15, lineHeight: 21 },
  composerRow: { flexDirection: 'row', alignItems: 'flex-end' },
  composerInput: {
    flex: 1,
    minHeight: 44,
    maxHeight: 110,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderWidth: 1,
    fontSize: 15,
  },
  sendBtn: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
