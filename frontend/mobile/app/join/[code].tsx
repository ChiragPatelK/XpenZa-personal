import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Users } from 'lucide-react-native';
import { useAuth } from '../../src/auth/AuthProvider';
import { Button, Card, Input, Toast } from '../../src/components';
import { useFamily } from '../../src/family/FamilyProvider';
import { normalizeInviteCode, validateInviteCode } from '../../src/family/invite';
import { useTheme } from '../../src/theme/ThemeProvider';

export default function JoinByLinkScreen() {
  const { code: rawCode } = useLocalSearchParams<{ code?: string }>();
  const router = useRouter();
  const { theme } = useTheme();
  const { colors, fonts, spacing } = theme;
  const { session } = useAuth();
  const { family, joinFamilyByCode, setPendingInviteCode } = useFamily();

  const code = normalizeInviteCode(rawCode ?? '');
  const codeError = validateInviteCode(code);

  const [relation, setRelation] = useState('');
  const [joining, setJoining] = useState(false);
  const [toast, setToast] = useState<{ message: string; tone: 'green' | 'red' } | null>(null);

  useEffect(() => {
    if (!session && !codeError) {
      void setPendingInviteCode(code);
    }
  }, [session, code, codeError, setPendingInviteCode]);

  const handleConfirmJoin = async () => {
    if (codeError) {
      setToast({ message: codeError, tone: 'red' });
      return;
    }
    setJoining(true);
    try {
      const res = await joinFamilyByCode(code, relation);
      if (res.error) {
        setToast({ message: res.error, tone: 'red' });
      } else {
        router.replace('/(tabs)/family');
      }
    } finally {
      setJoining(false);
    }
  };

  const handleCancel = async () => {
    await setPendingInviteCode(null);
    router.replace(session ? '/(tabs)/family' : '/(auth)/sign-in');
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]}>
      <View style={[styles.container, { padding: spacing.lg, gap: spacing.lg }]}>
        <Text style={[styles.title, { color: colors.text, fontFamily: fonts.bold }]}>
          Join family invite
        </Text>

        <Card tone="yellow">
          <View style={styles.codeRow}>
            <Users size={22} color={colors.onAccent} strokeWidth={2.5} />
            <Text style={[styles.codeText, { color: colors.onAccent, fontFamily: fonts.bold }]}>
              {code || 'INVALID'}
            </Text>
          </View>
          <Text style={[styles.helper, { color: colors.onAccent, fontFamily: fonts.medium }]}>
            Confirm that you want to join the family with this invite code.
          </Text>
        </Card>

        {family ? (
          <Card tone="red">
            <Text style={[styles.helper, { color: colors.onAccent, fontFamily: fonts.bold }]}>
              You are already in &ldquo;{family.name}&rdquo;. Leave your current family before
              joining another.
            </Text>
          </Card>
        ) : (
          <Card tone="surface">
            <View style={{ gap: spacing.md }}>
              <Input
                label="Your relation (optional)"
                placeholder="e.g. Mother, Son, Spouse"
                value={relation}
                onChangeText={setRelation}
              />
              <Button
                label="Confirm & Join"
                variant="primary"
                fullWidth
                loading={joining}
                disabled={Boolean(codeError)}
                testID="confirm-join-link-button"
                onPress={handleConfirmJoin}
              />
            </View>
          </Card>
        )}

        <Button label="Cancel" variant="surface" fullWidth onPress={handleCancel} />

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
  codeRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  codeText: { fontSize: 24, letterSpacing: 2 },
  helper: { fontSize: 14, marginTop: 6, lineHeight: 20 },
});
