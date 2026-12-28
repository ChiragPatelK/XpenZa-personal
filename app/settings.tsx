import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { ArrowLeft, LogOut, MessageSquare, Moon, Sun, User } from 'lucide-react-native';
import { useAuth } from '../src/auth/AuthProvider';
import { Button, Card } from '../src/components';
import { useFamily } from '../src/family/FamilyProvider';
import { useTheme } from '../src/theme/ThemeProvider';

export default function SettingsScreen() {
  const router = useRouter();
  const { theme, mode, toggleMode } = useTheme();
  const { colors, fonts, spacing } = theme;
  const { user, profile, signOut } = useAuth();
  const { family, myRole } = useFamily();

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]} edges={['top', 'bottom']}>
      <ScrollView
        contentContainerStyle={[
          styles.scroll,
          { padding: spacing.lg, gap: spacing.lg, paddingBottom: spacing.xxl },
        ]}
      >
        <View style={styles.headerRow}>
          <Button
            label="Back"
            variant="surface"
            icon={<ArrowLeft size={18} color={colors.text} strokeWidth={2.5} />}
            onPress={() => router.back()}
          />
          <Text style={[styles.title, { color: colors.text, fontFamily: fonts.bold }]}>
            Profile &amp; settings
          </Text>
        </View>

        <Card tone="yellow">
          <View style={styles.profileRow}>
            <User size={24} color={colors.onAccent} strokeWidth={2.5} />
            <View style={{ flex: 1 }}>
              <Text style={[styles.name, { color: colors.onAccent, fontFamily: fonts.bold }]}>
                {profile?.name || 'XpenZa User'}
              </Text>
              <Text style={[styles.meta, { color: colors.onAccent, fontFamily: fonts.medium }]}>
                {user?.email}
              </Text>
              {family ? (
                <Text style={[styles.meta, { color: colors.onAccent, fontFamily: fonts.medium }]}>
                  {family.name} · {myRole}
                </Text>
              ) : null}
            </View>
          </View>
        </Card>

        <Card tone="surface">
          <View style={{ gap: spacing.md }}>
            <Text style={[styles.sectionTitle, { color: colors.text, fontFamily: fonts.bold }]}>
              Capture
            </Text>
            <Button
              label="Bank SMS sync"
              variant="surface"
              fullWidth
              testID="settings-sms-sync-button"
              icon={<MessageSquare size={18} color={colors.text} strokeWidth={2.5} />}
              onPress={() => router.push('/expense/sms')}
            />
          </View>
        </Card>

        <Card tone="surface">
          <View style={{ gap: spacing.md }}>
            <Text style={[styles.sectionTitle, { color: colors.text, fontFamily: fonts.bold }]}>
              Appearance
            </Text>
            <Button
              label={mode === 'dark' ? 'Switch to Light mode' : 'Switch to Dark mode'}
              variant="primary"
              fullWidth
              testID="settings-theme-toggle"
              icon={
                mode === 'dark' ? (
                  <Sun size={18} color={colors.onAccent} strokeWidth={2.5} />
                ) : (
                  <Moon size={18} color={colors.onAccent} strokeWidth={2.5} />
                )
              }
              onPress={toggleMode}
            />
          </View>
        </Card>

        <Button
          label="Log out"
          variant="red"
          fullWidth
          testID="settings-logout-button"
          icon={<LogOut size={18} color={colors.onAccent} strokeWidth={2.5} />}
          onPress={() => void signOut()}
        />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { flexGrow: 1 },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  title: { fontSize: 22 },
  profileRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  name: { fontSize: 20 },
  meta: { fontSize: 14, marginTop: 2 },
  sectionTitle: { fontSize: 16 },
});
