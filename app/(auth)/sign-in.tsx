import React, { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Eye, EyeOff, KeyRound, LogIn, Mail, UserPlus } from 'lucide-react-native';
import { useAuth } from '../../src/auth/AuthProvider';
import { validateEmail, validateName, validatePassword } from '../../src/auth/validation';
import { Button, Card, Chip, Input, Toast } from '../../src/components';
import { useTheme } from '../../src/theme/ThemeProvider';

type AuthMode = 'login' | 'signup' | 'forgot';

export default function SignInScreen() {
  const { theme } = useTheme();
  const { colors, fonts, spacing } = theme;
  const { signInWithEmail, signUpWithEmail, sendPasswordReset, signInWithGoogle, isConfigured } =
    useAuth();

  const [mode, setMode] = useState<AuthMode>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [nameError, setNameError] = useState<string | null>(null);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [toast, setToast] = useState<{ message: string; tone: 'green' | 'red' | 'yellow' } | null>(
    null
  );

  const switchMode = (nextMode: AuthMode) => {
    setMode(nextMode);
    setNameError(null);
    setEmailError(null);
    setPasswordError(null);
    setToast(null);
  };

  const handleSubmit = async () => {
    setToast(null);
    const eErr = validateEmail(email);
    const nErr = mode === 'signup' ? validateName(name) : null;
    const pErr = mode === 'forgot' ? null : validatePassword(password);

    setEmailError(eErr);
    setNameError(nErr);
    setPasswordError(pErr);

    if (eErr || nErr || pErr) return;

    setSubmitting(true);
    try {
      if (mode === 'login') {
        const res = await signInWithEmail(email, password);
        if (res.error) {
          setToast({ message: res.error, tone: 'red' });
        }
      } else if (mode === 'signup') {
        const res = await signUpWithEmail(name, email, password);
        if (res.error) {
          setToast({ message: res.error, tone: 'red' });
        } else if (res.needsEmailConfirmation) {
          setToast({
            message: 'Check your email to confirm your account, then log in.',
            tone: 'green',
          });
          setMode('login');
        }
      } else {
        const res = await sendPasswordReset(email);
        if (res.error) {
          setToast({ message: res.error, tone: 'red' });
        } else {
          setToast({
            message: 'Password reset link sent. Check your email.',
            tone: 'green',
          });
        }
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogle = async () => {
    setToast(null);
    setGoogleLoading(true);
    try {
      const res = await signInWithGoogle();
      if (res.error) {
        setToast({ message: res.error, tone: 'red' });
      }
    } finally {
      setGoogleLoading(false);
    }
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]} edges={['top', 'bottom']}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={[
            styles.scroll,
            { padding: spacing.lg, gap: spacing.lg },
          ]}
        >
          <View style={styles.header}>
            <Text style={[styles.brand, { color: colors.text, fontFamily: fonts.bold }]}>
              XpenZa
            </Text>
            <Text style={[styles.tagline, { color: colors.textMuted, fontFamily: fonts.medium }]}>
              Family expense tracker · Sign in to continue
            </Text>
          </View>

          {!isConfigured ? (
            <Card tone="red">
              <Text style={[styles.alertText, { color: colors.onAccent, fontFamily: fonts.bold }]}>
                Supabase is not configured. Add EXPO_PUBLIC_SUPABASE_URL and
                EXPO_PUBLIC_SUPABASE_ANON_KEY to .env.local and restart Metro.
              </Text>
            </Card>
          ) : null}

          <View style={styles.modeRow}>
            <Chip
              label="Log in"
              selected={mode === 'login'}
              tone="yellow"
              testID="mode-login"
              onPress={() => switchMode('login')}
            />
            <Chip
              label="Sign up"
              selected={mode === 'signup'}
              tone="blue"
              testID="mode-signup"
              onPress={() => switchMode('signup')}
            />
            <Chip
              label="Reset"
              selected={mode === 'forgot'}
              tone="pink"
              testID="mode-forgot"
              onPress={() => switchMode('forgot')}
            />
          </View>

          <Card tone="surface">
            <View style={{ gap: spacing.md }}>
              {mode === 'signup' ? (
                <Input
                  label="Your name"
                  placeholder="e.g. Aarav Sharma"
                  value={name}
                  onChangeText={setName}
                  autoCapitalize="words"
                  error={nameError ?? undefined}
                  testID="input-name"
                />
              ) : null}

              <Input
                label="Email"
                placeholder="you@example.com"
                value={email}
                onChangeText={setEmail}
                keyboardType="email-address"
                autoCapitalize="none"
                autoComplete="email"
                error={emailError ?? undefined}
                testID="input-email"
              />

              {mode !== 'forgot' ? (
                <Input
                  label="Password"
                  placeholder="At least 6 characters"
                  value={password}
                  onChangeText={setPassword}
                  secureTextEntry={!showPassword}
                  autoCapitalize="none"
                  error={passwordError ?? undefined}
                  testID="input-password"
                  rightElement={
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
                      onPress={() => setShowPassword((p) => !p)}
                    >
                      {showPassword ? (
                        <EyeOff size={18} color={colors.textMuted} strokeWidth={2} />
                      ) : (
                        <Eye size={18} color={colors.textMuted} strokeWidth={2} />
                      )}
                    </Pressable>
                  }
                />
              ) : null}

              <Button
                label={
                  mode === 'login'
                    ? 'Log in'
                    : mode === 'signup'
                      ? 'Create account'
                      : 'Send reset link'
                }
                variant="primary"
                fullWidth
                loading={submitting}
                testID="submit-auth-button"
                icon={
                  mode === 'login' ? (
                    <LogIn size={18} color={colors.onAccent} strokeWidth={2.5} />
                  ) : mode === 'signup' ? (
                    <UserPlus size={18} color={colors.onAccent} strokeWidth={2.5} />
                  ) : (
                    <Mail size={18} color={colors.onAccent} strokeWidth={2.5} />
                  )
                }
                onPress={handleSubmit}
              />
            </View>
          </Card>

          {mode !== 'forgot' ? (
            <Button
              label="Continue with Google"
              variant="surface"
              fullWidth
              loading={googleLoading}
              testID="google-signin-button"
              icon={<KeyRound size={18} color={colors.text} strokeWidth={2.5} />}
              onPress={handleGoogle}
            />
          ) : null}

          {toast ? (
            <Toast
              visible
              message={toast.message}
              tone={toast.tone}
              onDismiss={() => setToast(null)}
            />
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  flex: { flex: 1 },
  scroll: { flexGrow: 1, justifyContent: 'center' },
  header: { gap: 4 },
  brand: { fontSize: 34, lineHeight: 40 },
  tagline: { fontSize: 15 },
  modeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  alertText: { fontSize: 14, lineHeight: 20 },
});
