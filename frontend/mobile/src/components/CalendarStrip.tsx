import React, { useMemo, useRef, useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Calendar, ChevronLeft, ChevronRight, X } from 'lucide-react-native';
import { useTheme } from '../theme/ThemeProvider';
import { getIstDateKey } from '../utils/istDate';

export interface CalendarStripProps {
  selectedDateKey: string;
  onSelectDate: (dateKey: string) => void;
  activeDates?: Set<string>;
}

function addDaysToKey(dateKey: string, delta: number): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + delta));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
}

function formatMonthYear(monthKey: string): string {
  const [y, m] = monthKey.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, 15));
  return new Intl.DateTimeFormat('en-IN', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(dt);
}

function shiftMonthKey(monthKey: string, delta: number): string {
  const [y, m] = monthKey.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1 + delta, 15));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}`;
}

export function CalendarStrip({
  selectedDateKey,
  onSelectDate,
  activeDates,
}: CalendarStripProps) {
  const { theme } = useTheme();
  const { colors, fonts, radii, spacing } = theme;
  const todayKey = getIstDateKey(new Date());
  const [calendarModalOpen, setCalendarModalOpen] = useState(false);
  const [modalMonthKey, setModalMonthKey] = useState(() => selectedDateKey.slice(0, 7));
  const stripScrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);

  // 21-day window centered around selectedDateKey (or up to today)
  const visibleDays = useMemo(() => {
    const days: { key: string; weekday: string; dayNum: string }[] = [];
    for (let offset = -10; offset <= 3; offset++) {
      const key = addDaysToKey(selectedDateKey, offset);
      if (key > todayKey) continue;
      const [y, m, d] = key.split('-').map(Number);
      const dt = new Date(Date.UTC(y, m - 1, d));
      const weekday = new Intl.DateTimeFormat('en-IN', {
        weekday: 'short',
        timeZone: 'UTC',
      })
        .format(dt)
        .toUpperCase()
        .slice(0, 3);
      days.push({ key, weekday, dayNum: String(d) });
    }
    return days;
  }, [selectedDateKey, todayKey]);

  const modalGrid = useMemo(() => {
    const [y, m] = modalMonthKey.split('-').map(Number);
    const firstWeekday = new Date(Date.UTC(y, m - 1, 1)).getUTCDay(); // 0=Sun
    const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const cells: (string | null)[] = [];
    for (let i = 0; i < firstWeekday; i++) cells.push(null);
    for (let d = 1; d <= daysInMonth; d++) {
      cells.push(`${modalMonthKey}-${String(d).padStart(2, '0')}`);
    }
    return cells;
  }, [modalMonthKey]);

  const selectedMonthLabel = formatMonthYear(selectedDateKey.slice(0, 7));

  return (
    <View style={{ gap: 10 }}>
      <View style={styles.headerRow}>
        <Pressable
          onPress={() => {
            setModalMonthKey(selectedDateKey.slice(0, 7));
            setCalendarModalOpen(true);
          }}
          style={styles.monthTap}
        >
          <Text style={[styles.monthTitle, { color: colors.text, fontFamily: fonts.bold }]}>
            {selectedMonthLabel}
          </Text>
        </Pressable>

        <View style={styles.headerActions}>
          {selectedDateKey !== todayKey ? (
            <Pressable
              onPress={() => onSelectDate(todayKey)}
              style={[
                styles.todayPill,
                { backgroundColor: colors.softPrimary, borderRadius: 999 },
              ]}
            >
              <Text style={[styles.todayPillText, { color: colors.primary, fontFamily: fonts.bold }]}>
                Today
              </Text>
            </Pressable>
          ) : null}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Open full calendar"
            onPress={() => {
              setModalMonthKey(selectedDateKey.slice(0, 7));
              setCalendarModalOpen(true);
            }}
            style={[
              styles.calIconBtn,
              { backgroundColor: colors.surfaceAlt, borderRadius: radii.md },
            ]}
          >
            <Calendar size={16} color={colors.primary} />
          </Pressable>
        </View>
      </View>

      <ScrollView
        ref={stripScrollRef}
        onContentSizeChange={() => stripScrollRef.current?.scrollToEnd({ animated: false })}
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.stripContent}
      >
        {visibleDays.map((d) => {
          const isSelected = d.key === selectedDateKey;
          const isToday = d.key === todayKey;
          const hasSpend = activeDates?.has(d.key) ?? false;
          return (
            <Pressable
              key={d.key}
              onPress={() => onSelectDate(d.key)}
              style={[
                styles.dayCell,
                {
                  backgroundColor: isSelected
                    ? colors.primary
                    : isToday
                      ? colors.softPrimary
                      : colors.surfaceAlt,
                  borderRadius: radii.lg,
                },
              ]}
            >
              <Text
                style={[
                  styles.weekdayText,
                  {
                    color: isSelected ? 'rgba(255,255,255,0.85)' : colors.textMuted,
                    fontFamily: fonts.semibold,
                  },
                ]}
              >
                {d.weekday}
              </Text>
              <Text
                style={[
                  styles.dayNumText,
                  {
                    color: isSelected ? '#FFFFFF' : isToday ? colors.primary : colors.text,
                    fontFamily: fonts.bold,
                  },
                ]}
              >
                {d.dayNum}
              </Text>
              <View
                style={[
                  styles.dot,
                  {
                    backgroundColor: hasSpend
                      ? isSelected
                        ? '#FFFFFF'
                        : colors.walletCard
                      : 'transparent',
                  },
                ]}
              />
            </Pressable>
          );
        })}
      </ScrollView>

      <Modal
        visible={calendarModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setCalendarModalOpen(false)}
      >
        <View style={styles.modalBackdrop}>
          <View
            style={[
              styles.modalCard,
              {
                backgroundColor: colors.surface,
                borderRadius: radii.xl,
                padding: spacing.lg,
              },
            ]}
          >
            <View style={styles.headerRow}>
              <Pressable onPress={() => setModalMonthKey((m) => shiftMonthKey(m, -1))} style={styles.navIcon}>
                <ChevronLeft size={20} color={colors.text} />
              </Pressable>
              <Text style={[styles.monthTitle, { color: colors.text, fontFamily: fonts.bold }]}>
                {formatMonthYear(modalMonthKey)}
              </Text>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <Pressable onPress={() => setModalMonthKey((m) => shiftMonthKey(m, 1))} style={styles.navIcon}>
                  <ChevronRight size={20} color={colors.text} />
                </Pressable>
                <Pressable onPress={() => setCalendarModalOpen(false)} style={styles.navIcon}>
                  <X size={20} color={colors.textMuted} />
                </Pressable>
              </View>
            </View>

            <View style={styles.weekHeader}>
              {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((w, i) => (
                <Text key={i} style={[styles.weekCellText, { color: colors.textMuted, fontFamily: fonts.bold }]}>
                  {w}
                </Text>
              ))}
            </View>

            <View style={styles.gridWrap}>
              {modalGrid.map((dk, idx) => {
                if (!dk) return <View key={`e-${idx}`} style={styles.gridCell} />;
                const isSelected = dk === selectedDateKey;
                const isToday = dk === todayKey;
                const isFuture = dk > todayKey;
                const hasSpend = activeDates?.has(dk) ?? false;
                return (
                  <Pressable
                    key={dk}
                    disabled={isFuture}
                    onPress={() => {
                      onSelectDate(dk);
                      setCalendarModalOpen(false);
                    }}
                    style={[
                      styles.gridCell,
                      {
                        backgroundColor: isSelected
                          ? colors.primary
                          : isToday
                            ? colors.softPrimary
                            : 'transparent',
                        borderRadius: 12,
                        opacity: isFuture ? 0.35 : 1,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.gridDayText,
                        {
                          color: isSelected ? '#FFFFFF' : isToday ? colors.primary : colors.text,
                          fontFamily: isSelected || isToday ? fonts.bold : fonts.medium,
                        },
                      ]}
                    >
                      {Number(dk.slice(8, 10))}
                    </Text>
                    {hasSpend ? (
                      <View
                        style={[
                          styles.dot,
                          { backgroundColor: isSelected ? '#FFFFFF' : colors.walletCard },
                        ]}
                      />
                    ) : null}
                  </Pressable>
                );
              })}
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  monthTap: { paddingVertical: 4 },
  monthTitle: { fontSize: 16 },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  todayPill: { paddingHorizontal: 10, paddingVertical: 5 },
  todayPillText: { fontSize: 12 },
  calIconBtn: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  stripContent: { gap: 8, paddingVertical: 2 },
  dayCell: {
    width: 48,
    paddingVertical: 8,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
  },
  weekdayText: { fontSize: 10 },
  dayNumText: { fontSize: 16 },
  dot: { width: 5, height: 5, borderRadius: 2.5 },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: { gap: 12 },
  navIcon: { padding: 4 },
  weekHeader: { flexDirection: 'row' },
  weekCellText: { width: '14.28%', textAlign: 'center', fontSize: 12 },
  gridWrap: { flexDirection: 'row', flexWrap: 'wrap' },
  gridCell: {
    width: '14.28%',
    height: 42,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  gridDayText: { fontSize: 14 },
});
