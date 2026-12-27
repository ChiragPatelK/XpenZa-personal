import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ListOrdered } from 'lucide-react-native';
import { EmptyState } from '../../src/components';
import { useTheme } from '../../src/theme/ThemeProvider';

export default function ActivityTabScreen() {
  const { theme } = useTheme();
  const { colors, fonts, spacing } = theme;

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]} edges={['top']}>
      <View style={[styles.container, { padding: spacing.lg, gap: spacing.lg }]}>
        <Text style={[styles.title, { color: colors.text, fontFamily: fonts.bold }]}>
          Activity
        </Text>
        <EmptyState
          icon={<ListOrdered size={24} color={colors.onAccent} strokeWidth={2.5} />}
          title="No activity yet"
          description="Your family's expenses, income, filters, and spend map will appear here in later phases."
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
