import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { CalendarClock, Minus, Plus } from 'lucide-react-native';
import { formatIstDateTime } from '../expenses/money';
import { useTheme } from '../theme/ThemeProvider';
import { BottomSheet } from './BottomSheet';
import { Button } from './Button';
import { Chip } from './Chip';

export interface DateTimePickerFieldProps {
  label?: string;
  valueIso: string;
  onChangeIso: (nextIso: string) => void;
}

const IST_OFFSET_MS = 330 * 60 * 1000;

function toIstParts(iso: string) {
  const ms = Date.parse(iso);
  const d = new Date((Number.isNaN(ms) ? Date.now() : ms) + IST_OFFSET_MS);
  return {
    year: d.getUTCFullYear(),
    month: d.getUTCMonth() + 1,
    day: d.getUTCDate(),
    hour: d.getUTCHours(),
    minute: d.getUTCMinutes(),
  };
}

function fromIstParts(p: {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
}): string {
  const utcMs = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) - IST_OFFSET_MS;
  return new Date(utcMs).toISOString();
}

export function DateTimePickerField({
  label = 'Date & time (IST)',
  valueIso,
  onChangeIso,
}: DateTimePickerFieldProps) {
  const { theme } = useTheme();
  const { colors, borders, radii, fonts, spacing, touchTarget } = theme;
  const [open, setOpen] = useState(false);

  const parts = useMemo(() => toIstParts(valueIso), [valueIso]);

  const adjust = (field: 'day' | 'month' | 'hour' | 'minute', delta: number) => {
    const next = { ...parts };
    if (field === 'day') next.day += delta;
    if (field === 'month') next.month += delta;
    if (field === 'hour') next.hour = (next.hour + delta + 24) % 24;
    if (field === 'minute') next.minute = (next.minute + delta + 60) % 60;
    onChangeIso(fromIstParts(next));
  };

  return (
    <View style={styles.container}>
      {label ? (
        <Text style={[styles.label, { color: colors.text, fontFamily: fonts.bold }]}>
          {label}
        </Text>
      ) : null}

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${formatIstDateTime(valueIso)}`}
        onPress={() => setOpen(true)}
        style={[
          styles.field,
          {
            minHeight: touchTarget.minSize,
            backgroundColor: colors.surface,
            borderColor: colors.border,
            borderWidth: borders.thick,
            borderRadius: radii.md,
          },
        ]}
      >
        <CalendarClock size={18} color={colors.text} strokeWidth={2.5} />
        <Text style={[styles.valueText, { color: colors.text, fontFamily: fonts.medium }]}>
          {formatIstDateTime(valueIso)}
        </Text>
      </Pressable>

      <BottomSheet visible={open} title="Pick date & time (IST)" onClose={() => setOpen(false)}>
        <View style={{ gap: spacing.md }}>
          <View style={styles.presetRow}>
            <Chip
              label="Now"
              tone="yellow"
              selected
              onPress={() => onChangeIso(new Date().toISOString())}
            />
            <Chip
              label="Yesterday"
              tone="blue"
              selected
              onPress={() =>
                onChangeIso(new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString())
              }
            />
            <Chip
              label="2 days ago"
              tone="green"
              selected
              onPress={() =>
                onChangeIso(new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString())
              }
            />
          </View>

          <View style={styles.stepperGrid}>
            {(
              [
                { key: 'day', title: 'Day', val: String(parts.day).padStart(2, '0') },
                { key: 'month', title: 'Month', val: String(parts.month).padStart(2, '0') },
                { key: 'hour', title: 'Hour', val: String(parts.hour).padStart(2, '0') },
                { key: 'minute', title: 'Min', val: String(parts.minute).padStart(2, '0') },
              ] as const
            ).map((item) => (
              <View
                key={item.key}
                style={[
                  styles.stepperBox,
                  {
                    borderColor: colors.border,
                    borderWidth: borders.thin,
                    borderRadius: radii.md,
                    backgroundColor: colors.surface,
                  },
                ]}
              >
                <Text style={[styles.stepTitle, { color: colors.textMuted, fontFamily: fonts.bold }]}>
                  {item.title}
                </Text>
                <View style={styles.stepControls}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Decrease ${item.title}`}
                    onPress={() => adjust(item.key, item.key === 'minute' ? -5 : -1)}
                    style={[styles.stepBtn, { minWidth: 44, minHeight: 44 }]}
                  >
                    <Minus size={18} color={colors.text} strokeWidth={2.5} />
                  </Pressable>
                  <Text style={[styles.stepVal, { color: colors.text, fontFamily: fonts.bold }]}>
                    {item.val}
                  </Text>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Increase ${item.title}`}
                    onPress={() => adjust(item.key, item.key === 'minute' ? 5 : 1)}
                    style={[styles.stepBtn, { minWidth: 44, minHeight: 44 }]}
                  >
                    <Plus size={18} color={colors.text} strokeWidth={2.5} />
                  </Pressable>
                </View>
              </View>
            ))}
          </View>

          <Button label="Done" variant="primary" fullWidth onPress={() => setOpen(false)} />
        </View>
      </BottomSheet>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { width: '100%' },
  label: { fontSize: 14, marginBottom: 6 },
  field: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
  },
  valueText: { fontSize: 15 },
  presetRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  stepperGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  stepperBox: { width: '48%', padding: 10, gap: 6 },
  stepTitle: { fontSize: 12 },
  stepControls: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  stepBtn: { alignItems: 'center', justifyContent: 'center' },
  stepVal: { fontSize: 18 },
});
