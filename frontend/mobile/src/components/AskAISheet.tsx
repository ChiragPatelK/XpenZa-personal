import React from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Maximize2, Send, Sparkles, X } from 'lucide-react-native';
import {
  sendAiChatQuestion,
  setAiChatDraft,
  useAiChatStore,
} from '../insights/aiChatStore';
import { useTheme } from '../theme/ThemeProvider';
import { Chip } from './Chip';
import { Input } from './Input';
import type { TabKey } from './TabBar';

export interface AskAISheetProps {
  visible: boolean;
  activeTab: TabKey;
  onClose: () => void;
  onExpand: () => void;
  onNavigate?: (pathname: string, params?: Record<string, string>) => void;
}

const CONTEXT_SUGGESTIONS: Record<TabKey, string[]> = {
  index: ['How much did we spend this month?', 'Which category cost us the most?'],
  activity: ['Show Amazon payments', 'How much did we spend on Food?'],
  budget: ['Why am I over budget?', 'Compare this month with last month'],
  family: ['How much did we spend on shared expenses?', 'Who paid the most this month?'],
};

export function AskAISheet({ visible, activeTab, onClose, onExpand, onNavigate }: AskAISheetProps) {
  const { theme } = useTheme();
  const { colors, fonts, radii, spacing, touchTarget } = theme;
  const { messages, draft, asking } = useAiChatStore();
  const suggestions = CONTEXT_SUGGESTIONS[activeTab] ?? CONTEXT_SUGGESTIONS.index;

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'padding'}
        style={styles.overlay}
      >
        <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close Ask XpenZa" />
        <View
          style={[
            styles.sheet,
            {
              backgroundColor: colors.surface,
              borderTopLeftRadius: radii.xl,
              borderTopRightRadius: radii.xl,
              paddingBottom: spacing.lg,
            },
          ]}
        >
          <View style={styles.handleRow}>
            <View style={[styles.handle, { backgroundColor: colors.border }]} />
          </View>

          <View
            style={[
              styles.header,
              {
                borderBottomColor: colors.border,
                paddingHorizontal: spacing.lg,
              },
            ]}
          >
            <View style={styles.titleRow}>
              <Sparkles size={18} color={colors.primary} strokeWidth={2.2} />
              <Text style={[styles.title, { color: colors.text, fontFamily: fonts.bold }]}>
                Ask XpenZa
              </Text>
            </View>
            <View style={styles.headerActions}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Expand to full screen"
                onPress={onExpand}
                style={[styles.iconBtn, { minWidth: touchTarget.minSize, minHeight: touchTarget.minSize }]}
              >
                <Maximize2 size={18} color={colors.text} strokeWidth={2} />
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Close"
                onPress={onClose}
                style={[styles.iconBtn, { minWidth: touchTarget.minSize, minHeight: touchTarget.minSize }]}
              >
                <X size={20} color={colors.text} strokeWidth={2} />
              </Pressable>
            </View>
          </View>

          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ padding: spacing.lg, gap: spacing.sm }}
          >
            {messages.length === 0 ? (
              <View style={styles.suggestionsWrap}>
                {suggestions.map((q) => (
                  <Chip
                    key={q}
                    label={q}
                    tone="pink"
                    selected
                    onPress={() => void sendAiChatQuestion(q)}
                  />
                ))}
              </View>
            ) : (
              messages.slice(-4).map((m) => (
                <View key={m.id} style={{ gap: 6, alignItems: m.role === 'user' ? 'flex-end' : 'flex-start' }}>
                  <View
                    style={[
                      styles.bubble,
                      {
                        backgroundColor: m.role === 'user' ? colors.walletCard : colors.background,
                        borderRadius: radii.md,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.bubbleText,
                        {
                          color: m.role === 'user' ? colors.walletCardText : colors.text,
                          fontFamily: fonts.medium,
                        },
                      ]}
                    >
                      {m.text}
                    </Text>
                  </View>
                  {m.actions && m.actions.length > 0 ? (
                    <View style={styles.suggestionsWrap}>
                      {m.actions.map((act) => (
                        <Chip
                          key={act.label}
                          label={act.label}
                          tone="blue"
                          selected
                          onPress={() => {
                            onClose();
                            onNavigate?.(act.pathname, act.params);
                          }}
                        />
                      ))}
                    </View>
                  ) : null}
                </View>
              ))
            )}
          </ScrollView>

          <View style={[styles.inputRow, { paddingHorizontal: spacing.lg, gap: spacing.sm }]}>
            <View style={{ flex: 1 }}>
              <Input
                placeholder="Ask in English, Hindi, or Hinglish..."
                value={draft}
                onChangeText={setAiChatDraft}
                onSubmitEditing={() => void sendAiChatQuestion()}
                returnKeyType="send"
              />
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Send question"
              disabled={asking || !draft.trim()}
              onPress={() => void sendAiChatQuestion()}
              style={[
                styles.sendBtn,
                {
                  minWidth: touchTarget.minSize,
                  minHeight: touchTarget.minSize,
                  backgroundColor: colors.primary,
                  borderRadius: radii.md,
                  opacity: asking || !draft.trim() ? 0.5 : 1,
                },
              ]}
            >
              <Send size={18} color={colors.onAccent} strokeWidth={2.2} />
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(0,0,0,0.35)' },
  sheet: { maxHeight: '58%', minHeight: '44%' },
  handleRow: { alignItems: 'center', paddingTop: 10, paddingBottom: 4 },
  handle: { width: 40, height: 4, borderRadius: 2 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: 1,
    paddingBottom: 6,
  },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { fontSize: 18 },
  headerActions: { flexDirection: 'row', alignItems: 'center' },
  iconBtn: { alignItems: 'center', justifyContent: 'center' },
  suggestionsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  bubble: { maxWidth: '88%', paddingHorizontal: 12, paddingVertical: 10 },
  bubbleText: { fontSize: 14, lineHeight: 20 },
  inputRow: { flexDirection: 'row', alignItems: 'center', paddingTop: 6 },
  sendBtn: { alignItems: 'center', justifyContent: 'center' },
});
