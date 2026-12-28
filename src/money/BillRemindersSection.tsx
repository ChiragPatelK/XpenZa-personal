import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { CalendarClock, Check, Plus } from 'lucide-react-native';
import { BottomSheet, Button, Card, Chip, Input } from '../components';
import { useTheme } from '../theme/ThemeProvider';
import type { BillReminder } from '../types/database';
import {
  createBillReminder,
  fetchBillReminders,
  markBillReminderPaid,
} from './familyMoney';

interface Props {
  userId: string;
  onToast: (msg: string, tone: 'green' | 'red' | 'yellow') => void;
}

export function BillRemindersSection({ userId, onToast }: Props) {
  const { theme } = useTheme();
  const { colors, fonts, spacing } = theme;

  const [reminders, setReminders] = useState<BillReminder[]>([]);
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  const [frequency, setFrequency] = useState<'weekly' | 'monthly' | 'yearly'>('monthly');
  const [nextDue, setNextDue] = useState(new Date().toISOString().slice(0, 10));
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const res = await fetchBillReminders();
    if (!res.error) setReminders(res.reminders);
  }, []);

  useEffect(() => {
    let active = true;
    void fetchBillReminders().then((res) => {
      if (active && !res.error) setReminders(res.reminders);
    });
    return () => {
      active = false;
    };
  }, []);

  const handleAdd = async () => {
    const amt = Number(amount);
    if (!name.trim() || !Number.isFinite(amt) || amt <= 0 || !/^\d{4}-\d{2}-\d{2}$/.test(nextDue.trim())) {
      onToast('Enter bill name, valid amount, and YYYY-MM-DD due date', 'red');
      return;
    }
    setBusy(true);
    try {
      const res = await createBillReminder({
        userId,
        name: name.trim(),
        amount: amt,
        frequency,
        nextDue: nextDue.trim(),
      });
      if (res.error) onToast(res.error, 'red');
      else {
        setOpen(false);
        setName('');
        setAmount('');
        await load();
        onToast('Bill reminder added', 'green');
      }
    } finally {
      setBusy(false);
    }
  };

  const handlePaid = async (id: string) => {
    setBusy(true);
    try {
      const res = await markBillReminderPaid(id);
      if (res.error) onToast(res.error, 'red');
      else {
        await load();
        onToast('Marked paid & moved to next due date', 'green');
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card tone="surface">
      <View style={{ gap: spacing.md }}>
        <View style={styles.headerRow}>
          <View style={styles.rowIcon}>
            <CalendarClock size={20} color={colors.text} strokeWidth={2.5} />
            <Text style={[styles.sectionTitle, { color: colors.text, fontFamily: fonts.bold }]}>
              Personal Bill Reminders
            </Text>
          </View>
          <Button
            label="Add"
            variant="primary"
            icon={<Plus size={16} color={colors.onAccent} strokeWidth={2.5} />}
            onPress={() => setOpen(true)}
          />
        </View>

        {reminders.length === 0 ? (
          <Text style={[styles.muted, { color: colors.textMuted, fontFamily: fonts.regular }]}>
            No personal bill reminders yet.
          </Text>
        ) : (
          reminders.map((r) => (
            <Card key={r.id} tone="yellow">
              <View style={styles.itemRow}>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.itemTitle, { color: colors.onAccent, fontFamily: fonts.bold }]}>
                    {r.name} · ₹{Number(r.amount).toFixed(2)}
                  </Text>
                  <Text style={[styles.muted, { color: colors.onAccent, fontFamily: fonts.medium }]}>
                    {r.frequency} · Due {r.next_due}
                  </Text>
                </View>
                <Button
                  label="Paid"
                  variant="green"
                  disabled={busy}
                  icon={<Check size={16} color={colors.onAccent} strokeWidth={2.5} />}
                  onPress={() => void handlePaid(r.id)}
                />
              </View>
            </Card>
          ))
        )}
      </View>

      <BottomSheet visible={open} title="New Bill Reminder" onClose={() => setOpen(false)}>
        <View style={{ gap: spacing.md }}>
          <Input label="Bill Name" value={name} onChangeText={setName} placeholder="e.g. Broadband / Rent" />
          <Input label="Amount (₹)" value={amount} onChangeText={setAmount} keyboardType="decimal-pad" placeholder="e.g. 999" />
          <View style={styles.chipRow}>
            {(['weekly', 'monthly', 'yearly'] as const).map((freq) => (
              <Chip key={freq} label={freq} selected={frequency === freq} onPress={() => setFrequency(freq)} />
            ))}
          </View>
          <Input label="Next Due Date (YYYY-MM-DD)" value={nextDue} onChangeText={setNextDue} placeholder="2027-01-05" />
          <Button label="Save Reminder" variant="primary" fullWidth loading={busy} onPress={() => void handleAdd()} />
        </View>
      </BottomSheet>
    </Card>
  );
}

const styles = StyleSheet.create({
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  rowIcon: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  sectionTitle: { fontSize: 18 },
  itemRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  itemTitle: { fontSize: 16 },
  muted: { fontSize: 13, lineHeight: 19 },
  chipRow: { flexDirection: 'row', gap: 8 },
});
