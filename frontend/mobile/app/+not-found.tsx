import React, { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import { usePathname, useRouter } from 'expo-router';
import { EmptyState } from '../src/components';
import { useFamily } from '../src/family/FamilyProvider';
import { extractInviteCodeFromUrl } from '../src/family/invite';
import { useTheme } from '../src/theme/ThemeProvider';

export default function NotFoundScreen() {
  const router = useRouter();
  const pathname = usePathname();
  const { theme } = useTheme();
  const { pendingInviteCode } = useFamily();

  useEffect(() => {
    const code = extractInviteCodeFromUrl(pathname) ?? pendingInviteCode;
    if (code) {
      router.replace({ pathname: '/join/[code]', params: { code } });
    }
  }, [pathname, pendingInviteCode, router]);

  return (
    <View style={[styles.container, { backgroundColor: theme.colors.background }]}>
      <EmptyState
        title="Page not found"
        description="This screen does not exist. Head back to Home."
        actionLabel="Go to Home"
        onAction={() => router.replace('/')}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'center',
    padding: 16,
  },
});
