import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Check, Eye, EyeOff } from 'lucide-react-native';
import { useAuth } from '../../src/auth/AuthProvider';
import { validatePassword } from '../../src/auth/validation';
import { Button, Card, Input, Toast } from '../../src/components';
import { useTheme } from '../../src/theme/ThemeProvider';

export default function ResetPasswordScreen() {
  const router = useRouter();
  const { theme } = useTheme();
  const { colors, fonts, spacing } = theme;
  const { updatePassword, clearRecovery } = useAuth();

  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<{ message: string; tone: 'green' | 'red' } | null>(null);

  const handleSave = async () => {
    const pErr = validatePassword(password);
    if (pErr) {
      setError(pErr);
      return;
    }
    if (password !== confirm) {
      setError('Passwords do not match');
      return;
    }
    setError(null);
    setSaving(true);
    try {
      const res = await updatePassword(password);
      if (res.error) {
        setToast({ message: res.error, tone: 'red' });
      } else {
        setToast({ message: 'Password updated!', tone: 'green' });
        router.replace('/(tabs)');
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]}>
      <View style={[styles.container, { padding: spacing.lg, gap: spacing.lg }]}>
        <Text style={[styles.title, { color: colors.text, fontFamily: fonts.bold }]}>
          Set new password
        </Text>
        <Card tone="surface">
          <View style={{ gap: spacing.md }}>
            <Input
              label="New password"
              placeholder="At least 6 characters"
              value={password}
              onChangeText={setPassword}
              secureTextEntry={!showPass}
              autoCapitalize="none"
              rightElement={
                <Pressable onPress={() => setShowPass((p) => !p)}>
                  {showPass ? (
                    <EyeOff size={18} color={colors.textMuted} strokeWidth={2} />
                  ) : (
                    <Eye size={18} color={colors.textMuted} strokeWidth={2} />
                  )}
                </Pressable>
              }
            />
            <Input
              label="Confirm password"
              placeholder="Re-enter password"
              value={confirm}
              onChangeText={setConfirm}
              secureTextEntry={!showPass}
              autoCapitalize="none"
              error={error ?? undefined}
            />
            <Button
              label="Update password"
              variant="primary"
              fullWidth
              loading={saving}
              icon={<Check size={18} color={colors.onAccent} strokeWidth={2.5} />}
              onPress={handleSave}
            />
            <Button
              label="Cancel"
              variant="surface"
              fullWidth
              onPress={() => {
                clearRecovery();
                router.replace('/(tabs)');
              }}
            />
          </View>
        </Card>
        {toast ? (
          <Toast
            visible
            message={toast.message}
            tone={toast.tone}
            onDismiss={() => setToast(null)}
          />
        ) : null}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  container: { flex: 1, justifyContent: 'center' },
  title: { fontSize: 28 },
});
