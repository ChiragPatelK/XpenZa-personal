import React, { useEffect, useState } from 'react';
import { Keyboard, Pressable, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Sparkles } from 'lucide-react-native';
import { useTheme } from '../theme/ThemeProvider';

export interface FloatingAIButtonProps {
  onPress: () => void;
  bottomOffset?: number;
  testID?: string;
}

/**
 * Compact circular floating Ask AI button anchored at bottom-right.
 * Automatically hides when the keyboard is open.
 */
export function FloatingAIButton({
  onPress,
  bottomOffset = 82,
  testID = 'floating-ai-button',
}: FloatingAIButtonProps) {
  const insets = useSafeAreaInsets();
  const { theme } = useTheme();
  const { colors } = theme;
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
        styles.fab,
        {
          bottom: Math.max(insets.bottom, 10) + bottomOffset,
          backgroundColor: colors.primary,
          shadowColor: '#000000',
          opacity: pressed ? 0.88 : 1,
        },
      ]}
    >
      <Sparkles size={22} color="#FFFFFF" strokeWidth={2.2} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  fab: {
    position: 'absolute',
    right: 16,
    width: 50,
    height: 50,
    borderRadius: 25,
    alignItems: 'center',
    justifyContent: 'center',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.24,
    shadowRadius: 8,
    elevation: 7,
    zIndex: 50,
  },
});
