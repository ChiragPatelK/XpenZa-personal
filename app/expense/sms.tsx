import React, { useEffect, useState } from 'react';
import {
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  MessageSquare,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react-native';
import { useAuth } from '../../src/auth/AuthProvider';
import { Button, Card, Toast } from '../../src/components';
import { useExpenses } from '../../src/expenses/ExpensesProvider';
import { supabase } from '../../src/lib/supabase';
import {
  getLastSmsSyncMs,
  getSmsAutoSyncMode,
  getSmsDevTestConfig,
  parseTestSenderList,
  processSmsBatch,
  promoteIgnoredSmsToPayment,
  resolveSmsReviewItem,
  runSmsSync,
  setSmsAutoSyncMode,
  setSmsDevTestConfig,
  SmsAutoSyncMode,
  SmsReviewItem,
  SmsSkipDetail,
  SmsSyncSummary,
} from '../../src/capture/smsClient';
import {
  hasSmsPermission,
  requestSmsPermission,
} from '../../src/capture/smsBridge';
import { useTheme } from '../../src/theme/ThemeProvider';

const LOOKBACK_OPTIONS = [
  { label: 'Today', days: 1 },
  { label: '7 days (Default)', days: 7 },
  { label: '14 days', days: 14 },
  { label: '30 days', days: 30 },
  { label: '90 days', days: 90 },
  { label: '1 year', days: 365 },
];

interface DraftEditState {
  vendor: string;
  categoryId: string;
  rememberRule: boolean;
}

export default function SmsCaptureScreen() {
  const router = useRouter();
  const { theme } = useTheme();
  const { colors, fonts, spacing } = theme;
  const { profile } = useAuth();
  const { categories, vendorRules, refreshExpenses, saveVendorRule } = useExpenses();

  const [permissionState, setPermissionState] = useState<
    'checking' | 'granted' | 'denied' | 'never_ask_again'
  >('checking');
  const [lastSyncMs, setLastSyncMsState] = useState<number | null>(null);
  const [lookbackDays, setLookbackDays] = useState<number>(7);
  const [autoSyncMode, setAutoSyncState] = useState<SmsAutoSyncMode>('off');
  const [devTestEnabled, setDevTestEnabled] = useState(false);
  const [devTestSenders, setDevTestSenders] = useState('');
  const [syncing, setSyncing] = useState(false);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [summary, setSummary] = useState<SmsSyncSummary | null>(null);
  const [reviewItems, setReviewItems] = useState<SmsReviewItem[]>([]);
  const [edits, setEdits] = useState<Record<string, DraftEditState>>({});
  const [showSkipped, setShowSkipped] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  useEffect(() => {
    void (async () => {
      const granted = await hasSmsPermission();
      setPermissionState(granted ? 'granted' : 'denied');
      const [last, autoMode, devCfg] = await Promise.all([
        getLastSmsSyncMs(),
        getSmsAutoSyncMode(),
        getSmsDevTestConfig(),
      ]);
      setLastSyncMsState(last);
      setAutoSyncState(autoMode);
      setDevTestEnabled(devCfg.enabled);
      setDevTestSenders(devCfg.sendersText);
    })();
  }, []);

  const handleRequestPermission = async () => {
    const res = await requestSmsPermission();
    setPermissionState(res);
  };

  const handleToggleAutoSync = async (mode: SmsAutoSyncMode) => {
    setAutoSyncState(mode);
    await setSmsAutoSyncMode(mode);
    setToastMsg(
      mode === 'on_app_open'
        ? 'Auto-sync set to When I open the app.'
        : 'Auto-sync turned Off.'
    );
  };

  const handleSaveDevTest = async (nextEnabled: boolean, nextSenders: string) => {
    if (!__DEV__) return;
    setDevTestEnabled(nextEnabled);
    setDevTestSenders(nextSenders);
    await setSmsDevTestConfig({ enabled: nextEnabled, sendersText: nextSenders });
  };

  const handleSync = async (rescanWindowDays?: number) => {
    if (syncing) return;
    setSyncing(true);
    try {
      const result = await runSmsSync({
        lookbackDays,
        rescanDays: rescanWindowDays,
        categories,
        vendorRules,
        userName: profile?.name,
      });

      if (!result) {
        setToastMsg('Grant SMS permission first.');
        return;
      }

      const updatedLast = await getLastSmsSyncMs();
      setLastSyncMsState(updatedLast);

      const initialEdits: Record<string, DraftEditState> = {};
      for (const item of result.reviewItems) {
        if (item.kind === 'flagged_uncertain') {
          initialEdits[item.id] = {
            vendor: item.parsed.payee || '',
            categoryId: item.categoryId,
            rememberRule: Boolean(item.rawPayee || item.parsed.payee),
          };
        }
      }

      setSummary(result);
      setReviewItems(result.reviewItems);
      setEdits(initialEdits);
      await refreshExpenses();

      if (result.errors.length > 0) {
        setToastMsg(`Sync error: ${result.errors[0]}`);
      } else {
        setToastMsg(
          `Checked ${result.totalRead} SMS: ${result.saved} saved, ${result.flagged} to review, ${result.duplicatesSkipped} skipped.`
        );
      }
    } catch (err) {
      setToastMsg(err instanceof Error ? err.message : 'Could not read SMS inbox.');
    } finally {
      setSyncing(false);
    }
  };

  const handleRetryPending = async () => {
    if (!summary || summary.pendingMessages.length === 0 || syncing) return;
    setSyncing(true);
    try {
      const allowedTestSenders =
        __DEV__ && devTestEnabled ? parseTestSenderList(devTestSenders) : undefined;
      const retryRes = await processSmsBatch({
        messages: summary.pendingMessages,
        categories,
        vendorRules,
        useAiFallback: true,
        allowedTestSenders,
        userName: profile?.name,
      });
      setSummary(retryRes);
      setReviewItems(retryRes.reviewItems);
      await refreshExpenses();
      setToastMsg(
        retryRes.pendingRetry > 0
          ? `${retryRes.pendingRetry} still pending AI. Try again shortly.`
          : `Retried pending SMS: ${retryRes.saved} saved, ${retryRes.flagged} to review.`
      );
    } finally {
      setSyncing(false);
    }
  };

  const handlePromoteIgnored = async (detail: SmsSkipDetail) => {
    const res = await promoteIgnoredSmsToPayment({ detail, categories });
    if (res.ok) {
      setSummary((prev) =>
        prev
          ? {
              ...prev,
              skippedDetails: prev.skippedDetails.filter((item) => item.id !== detail.id),
              flagged: prev.flagged + 1,
            }
          : prev
      );
      await refreshExpenses();
      setToastMsg('Saved as flagged expense for review.');
    } else {
      setToastMsg(res.error || 'Could not save payment.');
    }
  };

  const handleResolve = async (
    item: SmsReviewItem,
    resolution: 'merge' | 'keep_both' | 'ack_reversal'
  ) => {
    const res = await resolveSmsReviewItem({ item, resolution });
    if (res.ok) {
      setReviewItems((prev) => prev.filter((r) => r.id !== item.id));
      await refreshExpenses();
      setToastMsg(
        resolution === 'merge'
          ? 'Merged with existing entry.'
          : resolution === 'keep_both'
            ? 'Kept both entries.'
            : 'Reversal acknowledged.'
      );
    } else {
      setToastMsg(res.error || 'Action failed. Please try again.');
    }
  };

  const handleSaveUnknownVendor = async (item: SmsReviewItem) => {
    if (!item.transactionId || savingId) return;
    const draft = edits[item.id] ?? {
      vendor: item.parsed.payee || '',
      categoryId: item.categoryId,
      rememberRule: false,
    };
    const cleanVendor = draft.vendor.trim();
    setSavingId(item.id);
    try {
      const { error } = await supabase
        .from('transactions')
        .update({
          note: cleanVendor || null,
          category_id: draft.categoryId,
          status: 'confirmed',
        })
        .eq('id', item.transactionId);

      if (error) {
        setToastMsg(error.message);
        return;
      }

      const matchKey = (item.rawPayee || cleanVendor).trim();
      if (draft.rememberRule && matchKey) {
        const ruleRes = await saveVendorRule(matchKey, null, draft.categoryId);
        if (ruleRes.error) {
          setToastMsg(`Saved expense, but rule failed: ${ruleRes.error}`);
        }
      }

      setReviewItems((prev) => prev.filter((r) => r.id !== item.id));
      await refreshExpenses();
      setToastMsg(
        draft.rememberRule && matchKey
          ? `Approved & remembered "${matchKey}".`
          : 'Expense approved.'
      );
    } finally {
      setSavingId(null);
    }
  };

  return (
    <SafeAreaView
      style={[styles.safe, { backgroundColor: colors.background }]}
      edges={['top', 'bottom']}
    >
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
            Bank SMS sync
          </Text>
        </View>

        {permissionState !== 'granted' ? (
          <Card tone="yellow">
            <View style={{ gap: spacing.md }}>
              <View style={styles.rowIcon}>
                <ShieldCheck size={24} color={colors.onAccent} strokeWidth={2.5} />
                <Text style={[styles.cardTitle, { color: colors.onAccent, fontFamily: fonts.bold }]}>
                  Read only bank &amp; payment SMS
                </Text>
              </View>
              <Text style={[styles.body, { color: colors.onAccent, fontFamily: fonts.medium }]}>
                XpenZa checks only trusted bank and UPI sender IDs on your phone. OTPs, personal
                chats, failed alerts, and collect requests are ignored and never uploaded.
              </Text>
              <Text style={[styles.body, { color: colors.onAccent, fontFamily: fonts.medium }]}>
                When local parsing needs help, a masked SMS (with account, card, phone, UPI ID,
                reference numbers, and your name removed) may be sent to AI services.
              </Text>
              {permissionState === 'never_ask_again' ? (
                <Text style={[styles.body, { color: colors.onAccent, fontFamily: fonts.bold }]}>
                  SMS permission is blocked in Android Settings. You can still use Cash, Text, Bill
                  Scan, and Screenshot Share anytime.
                </Text>
              ) : (
                <Button
                  label="Allow SMS Access"
                  variant="primary"
                  fullWidth
                  testID="sms-allow-button"
                  onPress={() => void handleRequestPermission()}
                />
              )}
              <Button
                label="Skip — Use App Without SMS"
                variant="surface"
                fullWidth
                testID="sms-skip-button"
                onPress={() => router.back()}
              />
            </View>
          </Card>
        ) : (
          <>
            <Card tone="surface">
              <View style={{ gap: spacing.md }}>
                <View style={styles.rowIcon}>
                  <MessageSquare size={22} color={colors.text} strokeWidth={2.5} />
                  <Text style={[styles.cardTitle, { color: colors.text, fontFamily: fonts.bold }]}>
                    {lastSyncMs === null ? 'First SMS sync' : 'Sync bank SMS'}
                  </Text>
                </View>

                {lastSyncMs === null ? (
                  <View style={{ gap: spacing.sm }}>
                    <Text
                      style={[styles.body, { color: colors.textMuted, fontFamily: fonts.medium }]}
                    >
                      How far back should XpenZa read?
                    </Text>
                    <View style={styles.chipRow}>
                      {LOOKBACK_OPTIONS.map((opt) => {
                        const active = lookbackDays === opt.days;
                        return (
                          <TouchableOpacity
                            key={opt.days}
                            onPress={() => setLookbackDays(opt.days)}
                            style={[
                              styles.chip,
                              {
                                backgroundColor: active ? colors.yellow : colors.surface,
                                borderColor: colors.border,
                              },
                            ]}
                          >
                            <Text
                              style={{
                                color: active ? colors.onAccent : colors.text,
                                fontFamily: fonts.bold,
                                fontSize: 13,
                              }}
                            >
                              {opt.label}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  </View>
                ) : (
                  <Text
                    style={[styles.body, { color: colors.textMuted, fontFamily: fonts.medium }]}
                  >
                    Last synced: {new Date(lastSyncMs).toLocaleString('en-IN')}. Re-syncing skips
                    duplicates automatically.
                  </Text>
                )}

                <Button
                  label={syncing ? 'Syncing SMS...' : 'Sync Bank SMS Now'}
                  variant="primary"
                  fullWidth
                  disabled={syncing}
                  testID="sms-sync-button"
                  onPress={() => void handleSync()}
                />

                {lastSyncMs !== null ? (
                  <View style={{ gap: spacing.sm }}>
                    <Text
                      style={[styles.metaNote, { color: colors.textMuted, fontFamily: fonts.medium }]}
                    >
                      Rescan window (skips already-saved SMS):
                    </Text>
                    <View style={styles.chipRow}>
                      {LOOKBACK_OPTIONS.map((opt) => {
                        const active = lookbackDays === opt.days;
                        return (
                          <TouchableOpacity
                            key={`rescan-${opt.days}`}
                            onPress={() => setLookbackDays(opt.days)}
                            style={[
                              styles.catChip,
                              {
                                backgroundColor: active ? colors.yellow : colors.surface,
                                borderColor: colors.border,
                              },
                            ]}
                          >
                            <Text
                              style={{
                                color: active ? colors.onAccent : colors.text,
                                fontFamily: fonts.bold,
                                fontSize: 12,
                              }}
                            >
                              {opt.days}d
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                    <Button
                      label={`Rescan last ${lookbackDays} ${lookbackDays === 1 ? 'day' : 'days'}`}
                      variant="surface"
                      fullWidth
                      disabled={syncing}
                      testID="sms-rescan-7d-button"
                      icon={<RefreshCw size={16} color={colors.text} strokeWidth={2.5} />}
                      onPress={() => void handleSync(lookbackDays)}
                    />
                  </View>
                ) : null}
              </View>
            </Card>

            <Card tone="surface">
              <View style={{ gap: spacing.sm }}>
                <Text style={[styles.cardTitle, { color: colors.text, fontFamily: fonts.bold }]}>
                  Auto-sync setting
                </Text>
                <View style={styles.chipRow}>
                  {(
                    [
                      { key: 'off', label: 'Off (Default)' },
                      { key: 'on_app_open', label: 'When I open the app' },
                    ] as const
                  ).map((opt) => {
                    const active = autoSyncMode === opt.key;
                    return (
                      <TouchableOpacity
                        key={opt.key}
                        onPress={() => void handleToggleAutoSync(opt.key)}
                        style={[
                          styles.chip,
                          {
                            backgroundColor: active ? colors.yellow : colors.surface,
                            borderColor: colors.border,
                          },
                        ]}
                      >
                        <Text
                          style={{
                            color: active ? colors.onAccent : colors.text,
                            fontFamily: fonts.bold,
                            fontSize: 13,
                          }}
                        >
                          {opt.label}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
                <Text style={[styles.metaNote, { color: colors.textMuted, fontFamily: fonts.regular }]}>
                  Note: &quot;All the time&quot; background sync is planned in future scope.
                </Text>
              </View>
            </Card>

            {__DEV__ ? (
              <Card tone="blue">
                <View style={{ gap: spacing.sm }}>
                  <Text
                    style={[styles.cardTitle, { color: colors.onAccent, fontFamily: fonts.bold }]}
                  >
                    DEV ONLY: Test SMS sender mode
                  </Text>
                  <Text style={[styles.body, { color: colors.onAccent, fontFamily: fonts.medium }]}>
                    Off by default and excluded from release builds. Enter comma-separated test
                    numbers to accept bank-style SMS sent from a test phone.
                  </Text>
                  <TouchableOpacity
                    onPress={() => void handleSaveDevTest(!devTestEnabled, devTestSenders)}
                    style={[
                      styles.rememberRow,
                      {
                        backgroundColor: colors.surface,
                        borderColor: colors.border,
                      },
                    ]}
                  >
                    <Text style={{ color: colors.text, fontFamily: fonts.bold, fontSize: 14 }}>
                      {devTestEnabled ? '☑' : '☐'} Enable dev test sender allowlist
                    </Text>
                  </TouchableOpacity>
                  <TextInput
                    value={devTestSenders}
                    onChangeText={(txt) => void handleSaveDevTest(devTestEnabled, txt)}
                    placeholder="e.g. +919876543210, +919999988888"
                    placeholderTextColor={colors.textMuted}
                    style={[
                      styles.input,
                      {
                        backgroundColor: colors.surface,
                        borderColor: colors.border,
                        color: colors.text,
                        fontFamily: fonts.medium,
                      },
                    ]}
                  />
                </View>
              </Card>
            ) : null}

            {summary && summary.errors.length > 0 ? (
              <Card tone="red">
                <View style={{ gap: spacing.xs }}>
                  <View style={styles.rowIcon}>
                    <AlertTriangle size={20} color={colors.onAccent} strokeWidth={2.5} />
                    <Text
                      style={[styles.cardTitle, { color: colors.onAccent, fontFamily: fonts.bold }]}
                    >
                      {summary.errors.length} SMS failed to save
                    </Text>
                  </View>
                  <Text style={[styles.body, { color: colors.onAccent, fontFamily: fonts.medium }]}>
                    {summary.errors[0]}
                  </Text>
                </View>
              </Card>
            ) : null}

            {summary ? (
              <Card tone="green">
                <View style={{ gap: spacing.xs }}>
                  <View style={styles.rowIcon}>
                    <CheckCircle2 size={20} color={colors.onAccent} strokeWidth={2.5} />
                    <Text
                      style={[styles.cardTitle, { color: colors.onAccent, fontFamily: fonts.bold }]}
                    >
                      Sync summary ({summary.totalRead} checked)
                    </Text>
                  </View>
                  <Text style={[styles.body, { color: colors.onAccent, fontFamily: fonts.medium }]}>
                    Saved expenses: {summary.saved} · Transfers: {summary.transfers}
                  </Text>
                  <Text style={[styles.body, { color: colors.onAccent, fontFamily: fonts.medium }]}>
                    Flagged for review: {summary.flagged} · Duplicates skipped:{' '}
                    {summary.duplicatesSkipped}
                  </Text>
                  <Text style={[styles.body, { color: colors.onAccent, fontFamily: fonts.medium }]}>
                    OTPs &amp; promos ignored: {summary.ignoredOtpOrPromo} · Other ignored:{' '}
                    {summary.ignoredOther}
                  </Text>
                  {summary.skippedDetails.length > 0 ? (
                    <Button
                      label={
                        showSkipped
                          ? 'Hide skip reasons'
                          : `Show why ${summary.skippedDetails.length} were skipped`
                      }
                      variant="surface"
                      onPress={() => setShowSkipped((v) => !v)}
                    />
                  ) : null}
                </View>
              </Card>
            ) : null}

            {summary && summary.pendingRetry > 0 ? (
              <Card tone="yellow">
                <View style={{ gap: spacing.sm }}>
                  <View style={styles.rowIcon}>
                    <AlertTriangle size={20} color={colors.onAccent} strokeWidth={2.5} />
                    <Text
                      style={[styles.cardTitle, { color: colors.onAccent, fontFamily: fonts.bold }]}
                    >
                      {summary.pendingRetry} SMS pending AI retry
                    </Text>
                  </View>
                  <Text style={[styles.body, { color: colors.onAccent, fontFamily: fonts.medium }]}>
                    AI was unavailable or rate-limited. These messages are kept pending (never
                    marked ignored).
                  </Text>
                  <Button
                    label={syncing ? 'Retrying...' : 'Retry pending AI'}
                    variant="primary"
                    disabled={syncing}
                    onPress={() => void handleRetryPending()}
                  />
                </View>
              </Card>
            ) : null}

            {summary && showSkipped && summary.skippedDetails.length > 0 ? (
              <Card tone="surface">
                <View style={{ gap: spacing.sm }}>
                  <Text style={[styles.cardTitle, { color: colors.text, fontFamily: fonts.bold }]}>
                    Skipped SMS reasons ({summary.skippedDetails.length})
                  </Text>
                  {summary.skippedDetails.slice(0, 25).map((d) => (
                    <View key={d.id} style={{ gap: 4 }}>
                      <Text
                        style={[
                          styles.metaNote,
                          { color: colors.textMuted, fontFamily: fonts.medium },
                        ]}
                      >
                        • {d.sender} · {d.reason} — {d.preview}
                      </Text>
                      {d.canPromoteToPayment ? (
                        <Button
                          label="This was a payment"
                          variant="surface"
                          onPress={() => void handlePromoteIgnored(d)}
                        />
                      ) : null}
                    </View>
                  ))}
                </View>
              </Card>
            ) : null}

            {reviewItems.length > 0 ? (
              <View style={{ gap: spacing.md }}>
                <Text style={[styles.sectionTitle, { color: colors.text, fontFamily: fonts.bold }]}>
                  Needs your review ({reviewItems.length})
                </Text>
                {reviewItems.map((item) => {
                  const edit = edits[item.id] ?? {
                    vendor: item.parsed.payee || '',
                    categoryId: item.categoryId,
                    rememberRule: false,
                  };
                  return (
                    <Card key={item.id} tone="yellow">
                      <View style={{ gap: spacing.sm }}>
                        <View style={styles.rowIcon}>
                          <AlertTriangle size={18} color={colors.onAccent} strokeWidth={2.5} />
                          <Text
                            style={[
                              styles.cardTitle,
                              { color: colors.onAccent, fontFamily: fonts.bold },
                            ]}
                          >
                            {item.kind === 'reversal_flagged'
                              ? `Reversal detected: ₹${item.parsed.amount}`
                              : item.kind === 'needs_choice'
                                ? `Possible duplicate: ₹${item.parsed.amount}`
                                : `Unknown vendor / category: ₹${item.parsed.amount}`}
                          </Text>
                        </View>
                        <Text
                          style={[styles.body, { color: colors.onAccent, fontFamily: fonts.medium }]}
                        >
                          {item.rawPayee || item.parsed.payee || 'Unknown merchant'} ·{' '}
                          {item.parsed.sender}
                        </Text>
                        {item.candidateNote ? (
                          <Text
                            style={[
                              styles.body,
                              { color: colors.onAccent, fontFamily: fonts.regular },
                            ]}
                          >
                            Matches: {item.candidateNote}
                          </Text>
                        ) : null}

                        {item.kind === 'needs_choice' ? (
                          <View style={styles.actionRow}>
                            <Button
                              label="Merge"
                              variant="primary"
                              onPress={() => void handleResolve(item, 'merge')}
                            />
                            <Button
                              label="Keep both"
                              variant="surface"
                              onPress={() => void handleResolve(item, 'keep_both')}
                            />
                          </View>
                        ) : item.kind === 'reversal_flagged' ? (
                          <View style={styles.actionRow}>
                            {item.candidateId ? (
                              <Button
                                label="View original"
                                variant="primary"
                                onPress={() =>
                                  router.push({
                                    pathname: '/expense/[id]',
                                    params: { id: item.candidateId! },
                                  })
                                }
                              />
                            ) : null}
                            <Button
                              label="Acknowledge"
                              variant="surface"
                              onPress={() => void handleResolve(item, 'ack_reversal')}
                            />
                          </View>
                        ) : item.transactionId ? (
                          <View style={{ gap: spacing.sm, marginTop: 4 }}>
                            <TextInput
                              value={edit.vendor}
                              onChangeText={(text) =>
                                setEdits((prev) => ({
                                  ...prev,
                                  [item.id]: { ...edit, vendor: text },
                                }))
                              }
                              placeholder="Vendor name (e.g. Zomato, Kirana)"
                              placeholderTextColor={colors.textMuted}
                              style={[
                                styles.input,
                                {
                                  backgroundColor: colors.surface,
                                  borderColor: colors.border,
                                  color: colors.text,
                                  fontFamily: fonts.medium,
                                },
                              ]}
                            />

                            <View style={styles.chipRow}>
                              {categories.map((cat) => {
                                const selected = edit.categoryId === cat.id;
                                return (
                                  <TouchableOpacity
                                    key={cat.id}
                                    onPress={() =>
                                      setEdits((prev) => ({
                                        ...prev,
                                        [item.id]: { ...edit, categoryId: cat.id },
                                      }))
                                    }
                                    style={[
                                      styles.catChip,
                                      {
                                        backgroundColor: selected ? colors.green : colors.surface,
                                        borderColor: colors.border,
                                      },
                                    ]}
                                  >
                                    <Text
                                      style={{
                                        color: selected ? colors.onAccent : colors.text,
                                        fontFamily: fonts.bold,
                                        fontSize: 12,
                                      }}
                                    >
                                      {cat.name}
                                    </Text>
                                  </TouchableOpacity>
                                );
                              })}
                            </View>

                            <TouchableOpacity
                              onPress={() =>
                                setEdits((prev) => ({
                                  ...prev,
                                  [item.id]: { ...edit, rememberRule: !edit.rememberRule },
                                }))
                              }
                              style={[
                                styles.rememberRow,
                                {
                                  backgroundColor: colors.surface,
                                  borderColor: colors.border,
                                },
                              ]}
                            >
                              <Text
                                style={{
                                  color: colors.text,
                                  fontFamily: fonts.bold,
                                  fontSize: 13,
                                }}
                              >
                                {edit.rememberRule ? '☑' : '☐'} Always use this for &quot;
                                {(item.rawPayee || edit.vendor || 'this vendor').trim()}&quot;
                              </Text>
                            </TouchableOpacity>

                            <View style={styles.actionRow}>
                              <Button
                                label={savingId === item.id ? 'Saving...' : 'Save & Approve'}
                                variant="primary"
                                disabled={savingId === item.id}
                                onPress={() => void handleSaveUnknownVendor(item)}
                              />
                              <Button
                                label="Full details"
                                variant="surface"
                                onPress={() =>
                                  router.push({
                                    pathname: '/expense/[id]',
                                    params: { id: item.transactionId! },
                                  })
                                }
                              />
                            </View>
                          </View>
                        ) : null}
                      </View>
                    </Card>
                  );
                })}
              </View>
            ) : null}
          </>
        )}
      </ScrollView>

      {toastMsg ? (
        <View style={styles.toastBox}>
          <Toast visible tone="green" message={toastMsg} onDismiss={() => setToastMsg(null)} />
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
  sectionTitle: { fontSize: 18 },
  rowIcon: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  cardTitle: { fontSize: 16, flex: 1 },
  body: { fontSize: 14, lineHeight: 20 },
  metaNote: { fontSize: 12, lineHeight: 18 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    minHeight: 56,
    paddingHorizontal: 14,
    justifyContent: 'center',
    borderWidth: 2,
    borderRadius: 10,
  },
  catChip: {
    minHeight: 44,
    paddingHorizontal: 12,
    justifyContent: 'center',
    borderWidth: 2,
    borderRadius: 8,
  },
  input: {
    minHeight: 56,
    borderWidth: 2,
    borderRadius: 10,
    paddingHorizontal: 12,
    fontSize: 15,
  },
  rememberRow: {
    minHeight: 56,
    borderWidth: 2,
    borderRadius: 10,
    paddingHorizontal: 12,
    justifyContent: 'center',
  },
  actionRow: { flexDirection: 'row', gap: 10, flexWrap: 'wrap', marginTop: 4 },
  toastBox: { position: 'absolute', left: 16, right: 16, bottom: 24 },
});
