import React, { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { ArrowLeft, Database, FileSpreadsheet, HelpCircle, KeyRound, LogOut, MessageSquare, Moon, Pencil, Sparkles, Sun, Trash2, User } from 'lucide-react-native';
import { useAuth } from '../src/auth/AuthProvider';
import { validateName, validatePassword } from '../src/auth/validation';
import { BottomSheet, Button, Card, Input, Toast } from '../src/components';
import { useExpenses } from '../src/expenses/ExpensesProvider';
import { useFamily } from '../src/family/FamilyProvider';
import { supabase } from '../src/lib/supabase';
import { useTheme } from '../src/theme/ThemeProvider';

export default function SettingsScreen() {
  const router = useRouter();
  const { theme, mode, toggleMode } = useTheme();
  const { colors, fonts, spacing } = theme;
  const { user, profile, signOut, updateProfileName, updatePassword } = useAuth();
  const { family, myMembership, myRole, updateMyRelation } = useFamily();
  const { demoMode, enableDemoMode, disableDemoMode, refreshExpenses } = useExpenses();
  const [busy, setBusy] = useState(false);
  const [deleteSheetOpen, setDeleteSheetOpen] = useState(false);
  const [editSheetOpen, setEditSheetOpen] = useState(false);
  const [editName, setEditName] = useState(profile?.name ?? '');
  const [editRelation, setEditRelation] = useState(myMembership?.relation ?? '');
  const [pwSheetOpen, setPwSheetOpen] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [toast, setToast] = useState<{ message: string; tone: 'green' | 'red' } | null>(null);
  const isEmailAccount =
    !user?.app_metadata?.provider || user.app_metadata.provider === 'email';

  const handleSeedDemo = async () => {
    enableDemoMode();
    setToast({ message: 'Demo preview loaded! Switch back anytime in Settings.', tone: 'green' });
  };

  const handleResetDemo = async () => {
    disableDemoMode();
    setBusy(true);
    try {
      await supabase.rpc('reset_demo_data');
      await refreshExpenses();
      setToast({ message: 'Returned to your real family data', tone: 'green' });
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmDeleteAccount = async () => {
    setBusy(true);
    try {
      const { error } = await supabase.rpc('delete_my_account');
      if (error) {
        setDeleteSheetOpen(false);
        setToast({ message: error.message, tone: 'red' });
      } else {
        setDeleteSheetOpen(false);
        await signOut();
      }
    } catch (err) {
      setDeleteSheetOpen(false);
      setToast({ message: err instanceof Error ? err.message : 'Account deletion failed', tone: 'red' });
    } finally {
      setBusy(false);
    }
  };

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
                  {myMembership?.relation ? ` · ${myMembership.relation}` : ''}
                </Text>
              ) : null}
            </View>
            <Button
              label="Edit"
              variant="surface"
              icon={<Pencil size={15} color={colors.text} strokeWidth={2} />}
              onPress={() => {
                setEditName(profile?.name ?? '');
                setEditRelation(myMembership?.relation ?? '');
                setEditSheetOpen(true);
              }}
            />
          </View>
        </Card>

        <Text style={[styles.groupLabel, { color: colors.textMuted, fontFamily: fonts.bold }]}>
          AUTOMATION &amp; DATA
        </Text>
        <Card tone="surface">
          <View style={{ gap: spacing.sm }}>
            <Button
              label="Bank SMS sync"
              variant="surface"
              fullWidth
              testID="settings-sms-sync-button"
              icon={<MessageSquare size={18} color={colors.text} strokeWidth={2} />}
              onPress={() => router.push('/expense/sms')}
            />
            <Button
              label="Explore XpenZa Features"
              variant="surface"
              fullWidth
              testID="settings-features-button"
              icon={<Sparkles size={18} color={colors.primary} strokeWidth={2} />}
              onPress={() => router.push('/features')}
            />
            <Button
              label="Export PDF / CSV Reports"
              variant="blue"
              fullWidth
              testID="settings-reports-button"
              icon={<FileSpreadsheet size={18} color={colors.onAccent} strokeWidth={2} />}
              onPress={() => router.push('/reports')}
            />
            <Button
              label={demoMode ? 'Demo Preview Active' : 'Load Demo Data (Preview)'}
              variant={demoMode ? 'green' : 'surface'}
              fullWidth
              loading={busy}
              icon={<Database size={18} color={demoMode ? colors.onAccent : colors.text} strokeWidth={2} />}
              onPress={() => void handleSeedDemo()}
            />
            {demoMode ? (
              <Button
                label="Exit Demo Preview"
                variant="red"
                fullWidth
                loading={busy}
                icon={<Trash2 size={18} color={colors.onAccent} strokeWidth={2} />}
                onPress={() => void handleResetDemo()}
              />
            ) : null}
            <Button
              label="App Onboarding Tour"
              variant="surface"
              fullWidth
              icon={<HelpCircle size={18} color={colors.text} strokeWidth={2} />}
              onPress={() => router.push('/onboarding')}
            />
          </View>
        </Card>

        <Text style={[styles.groupLabel, { color: colors.textMuted, fontFamily: fonts.bold }]}>
          PREFERENCES
        </Text>
        <Card tone="surface">
          <Button
            label={mode === 'dark' ? 'Switch to Light mode' : 'Switch to Dark mode'}
            variant="primary"
            fullWidth
            testID="settings-theme-toggle"
            icon={
              mode === 'dark' ? (
                <Sun size={18} color="#171717" strokeWidth={2} />
              ) : (
                <Moon size={18} color="#171717" strokeWidth={2} />
              )
            }
            onPress={toggleMode}
          />
        </Card>

        <Text style={[styles.groupLabel, { color: colors.textMuted, fontFamily: fonts.bold }]}>
          ACCOUNT
        </Text>

        <Button
          label="Log out"
          variant="red"
          fullWidth
          testID="settings-logout-button"
          icon={<LogOut size={18} color={colors.onAccent} strokeWidth={2.5} />}
          onPress={() => void signOut()}
        />

        {isEmailAccount ? (
          <Button
            label="Change password"
            variant="surface"
            fullWidth
            icon={<KeyRound size={18} color={colors.text} strokeWidth={2} />}
            onPress={() => {
              setNewPassword('');
              setPwSheetOpen(true);
            }}
          />
        ) : null}
        <Button
          label="Delete my account"
          variant="surface"
          fullWidth
          loading={busy}
          icon={<Trash2 size={18} color={colors.red} strokeWidth={2.5} />}
          onPress={() => setDeleteSheetOpen(true)}
        />
      </ScrollView>
      <BottomSheet
        visible={deleteSheetOpen}
        title="Delete your account?"
        onClose={() => setDeleteSheetOpen(false)}
      >
        <View style={{ gap: spacing.md }}>
          <Text style={[styles.meta, { color: colors.text, fontFamily: fonts.medium }]}>
            • Your name, phone, personal reminders, notifications, and device tokens will be removed.
          </Text>
          <Text style={[styles.meta, { color: colors.text, fontFamily: fonts.medium }]}>
            • Historical family expenses, income, refunds, and transfers stay in family history under &quot;Deleted Member&quot; so totals remain accurate.
          </Text>
          <Text style={[styles.meta, { color: colors.text, fontFamily: fonts.medium }]}>
            • You must settle all pending/accepted family loans (and transfer headship if you are Primary head with other members) first.
          </Text>
          <Button
            label="Confirm Account Deletion"
            variant="red"
            fullWidth
            loading={busy}
            onPress={() => void handleConfirmDeleteAccount()}
          />
          <Button label="Cancel" variant="surface" fullWidth onPress={() => setDeleteSheetOpen(false)} />
        </View>
      </BottomSheet>
      <BottomSheet
        visible={editSheetOpen}
        title="Edit your info"
        onClose={() => setEditSheetOpen(false)}
      >
        <View style={{ gap: spacing.md }}>
          <Input
            label="Display name"
            placeholder="Your name"
            value={editName}
            onChangeText={setEditName}
          />
          {family ? (
            <Input
              label="Relation in family (optional)"
              placeholder="e.g. Father, Mother, Son"
              value={editRelation}
              onChangeText={setEditRelation}
            />
          ) : null}
          <Button
            label="Save changes"
            variant="primary"
            fullWidth
            loading={busy}
            onPress={async () => {
              const nameErr = validateName(editName);
              if (nameErr) {
                setToast({ message: nameErr, tone: 'red' });
                return;
              }
              setBusy(true);
              try {
                const res = await updateProfileName(editName);
                if (res.error) {
                  setToast({ message: res.error, tone: 'red' });
                  return;
                }
                if (family) {
                  const relRes = await updateMyRelation(editRelation);
                  if (relRes.error) {
                    setToast({ message: relRes.error, tone: 'red' });
                    return;
                  }
                }
                await refreshExpenses();
                setEditSheetOpen(false);
                setToast({ message: 'Profile updated', tone: 'green' });
              } finally {
                setBusy(false);
              }
            }}
          />
        </View>
      </BottomSheet>
      <BottomSheet
        visible={pwSheetOpen}
        title="Change password"
        onClose={() => setPwSheetOpen(false)}
      >
        <View style={{ gap: spacing.md }}>
          <Input
            label="New password"
            placeholder="At least 6 characters"
            value={newPassword}
            onChangeText={setNewPassword}
            secureTextEntry
            autoCapitalize="none"
          />
          <Button
            label="Update password"
            variant="primary"
            fullWidth
            loading={busy}
            onPress={async () => {
              const pwErr = validatePassword(newPassword);
              if (pwErr) {
                setToast({ message: pwErr, tone: 'red' });
                return;
              }
              setBusy(true);
              try {
                const res = await updatePassword(newPassword);
                if (res.error) {
                  setToast({ message: res.error, tone: 'red' });
                } else {
                  setNewPassword('');
                  setPwSheetOpen(false);
                  setToast({ message: 'Password updated', tone: 'green' });
                }
              } finally {
                setBusy(false);
              }
            }}
          />
        </View>
      </BottomSheet>
      {toast ? (
        <View style={{ position: 'absolute', left: 16, right: 16, bottom: 24 }}>
          <Toast visible tone={toast.tone} message={toast.message} onDismiss={() => setToast(null)} />
        </View>
      ) : null}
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
  groupLabel: { fontSize: 12, letterSpacing: 0.6, marginTop: 4 },
});
