import React, { useEffect, useState } from 'react';
import { Keyboard, Pressable, StyleSheet } from 'react-native';
import { Sparkles } from 'lucide-react-native';
import { useTheme } from '../theme/ThemeProvider';

export interface FloatingAIButtonProps {
  onPress: () => void;
  testID?: string;
}

/**
 * Contextual side-mounted Ask AI trigger docked to the lower-right edge.
 * Automatically hides when the keyboard is open so it never covers form inputs.
 */
export function FloatingAIButton({ onPress, testID = 'floating-ai-button' }: FloatingAIButtonProps) {
  const { theme } = useTheme();
  const { colors, touchTarget } = theme;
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
          minHeight: touchTarget.minSize,
          minWidth: touchTarget.minSize,
          backgroundColor: colors.walletCard,
          borderColor: colors.border,
          shadowColor: colors.shadow,
          opacity: pressed ? 0.85 : 0.96,
          transform: pressed ? [{ scale: 0.96 }] : [{ scale: 1 }],
        },
      ]}
    >
      <Sparkles size={20} color="#F2B137" strokeWidth={2.2} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pill: {
    position: 'absolute',
    right: 0,
    bottom: 120,
    paddingLeft: 14,
    paddingRight: 12,
    borderTopLeftRadius: 24,
    borderBottomLeftRadius: 24,
    borderWidth: 1,
    borderRightWidth: 0,
    alignItems: 'center',
    justifyContent: 'center',
    shadowOffset: { width: -2, height: 2 },
    shadowOpacity: 0.14,
    shadowRadius: 8,
    elevation: 5,
    zIndex: 40,
  },
});
