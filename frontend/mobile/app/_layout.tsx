import { useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import * as Linking from 'expo-linking';
import { Stack, useRouter, useSegments } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useFonts } from 'expo-font';
import {
  SpaceGrotesk_400Regular,
  SpaceGrotesk_500Medium,
  SpaceGrotesk_600SemiBold,
  SpaceGrotesk_700Bold,
} from '@expo-google-fonts/space-grotesk';
import {
  NotoSansDevanagari_400Regular,
  NotoSansDevanagari_700Bold,
} from '@expo-google-fonts/noto-sans-devanagari';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AuthProvider, useAuth } from '../src/auth/AuthProvider';
import { BudgetsProvider } from '../src/budgets/BudgetsProvider';
import {
  getInitialSharedImage,
  setActiveSharedPayload,
  subscribeToSharedImages,
} from '../src/capture/shareBridge';
import { ExpensesProvider } from '../src/expenses/ExpensesProvider';
import { FamilyProvider, useFamily } from '../src/family/FamilyProvider';
import { extractInviteCodeFromUrl } from '../src/family/invite';
import { syncAiChatSession } from '../src/insights/aiChatStore';
import { ThemeProvider, useTheme } from '../src/theme/ThemeProvider';

export { ErrorBoundary } from 'expo-router';

SplashScreen.preventAutoHideAsync();

function RootStack() {
  const { mode, theme } = useTheme();
  const { session, user, loading, isRecovery } = useAuth();
  const { family, pendingInviteCode, setPendingInviteCode } = useFamily();
  const segments: readonly string[] = useSegments();
  const router = useRouter();
  const [hasPendingShare, setHasPendingShare] = useState(false);

  useEffect(() => {
    syncAiChatSession(user?.id ?? null, family?.id ?? null);
  }, [user?.id, family?.id]);

  useEffect(() => {
    void getInitialSharedImage().then((payload) => {
      if (payload) {
        setActiveSharedPayload(payload);
        setHasPendingShare(true);
      }
    });
    return subscribeToSharedImages((payload) => {
      setActiveSharedPayload(payload);
      setHasPendingShare(true);
    });
  }, []);

  useEffect(() => {
    const handleJoinLink = async (url: string | null) => {
      if (!url) return;
      const code = extractInviteCodeFromUrl(url);
      if (code) {
        await setPendingInviteCode(code);
      }
    };

    void Linking.getInitialURL().then(handleJoinLink);
    const sub = Linking.addEventListener('url', ({ url }) => {
      void handleJoinLink(url);
    });
    return () => sub.remove();
  }, [setPendingInviteCode]);

  useEffect(() => {
    if (loading) return;

    const inAuthGroup = segments[0] === '(auth)';
    const inJoinRoute = segments[0] === 'join';
    const inFeaturesRoute = segments[0] === 'features';

    if (isRecovery) {
      if (segments[1] !== 'reset-password') {
        router.replace('/(auth)/reset-password');
      }
      return;
    }

    if (!session && !inAuthGroup && !inFeaturesRoute) {
      router.replace('/features');
      return;
    }

    if (session && pendingInviteCode && !inJoinRoute) {
      router.replace({ pathname: '/join/[code]', params: { code: pendingInviteCode } });
      return;
    }

    if (session && hasPendingShare) {
      const t = setTimeout(() => {
        setHasPendingShare(false);
        router.push('/expense/screenshot');
      }, 0);
      return () => clearTimeout(t);
    }

    if (session && inAuthGroup) {
      router.replace('/(tabs)');
    }
  }, [session, loading, isRecovery, pendingInviteCode, hasPendingShare, segments, router]);

  if (loading) {
    return (
      <View
        style={{
          flex: 1,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: theme.colors.background,
        }}
      >
        <ActivityIndicator size="large" color={theme.colors.text} />
      </View>
    );
  }

  return (
    <>
      <StatusBar style={mode === 'dark' ? 'light' : 'dark'} />
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="features" options={{ headerShown: false }} />
        <Stack.Screen name="(auth)" options={{ headerShown: false }} />
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="join/[code]" options={{ headerShown: false }} />
        <Stack.Screen
          name="expense/add"
          options={{
            headerShown: false,
            presentation: 'formSheet',
            sheetAllowedDetents: [0.68, 0.96],
            sheetGrabberVisible: true,
            sheetCornerRadius: 24,
          }}
        />
        <Stack.Screen
          name="expense/text"
          options={{
            headerShown: false,
            presentation: 'formSheet',
            sheetAllowedDetents: [0.62, 0.94],
            sheetGrabberVisible: true,
            sheetCornerRadius: 24,
          }}
        />
        <Stack.Screen
          name="expense/bill"
          options={{
            headerShown: false,
            presentation: 'formSheet',
            sheetAllowedDetents: [0.68, 0.96],
            sheetGrabberVisible: true,
            sheetCornerRadius: 24,
          }}
        />
        <Stack.Screen
          name="expense/screenshot"
          options={{
            headerShown: false,
            presentation: 'formSheet',
            sheetAllowedDetents: [0.68, 0.96],
            sheetGrabberVisible: true,
            sheetCornerRadius: 24,
          }}
        />
        <Stack.Screen
          name="expense/sms"
          options={{
            headerShown: false,
            presentation: 'formSheet',
            sheetAllowedDetents: [0.68, 0.96],
            sheetGrabberVisible: true,
            sheetCornerRadius: 24,
          }}
        />
        <Stack.Screen
          name="expense/statement"
          options={{
            headerShown: false,
            presentation: 'formSheet',
            sheetAllowedDetents: [0.68, 0.96],
            sheetGrabberVisible: true,
            sheetCornerRadius: 24,
          }}
        />
        <Stack.Screen name="expense/[id]" options={{ headerShown: false }} />
        <Stack.Screen name="settings" options={{ headerShown: false }} />
      </Stack>
    </>
  );
}

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    SpaceGrotesk_400Regular,
    SpaceGrotesk_500Medium,
    SpaceGrotesk_600SemiBold,
    SpaceGrotesk_700Bold,
    NotoSansDevanagari_400Regular,
    NotoSansDevanagari_700Bold,
  });

  useEffect(() => {
    if (fontsLoaded || fontError) {
      SplashScreen.hideAsync();
    }
  }, [fontsLoaded, fontError]);

  if (!fontsLoaded && !fontError) {
    return null;
  }

  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <AuthProvider>
          <FamilyProvider>
            <ExpensesProvider>
              <BudgetsProvider>
                <RootStack />
              </BudgetsProvider>
            </ExpensesProvider>
          </FamilyProvider>
        </AuthProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}
