import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useAuth } from '../auth/AuthProvider';
import { formatAuthError } from '../auth/errors';
import { ExpoSecureStoreAdapter, supabase } from '../lib/supabase';
import type { Family, FamilyInvite, FamilyMember, FamilyRole, FamilyVisibility } from '../types/database';
import { normalizeInviteCode } from './invite';

const PENDING_INVITE_KEY = 'xpenza_pending_invite_code';

export interface FamilyMemberWithProfile extends FamilyMember {
  profile_name: string;
}

interface ActionResult {
  error: string | null;
}

interface FamilyContextValue {
  family: Family | null;
  myMembership: FamilyMember | null;
  myRole: FamilyRole | null;
  members: FamilyMemberWithProfile[];
  invite: FamilyInvite | null;
  loading: boolean;
  pendingInviteCode: string | null;
  setPendingInviteCode: (code: string | null) => Promise<void>;
  refreshFamily: () => Promise<void>;
  createFamily: (name: string, relation?: string) => Promise<ActionResult>;
  joinFamilyByCode: (code: string, relation?: string) => Promise<ActionResult>;
  resetInviteCode: () => Promise<ActionResult>;
  setVisibility: (visibility: FamilyVisibility) => Promise<ActionResult>;
  setMemberRole: (userId: string, role: 'co_head' | 'member') => Promise<ActionResult>;
  removeMember: (userId: string) => Promise<ActionResult>;
  transferHead: (userId: string) => Promise<ActionResult>;
  leaveFamily: () => Promise<ActionResult>;
  updateMyRelation: (relation: string) => Promise<ActionResult>;
  renameFamily: (name: string) => Promise<ActionResult>;
}

const FamilyContext = createContext<FamilyContextValue | null>(null);

export function FamilyProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const [family, setFamily] = useState<Family | null>(null);
  const [myMembership, setMyMembership] = useState<FamilyMember | null>(null);
  const [members, setMembers] = useState<FamilyMemberWithProfile[]>([]);
  const [invite, setInvite] = useState<FamilyInvite | null>(null);
  const [loading, setLoading] = useState(true);
  const [pendingInviteCode, setPendingInviteState] = useState<string | null>(null);

  useEffect(() => {
    ExpoSecureStoreAdapter.getItem(PENDING_INVITE_KEY)
      .then((val) => {
        if (val) setPendingInviteState(val);
      })
      .catch(() => {});
  }, []);

  const setPendingInviteCode = useCallback(async (code: string | null) => {
    const clean = code ? normalizeInviteCode(code) : null;
    setPendingInviteState(clean);
    if (clean) {
      await ExpoSecureStoreAdapter.setItem(PENDING_INVITE_KEY, clean);
    } else {
      await ExpoSecureStoreAdapter.removeItem(PENDING_INVITE_KEY);
    }
  }, []);

  const refreshFamily = useCallback(async () => {
    if (!user) {
      setFamily(null);
      setMyMembership(null);
      setMembers([]);
      setInvite(null);
      setLoading(false);
      return;
    }

    setLoading(true);
    try {
      const { data: myRow, error: myErr } = await supabase
        .from('family_members')
        .select('*')
        .eq('user_id', user.id)
        .is('left_at', null)
        .maybeSingle();

      if (myErr || !myRow) {
        setFamily(null);
        setMyMembership(null);
        setMembers([]);
        setInvite(null);
        return;
      }

      const membership = myRow as FamilyMember;
      setMyMembership(membership);

      const [{ data: famRow }, { data: memberRows }] = await Promise.all([
        supabase.from('families').select('*').eq('id', membership.family_id).maybeSingle(),
        supabase
          .from('family_members')
          .select('*, profiles(name)')
          .eq('family_id', membership.family_id)
          .is('left_at', null)
          .order('joined_at', { ascending: true }),
      ]);

      setFamily((famRow as Family | null) ?? null);

      const mappedMembers: FamilyMemberWithProfile[] = (memberRows ?? []).map((row) => {
        const raw = row as FamilyMember & { profiles?: { name?: string } | null };
        return {
          id: raw.id,
          user_id: raw.user_id,
          family_id: raw.family_id,
          role: raw.role,
          relation: raw.relation,
          joined_at: raw.joined_at,
          left_at: raw.left_at,
          profile_name: raw.profiles?.name?.trim() || 'Member',
        };
      });
      setMembers(mappedMembers);

      if (membership.role === 'primary_head') {
        const { data: invRow } = await supabase
          .from('family_invites')
          .select('*')
          .eq('family_id', membership.family_id)
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle();
        setInvite((invRow as FamilyInvite | null) ?? null);
      } else {
        setInvite(null);
      }
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void refreshFamily();
    }, 0);
    return () => clearTimeout(timer);
  }, [refreshFamily]);

  const runRpc = useCallback(
    async (fn: string, params?: Record<string, unknown>): Promise<ActionResult> => {
      try {
        const { error } = await supabase.rpc(fn, params);
        if (error) return { error: formatAuthError(error) };
        await refreshFamily();
        return { error: null };
      } catch (err) {
        return { error: formatAuthError(err) };
      }
    },
    [refreshFamily]
  );

  const createFamily = useCallback(
    (name: string, relation?: string) =>
      runRpc('create_family', { p_name: name, p_relation: relation ?? null }),
    [runRpc]
  );

  const joinFamilyByCode = useCallback(
    async (code: string, relation?: string): Promise<ActionResult> => {
      try {
        const { data, error } = await supabase.rpc('join_family_by_code', {
          p_code: normalizeInviteCode(code),
          p_relation: relation ?? null,
        });
        if (error) return { error: formatAuthError(error) };
        const payload = data as { ok?: boolean; error?: string } | null;
        if (payload && payload.ok === false) {
          return { error: payload.error ?? 'Could not join family' };
        }
        await setPendingInviteCode(null);
        await refreshFamily();
        return { error: null };
      } catch (err) {
        return { error: formatAuthError(err) };
      }
    },
    [refreshFamily, setPendingInviteCode]
  );

  const resetInviteCode = useCallback(() => runRpc('reset_family_invite'), [runRpc]);

  const setVisibility = useCallback(
    (visibility: FamilyVisibility) =>
      runRpc('set_family_visibility', { p_visibility: visibility }),
    [runRpc]
  );

  const setMemberRole = useCallback(
    (userId: string, role: 'co_head' | 'member') =>
      runRpc('set_member_role', { p_target_user_id: userId, p_role: role }),
    [runRpc]
  );

  const removeMember = useCallback(
    (userId: string) => runRpc('remove_family_member', { p_target_user_id: userId }),
    [runRpc]
  );

  const transferHead = useCallback(
    (userId: string) => runRpc('transfer_primary_head', { p_new_head_user_id: userId }),
    [runRpc]
  );

  const leaveFamily = useCallback(() => runRpc('leave_family'), [runRpc]);

  const updateMyRelation = useCallback(
    async (relation: string): Promise<ActionResult> => {
      if (!user || !family) return { error: 'No active family' };
      const clean = relation.trim();
      try {
        const { error } = await supabase
          .from('family_members')
          .update({ relation: clean || null })
          .eq('family_id', family.id)
          .eq('user_id', user.id)
          .is('left_at', null);
        if (error) return { error: formatAuthError(error) };
        await refreshFamily();
        return { error: null };
      } catch (err) {
        return { error: formatAuthError(err) };
      }
    },
    [user, family, refreshFamily]
  );

  const renameFamily = useCallback(
    async (name: string): Promise<ActionResult> => {
      if (!user || !family) return { error: 'No active family' };
      if (myMembership?.role !== 'primary_head') {
        return { error: 'Only the primary head can rename the family' };
      }
      const clean = name.trim();
      if (!clean) return { error: 'Family name is required' };
      if (clean === family.name.trim()) return { error: null };
      try {
        const { error } = await supabase
          .from('families')
          .update({ name: clean })
          .eq('id', family.id);
        if (error) return { error: formatAuthError(error) };
        await refreshFamily();
        return { error: null };
      } catch (err) {
        return { error: formatAuthError(err) };
      }
    },
    [user, family, myMembership?.role, refreshFamily]
  );

  const value = useMemo<FamilyContextValue>(
    () => ({
      family,
      myMembership,
      myRole: myMembership?.role ?? null,
      members,
      invite,
      loading,
      pendingInviteCode,
      setPendingInviteCode,
      refreshFamily,
      createFamily,
      joinFamilyByCode,
      resetInviteCode,
      setVisibility,
      setMemberRole,
      removeMember,
      transferHead,
      leaveFamily,
      updateMyRelation,
      renameFamily,
    }),
    [
      family,
      myMembership,
      members,
      invite,
      loading,
      pendingInviteCode,
      setPendingInviteCode,
      refreshFamily,
      createFamily,
      joinFamilyByCode,
      resetInviteCode,
      setVisibility,
      setMemberRole,
      removeMember,
      transferHead,
      leaveFamily,
      updateMyRelation,
      renameFamily,
    ]
  );

  return <FamilyContext.Provider value={value}>{children}</FamilyContext.Provider>;
}

export function useFamily(): FamilyContextValue {
  const ctx = useContext(FamilyContext);
  if (!ctx) {
    throw new Error('useFamily must be used within a FamilyProvider');
  }
  return ctx;
}
