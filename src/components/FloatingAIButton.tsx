import React, { useEffect, useState } from 'react';
import { Keyboard, Pressable, StyleSheet, Text, View } from 'react-native';
import { Sparkles } from 'lucide-react-native';
import { useTheme } from '../theme/ThemeProvider';

export interface FloatingAIButtonProps {
  onPress: () => void;
  testID?: string;
}

/**
 * Vertical blue "Ask AI" side tab matching XpenZa-UX.html reference.
 * Automatically hides when the keyboard is open.
 */
export function FloatingAIButton({ onPress, testID = 'floating-ai-button' }: FloatingAIButtonProps) {
  const { theme } = useTheme();
  const { colors, fonts } = theme;
  const [keyboardVisible, setKeyboardVisible] = useState(false);

  useEffect(() => {
    const showSub = Keyboard.addListener('keyboardDidShow', () => setKeyboardVisible(true));
    const hideSub = Keyboard.addListener('keyboardDidHide', () => setKeyboardVisible(false));
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  if (keyboardVisible) return null;

  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel="Ask AI assistant"
      onPress={onPress}
      style={({ pressed }) => [
        styles.pill,
        {
          backgroundColor: colors.primary,
          shadowColor: colors.shadow,
          opacity: pressed ? 0.88 : 0.98,
        },
      ]}
    >
      <View style={styles.inner}>
        <Sparkles size={13} color="#FFFFFF" strokeWidth={2.2} />
        <Text style={[styles.label, { fontFamily: fonts.bold }]}>Ask AI</Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pill: {
    position: 'absolute',
    right: 0,
    bottom: 132,
    width: 30,
    height: 88,
    borderTopLeftRadius: 12,
    borderBottomLeftRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    shadowOffset: { width: -1, height: 2 },
    shadowOpacity: 0.16,
    shadowRadius: 6,
    elevation: 5,
    zIndex: 40,
  },
  inner: {
    width: 80,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    transform: [{ rotate: '-90deg' }],
  },
  label: {
    color: '#FFFFFF',
    fontSize: 12,
    letterSpacing: 0.2,
  },
});
