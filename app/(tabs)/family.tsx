import React, { useState } from 'react';
import { ActivityIndicator, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  Crown,
  Eye,
  LogOut,
  RefreshCw,
  Share2,
  ShieldCheck,
  UserMinus,
  UserPlus,
  Users,
} from 'lucide-react-native';
import { useAuth } from '../../src/auth/AuthProvider';
import { BottomSheet, Button, Card, Chip, Input, Toast } from '../../src/components';
import { FamilyMemberWithProfile, useFamily } from '../../src/family/FamilyProvider';
import { buildInviteLink, normalizeInviteCode, validateInviteCode } from '../../src/family/invite';
import { FamilyMoneySection } from '../../src/money/FamilyMoneySection';
import { useTheme } from '../../src/theme/ThemeProvider';

type SetupTab = 'create' | 'join';

const ROLE_LABELS: Record<string, string> = {
  primary_head: 'Primary head',
  co_head: 'Co-head',
  member: 'Member',
};

export default function FamilyTabScreen() {
  const { theme } = useTheme();
  const { colors, fonts, spacing } = theme;
  const { user } = useAuth();
  const {
    family,
    myRole,
    members,
    invite,
    loading,
    createFamily,
    joinFamilyByCode,
    resetInviteCode,
    setVisibility,
    setMemberRole,
    removeMember,
    transferHead,
    leaveFamily,
  } = useFamily();

  const [setupTab, setSetupTab] = useState<SetupTab>('create');
  const [familyName, setFamilyName] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [relation, setRelation] = useState('');
  const [busy, setBusy] = useState(false);
  const [selectedMember, setSelectedMember] = useState<FamilyMemberWithProfile | null>(null);
  const [leaveSheetOpen, setLeaveSheetOpen] = useState(false);
  const [toast, setToast] = useState<{ message: string; tone: 'green' | 'red' | 'yellow' } | null>(
    null
  );

  const isPrimaryHead = myRole === 'primary_head';

  const handleCreate = async () => {
    if (!familyName.trim()) {
      setToast({ message: 'Family name is required', tone: 'red' });
      return;
    }
    setBusy(true);
    try {
      const res = await createFamily(familyName, relation);
      if (res.error) setToast({ message: res.error, tone: 'red' });
      else {
        setFamilyName('');
        setRelation('');
        setToast({ message: 'Family created!', tone: 'green' });
      }
    } finally {
      setBusy(false);
    }
  };

  const handleJoin = async () => {
    const err = validateInviteCode(inviteCode);
    if (err) {
      setToast({ message: err, tone: 'red' });
      return;
    }
    setBusy(true);
    try {
      const res = await joinFamilyByCode(inviteCode, relation);
      if (res.error) setToast({ message: res.error, tone: 'red' });
      else {
        setInviteCode('');
        setRelation('');
        setToast({ message: 'Joined family!', tone: 'green' });
      }
    } finally {
      setBusy(false);
    }
  };

  const handleShareInvite = async () => {
    if (!invite) return;
    const link = buildInviteLink(invite.code);
    await Share.share({
      message: `Join our family "${family?.name}" on XpenZa!\nCode: ${invite.code}\nLink: ${link}`,
    });
  };

  const handleResetInvite = async () => {
    setBusy(true);
    try {
      const res = await resetInviteCode();
      if (res.error) setToast({ message: res.error, tone: 'red' });
      else setToast({ message: 'New 7-day invite code generated', tone: 'green' });
    } finally {
      setBusy(false);
    }
  };

  const handleToggleVisibility = async () => {
    if (!family) return;
    const next =
      family.visibility === 'private_by_default' ? 'everyone_sees_all' : 'private_by_default';
    setBusy(true);
    try {
      const res = await setVisibility(next);
      if (res.error) setToast({ message: res.error, tone: 'red' });
      else
        setToast({
          message:
            next === 'everyone_sees_all'
              ? 'Visibility set to Everyone sees all'
              : 'Visibility set to Private by default',
          tone: 'green',
        });
    } finally {
      setBusy(false);
    }
  };

  const handleMemberAction = async (fn: () => Promise<{ error: string | null }>, okMsg: string) => {
    setBusy(true);
    try {
      const res = await fn();
      if (res.error) setToast({ message: res.error, tone: 'red' });
      else {
        setSelectedMember(null);
        setToast({ message: okMsg, tone: 'green' });
      }
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmLeave = async () => {
    setBusy(true);
    try {
      const res = await leaveFamily();
      if (res.error) {
        setLeaveSheetOpen(false);
        setToast({ message: res.error, tone: 'red' });
      } else {
        setLeaveSheetOpen(false);
        setToast({ message: 'You left the family', tone: 'yellow' });
      }
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return (
      <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]}>
        <View style={styles.center}>
          <ActivityIndicator size="large" color={colors.text} />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]} edges={['top']}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[
          styles.scroll,
          { padding: spacing.lg, gap: spacing.lg, paddingBottom: spacing.xxl },
        ]}
      >
        <Text style={[styles.title, { color: colors.text, fontFamily: fonts.bold }]}>Family</Text>

        {toast ? (
          <Toast
            visible
            message={toast.message}
            tone={toast.tone}
            onDismiss={() => setToast(null)}
          />
        ) : null}

        {!family ? (
          <>
            <View style={styles.chipRow}>
              <Chip
                label="Create family"
                selected={setupTab === 'create'}
                tone="yellow"
                onPress={() => setSetupTab('create')}
              />
              <Chip
                label="Join by code"
                selected={setupTab === 'join'}
                tone="blue"
                onPress={() => setSetupTab('join')}
              />
            </View>

            {setupTab === 'create' ? (
              <Card tone="surface">
                <View style={{ gap: spacing.md }}>
                  <Input
                    label="Family name"
                    placeholder="e.g. Sharma Family"
                    value={familyName}
                    onChangeText={setFamilyName}
                    testID="input-family-name"
                  />
                  <Input
                    label="Your relation (optional)"
                    placeholder="e.g. Father, Mother"
                    value={relation}
                    onChangeText={setRelation}
                  />
                  <Button
                    label="Create family"
                    variant="primary"
                    fullWidth
                    loading={busy}
                    testID="create-family-button"
                    icon={<Users size={18} color={colors.onAccent} strokeWidth={2.5} />}
                    onPress={handleCreate}
                  />
                </View>
              </Card>
            ) : (
              <Card tone="surface">
                <View style={{ gap: spacing.md }}>
                  <Input
                    label="8-character invite code"
                    placeholder="e.g. ABCD2345"
                    value={inviteCode}
                    onChangeText={(t) => setInviteCode(normalizeInviteCode(t))}
                    autoCapitalize="characters"
                    maxLength={8}
                    testID="input-invite-code"
                  />
                  <Input
                    label="Your relation (optional)"
                    placeholder="e.g. Son, Daughter"
                    value={relation}
                    onChangeText={setRelation}
                  />
                  <Button
                    label="Join family"
                    variant="blue"
                    fullWidth
                    loading={busy}
                    testID="join-family-button"
                    icon={<UserPlus size={18} color={colors.onAccent} strokeWidth={2.5} />}
                    onPress={handleJoin}
                  />
                </View>
              </Card>
            )}
          </>
        ) : (
          <>
            <Card tone="yellow">
              <View style={styles.familyHeader}>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.familyName, { color: colors.onAccent, fontFamily: fonts.bold }]}>
                    {family.name}
                  </Text>
                  <Text style={[styles.metaText, { color: colors.onAccent, fontFamily: fonts.medium }]}>
                    Your role: {ROLE_LABELS[myRole ?? 'member']} · {members.length} active
                  </Text>
                </View>
                <Crown size={24} color={colors.onAccent} strokeWidth={2.5} />
              </View>
            </Card>

            {isPrimaryHead ? (
              <Card tone="surface">
                <View style={{ gap: spacing.md }}>
                  <Text style={[styles.sectionTitle, { color: colors.text, fontFamily: fonts.bold }]}>
                    Invite &amp; visibility
                  </Text>
                  <View style={styles.inviteBox}>
                    <Text style={[styles.inviteCode, { color: colors.text, fontFamily: fonts.bold }]}>
                      {invite?.code ?? '--------'}
                    </Text>
                    <Text style={[styles.smallMuted, { color: colors.textMuted, fontFamily: fonts.regular }]}>
                      {invite
                        ? `Expires ${new Date(invite.expires_at).toLocaleDateString('en-IN')}`
                        : 'No active code'}
                    </Text>
                  </View>
                  <View style={styles.rowGap}>
                    <Button
                      label="Share link"
                      variant="blue"
                      icon={<Share2 size={18} color={colors.onAccent} strokeWidth={2.5} />}
                      onPress={() => void handleShareInvite()}
                    />
                    <Button
                      label="Reset code"
                      variant="surface"
                      loading={busy}
                      icon={<RefreshCw size={18} color={colors.text} strokeWidth={2.5} />}
                      onPress={handleResetInvite}
                    />
                  </View>

                  <Button
                    label={
                      family.visibility === 'everyone_sees_all'
                        ? 'Visibility: Everyone sees all'
                        : 'Visibility: Private by default'
                    }
                    variant={family.visibility === 'everyone_sees_all' ? 'green' : 'secondary'}
                    fullWidth
                    loading={busy}
                    icon={
                      <Eye
                        size={18}
                        color={
                          family.visibility === 'everyone_sees_all' ? colors.onAccent : colors.text
                        }
                        strokeWidth={2.5}
                      />
                    }
                    onPress={handleToggleVisibility}
                  />
                </View>
              </Card>
            ) : (
              <Card tone="surface">
                <Text style={[styles.smallMuted, { color: colors.textMuted, fontFamily: fonts.medium }]}>
                  Visibility:{' '}
                  {family.visibility === 'everyone_sees_all'
                    ? 'Everyone sees all'
                    : 'Private by default (heads see non-private entries)'}
                </Text>
              </Card>
            )}

            <View style={{ gap: spacing.md }}>
              <Text style={[styles.sectionTitle, { color: colors.text, fontFamily: fonts.bold }]}>
                Members
              </Text>
              {members.map((m) => {
                const isMe = m.user_id === user?.id;
                return (
                  <Card key={m.id} tone="surface">
                    <View style={styles.memberRow}>
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.memberName, { color: colors.text, fontFamily: fonts.bold }]}>
                          {m.profile_name}
                          {isMe ? ' (You)' : ''}
                        </Text>
                        <Text style={[styles.smallMuted, { color: colors.textMuted, fontFamily: fonts.regular }]}>
                          {ROLE_LABELS[m.role]}
                          {m.relation ? ` · ${m.relation}` : ''}
                        </Text>
                      </View>
                      {isPrimaryHead && !isMe ? (
                        <Button
                          label="Manage"
                          variant="secondary"
                          onPress={() => setSelectedMember(m)}
                        />
                      ) : null}
                    </View>
                  </Card>
                );
              })}
            </View>

            {user ? (
              <FamilyMoneySection
                userId={user.id}
                myRole={myRole}
                members={members}
                onToast={(message, tone) => setToast({ message, tone })}
              />
            ) : null}

            <Button
              label="Leave family"
              variant="red"
              fullWidth
              icon={<LogOut size={18} color={colors.onAccent} strokeWidth={2.5} />}
              onPress={() => setLeaveSheetOpen(true)}
            />
          </>
        )}
      </ScrollView>

      <BottomSheet
        visible={Boolean(selectedMember)}
        title={selectedMember ? `Manage ${selectedMember.profile_name}` : 'Manage member'}
        onClose={() => setSelectedMember(null)}
      >
        {selectedMember ? (
          <View style={{ gap: spacing.md }}>
            <Button
              label={
                selectedMember.role === 'co_head' ? 'Remove Co-head role' : 'Appoint as Co-head'
              }
              variant="blue"
              fullWidth
              loading={busy}
              icon={<ShieldCheck size={18} color={colors.onAccent} strokeWidth={2.5} />}
              onPress={() =>
                handleMemberAction(
                  () =>
                    setMemberRole(
                      selectedMember.user_id,
                      selectedMember.role === 'co_head' ? 'member' : 'co_head'
                    ),
                  selectedMember.role === 'co_head' ? 'Co-head removed' : 'Appointed Co-head'
                )
              }
            />
            <Button
              label="Transfer Primary headship"
              variant="primary"
              fullWidth
              loading={busy}
              icon={<Crown size={18} color={colors.onAccent} strokeWidth={2.5} />}
              onPress={() =>
                handleMemberAction(
                  () => transferHead(selectedMember.user_id),
                  'Primary headship transferred'
                )
              }
            />
            <Button
              label="Remove from family"
              variant="red"
              fullWidth
              loading={busy}
              icon={<UserMinus size={18} color={colors.onAccent} strokeWidth={2.5} />}
              onPress={() =>
                handleMemberAction(
                  () => removeMember(selectedMember.user_id),
                  'Member removed from family'
                )
              }
            />
          </View>
        ) : null}
      </BottomSheet>

      <BottomSheet
        visible={leaveSheetOpen}
        title="Leave family?"
        onClose={() => setLeaveSheetOpen(false)}
      >
        <View style={{ gap: spacing.md }}>
          <Text style={[styles.smallMuted, { color: colors.text, fontFamily: fonts.regular }]}>
            Your access to family data will end immediately. Past expenses stay in family history
            without private details.
          </Text>
          <Button
            label="Confirm leave"
            variant="red"
            fullWidth
            loading={busy}
            onPress={handleConfirmLeave}
          />
          <Button label="Cancel" variant="surface" fullWidth onPress={() => setLeaveSheetOpen(false)} />
        </View>
      </BottomSheet>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  scroll: { flexGrow: 1 },
  title: { fontSize: 28 },
  chipRow: { flexDirection: 'row', gap: 10 },
  familyHeader: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  familyName: { fontSize: 22 },
  metaText: { fontSize: 14, marginTop: 2 },
  sectionTitle: { fontSize: 18 },
  inviteBox: { gap: 2 },
  inviteCode: { fontSize: 24, letterSpacing: 2 },
  smallMuted: { fontSize: 14, lineHeight: 20 },
  rowGap: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  memberRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  memberName: { fontSize: 16 },
});
