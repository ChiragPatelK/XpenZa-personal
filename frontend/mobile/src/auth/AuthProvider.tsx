import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import type { Session, User } from '@supabase/supabase-js';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { resetAiChatStore } from '../insights/aiChatStore';
import { formatAuthError } from './errors';
import type { Profile } from '../types/database';

WebBrowser.maybeCompleteAuthSession();

export const AUTH_REDIRECT_URL = Linking.createURL('auth/callback');

interface AuthResult {
  error: string | null;
  needsEmailConfirmation?: boolean;
}

interface AuthContextValue {
  session: Session | null;
  user: User | null;
  profile: Profile | null;
  loading: boolean;
  isRecovery: boolean;
  isConfigured: boolean;
  signInWithEmail: (email: string, password: string) => Promise<AuthResult>;
  signUpWithEmail: (name: string, email: string, password: string) => Promise<AuthResult>;
  sendPasswordReset: (email: string) => Promise<AuthResult>;
  updatePassword: (newPassword: string) => Promise<AuthResult>;
  updateProfileName: (name: string) => Promise<AuthResult>;
  signInWithGoogle: () => Promise<AuthResult>;
  signOut: () => Promise<void>;
  clearRecovery: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function parseAuthParams(url: string): Record<string, string> {
  const params: Record<string, string> = {};
  const hashIndex = url.indexOf('#');
  const queryIndex = url.indexOf('?');

  const parsePart = (part: string) => {
    for (const pair of part.split('&')) {
      if (!pair) continue;
      const [rawKey, rawVal = ''] = pair.split('=');
      if (rawKey) {
        params[decodeURIComponent(rawKey)] = decodeURIComponent(rawVal);
      }
    }
  };

  if (queryIndex !== -1) {
    const queryEnd = hashIndex !== -1 && hashIndex > queryIndex ? hashIndex : url.length;
    parsePart(url.slice(queryIndex + 1, queryEnd));
  }
  if (hashIndex !== -1) {
    parsePart(url.slice(hashIndex + 1));
  }
  return params;
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const [isRecovery, setIsRecovery] = useState(false);

  const loadProfile = useCallback(async (userId: string, fallbackName?: string) => {
    const { data, error } = await supabase
      .from('profiles')
      .select('id, name, phone, created_at, is_deleted, deleted_at')
      .eq('id', userId)
      .maybeSingle();

    if (!error && data) {
      const prof = data as Profile;
      if (prof.is_deleted) {
        resetAiChatStore();
        await supabase.auth.signOut();
        setProfile(null);
        return;
      }
      setProfile(prof);
      return;
    }

    if (fallbackName) {
      const { data: inserted } = await supabase
        .from('profiles')
        .upsert({ id: userId, name: fallbackName }, { onConflict: 'id', ignoreDuplicates: true })
        .select('id, name, phone, created_at, is_deleted, deleted_at')
        .maybeSingle();
      if (inserted && !(inserted as Profile).is_deleted) {
        setProfile(inserted as Profile);
      }
    }
  }, []);

  const handleAuthUrl = useCallback(async (url: string) => {
    const params = parseAuthParams(url);
    if (params.type === 'recovery') {
      setIsRecovery(true);
    }
    if (params.code) {
      await supabase.auth.exchangeCodeForSession(params.code);
      return;
    }
    if (params.access_token && params.refresh_token) {
      await supabase.auth.setSession({
        access_token: params.access_token,
        refresh_token: params.refresh_token,
      });
    }
  }, []);

  useEffect(() => {
    let mounted = true;

    const init = async () => {
      try {
        const initialUrl = await Linking.getInitialURL();
        if (initialUrl && initialUrl.includes('auth/callback')) {
          await handleAuthUrl(initialUrl);
        }

        const { data } = await supabase.auth.getSession();
        if (!mounted) return;
        setSession(data.session);
        if (data.session?.user) {
          const metaName =
            (data.session.user.user_metadata?.full_name as string | undefined) ??
            (data.session.user.user_metadata?.name as string | undefined) ??
            data.session.user.email?.split('@')[0];
          await loadProfile(data.session.user.id, metaName);
        }
      } finally {
        if (mounted) setLoading(false);
      }
    };

    init();

    const { data: authListener } = supabase.auth.onAuthStateChange((event, nextSession) => {
      setSession(nextSession);
      if (event === 'PASSWORD_RECOVERY') {
        setIsRecovery(true);
      }
      if (nextSession?.user) {
        const metaName =
          (nextSession.user.user_metadata?.full_name as string | undefined) ??
          (nextSession.user.user_metadata?.name as string | undefined) ??
          nextSession.user.email?.split('@')[0];
        void loadProfile(nextSession.user.id, metaName);
      } else {
        setProfile(null);
      }
    });

    const linkSub = Linking.addEventListener('url', ({ url }) => {
      if (url.includes('auth/callback')) {
        void handleAuthUrl(url);
      }
    });

    return () => {
      mounted = false;
      authListener.subscription.unsubscribe();
      linkSub.remove();
    };
  }, [handleAuthUrl, loadProfile]);

  const signInWithEmail = useCallback(async (email: string, password: string): Promise<AuthResult> => {
    try {
      const { error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      return { error: error ? formatAuthError(error) : null };
    } catch (err) {
      return { error: formatAuthError(err) };
    }
  }, []);

  const signUpWithEmail = useCallback(
    async (name: string, email: string, password: string): Promise<AuthResult> => {
      try {
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            data: { full_name: name.trim() },
            emailRedirectTo: AUTH_REDIRECT_URL,
          },
        });
        if (error) return { error: formatAuthError(error) };
        const needsEmailConfirmation = Boolean(data.user && !data.session);
        return { error: null, needsEmailConfirmation };
      } catch (err) {
        return { error: formatAuthError(err) };
      }
    },
    []
  );

  const sendPasswordReset = useCallback(async (email: string): Promise<AuthResult> => {
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
        redirectTo: AUTH_REDIRECT_URL,
      });
      return { error: error ? formatAuthError(error) : null };
    } catch (err) {
      return { error: formatAuthError(err) };
    }
  }, []);

  const updatePassword = useCallback(async (newPassword: string): Promise<AuthResult> => {
    try {
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (!error) setIsRecovery(false);
      return { error: error ? formatAuthError(error) : null };
    } catch (err) {
      return { error: formatAuthError(err) };
    }
  }, []);

  const signInWithGoogle = useCallback(async (): Promise<AuthResult> => {
    try {
      const { data, error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: AUTH_REDIRECT_URL,
          skipBrowserRedirect: true,
        },
      });
      if (error) return { error: formatAuthError(error) };
      if (!data?.url) return { error: 'Could not start Google sign-in.' };

      const result = await WebBrowser.openAuthSessionAsync(data.url, AUTH_REDIRECT_URL);
      if (result.type === 'cancel' || result.type === 'dismiss') {
        return { error: 'Google sign-in was cancelled.' };
      }
      if (result.type !== 'success' || !result.url) {
        return { error: 'Google sign-in did not complete.' };
      }

      await handleAuthUrl(result.url);
      return { error: null };
    } catch (err) {
      return { error: formatAuthError(err) };
    }
  }, [handleAuthUrl]);

  const updateProfileName = useCallback(
    async (name: string): Promise<AuthResult> => {
      const uid = session?.user?.id;
      if (!uid) return { error: 'Not signed in' };
      const clean = name.trim();
      if (!clean || clean.length > 60) {
        return { error: 'Name must be between 1 and 60 characters' };
      }
      try {
        const { error } = await supabase.from('profiles').update({ name: clean }).eq('id', uid);
        if (error) return { error: formatAuthError(error) };
        await loadProfile(uid);
        return { error: null };
      } catch (err) {
        return { error: formatAuthError(err) };
      }
    },
    [session?.user?.id, loadProfile]
  );

  const signOut = useCallback(async () => {
    setIsRecovery(false);
    resetAiChatStore();
    await supabase.auth.signOut();
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      user: session?.user ?? null,
      profile,
      loading,
      isRecovery,
      isConfigured: isSupabaseConfigured,
      signInWithEmail,
      signUpWithEmail,
      sendPasswordReset,
      updatePassword,
      updateProfileName,
      signInWithGoogle,
      signOut,
      clearRecovery: () => setIsRecovery(false),
    }),
    [
      session,
      profile,
      loading,
      isRecovery,
      signInWithEmail,
      signUpWithEmail,
      sendPasswordReset,
      updatePassword,
      updateProfileName,
      signInWithGoogle,
      signOut,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return ctx;
}
