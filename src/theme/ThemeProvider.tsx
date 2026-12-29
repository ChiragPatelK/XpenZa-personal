import * as SecureStore from 'expo-secure-store';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useColorScheme } from 'react-native';
import { AppTheme, ThemeMode, getTheme } from './theme';

const THEME_STORAGE_KEY = 'xpenza_theme_mode_v1';
const HIDE_AMOUNTS_KEY = 'xpenza_hide_amounts_v1';

interface ThemeContextValue {
  theme: AppTheme;
  mode: ThemeMode;
  setMode: (mode: ThemeMode) => void;
  toggleMode: () => void;
  hideAmounts: boolean;
  setHideAmounts: (hide: boolean) => void;
  toggleHideAmounts: () => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

export function ThemeProvider({
  children,
  initialMode,
}: {
  children: React.ReactNode;
  initialMode?: ThemeMode;
}) {
  const systemScheme = useColorScheme();
  const [overrideMode, setOverrideMode] = useState<ThemeMode | undefined>(initialMode);
  const [hideAmounts, setHideAmountsState] = useState(false);

  useEffect(() => {
    let mounted = true;
    SecureStore.getItemAsync(HIDE_AMOUNTS_KEY)
      .then((saved) => {
        if (mounted && saved === '1') setHideAmountsState(true);
      })
      .catch(() => {});
    if (initialMode === undefined) {
      SecureStore.getItemAsync(THEME_STORAGE_KEY)
        .then((saved) => {
          if (!mounted) return;
          if (saved === 'light' || saved === 'dark') {
            setOverrideMode(saved);
          }
        })
        .catch(() => {});
    }
    return () => {
      mounted = false;
    };
  }, [initialMode]);

  const setHideAmounts = useCallback((hide: boolean) => {
    setHideAmountsState(hide);
    SecureStore.setItemAsync(HIDE_AMOUNTS_KEY, hide ? '1' : '0').catch(() => {});
  }, []);

  const toggleHideAmounts = useCallback(() => {
    setHideAmountsState((prev) => {
      const next = !prev;
      SecureStore.setItemAsync(HIDE_AMOUNTS_KEY, next ? '1' : '0').catch(() => {});
      return next;
    });
  }, []);

  const mode: ThemeMode = overrideMode ?? (systemScheme === 'dark' ? 'dark' : 'light');

  const setMode = useCallback((next: ThemeMode) => {
    setOverrideMode(next);
    SecureStore.setItemAsync(THEME_STORAGE_KEY, next).catch(() => {});
  }, []);

  const toggleMode = useCallback(() => {
    setOverrideMode((prev) => {
      const next: ThemeMode = (prev ?? mode) === 'light' ? 'dark' : 'light';
      SecureStore.setItemAsync(THEME_STORAGE_KEY, next).catch(() => {});
      return next;
    });
  }, [mode]);

  const value = useMemo<ThemeContextValue>(
    () => ({
      theme: getTheme(mode),
      mode,
      setMode,
      toggleMode,
      hideAmounts,
      setHideAmounts,
      toggleHideAmounts,
    }),
    [mode, setMode, toggleMode, hideAmounts, setHideAmounts, toggleHideAmounts]
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error('useTheme must be used within a ThemeProvider');
  }
  return ctx;
}
