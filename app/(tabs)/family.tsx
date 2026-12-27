import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Users } from 'lucide-react-native';
import { EmptyState } from '../../src/components';
import { useTheme } from '../../src/theme/ThemeProvider';

export default function FamilyTabScreen() {
  const { theme } = useTheme();
  const { colors, fonts, spacing } = theme;

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]} edges={['top']}>
      <View style={[styles.container, { padding: spacing.lg, gap: spacing.lg }]}>
        <Text style={[styles.title, { color: colors.text, fontFamily: fonts.bold }]}>
          Family
        </Text>
        <EmptyState
          icon={<Users size={24} color={colors.onAccent} strokeWidth={2.5} />}
          title="No family connected"
          description="Create or join a family, manage members, allowances, and lending here."
        />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  container: { flex: 1 },
  title: { fontSize: 26 },
});
