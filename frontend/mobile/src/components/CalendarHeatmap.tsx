import React, { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { ChevronLeft, ChevronRight } from 'lucide-react-native';
import { formatIndianCurrency } from '../expenses/financialEngine';
import { useTheme } from '../theme/ThemeProvider';
import { getIstDateKey } from '../utils/istDate';

export interface CalendarHeatmapProps {
  monthKey: string;
  onChangeMonth: (nextMonthKey: string) => void;
  dailyPaiseMap: Map<string, { paise: number; count: number; topCategory?: string }>;
  selectedDateKey: string | null;
  onSelectDate: (dateKey: string) => void;
}

function formatMonthTitle(monthKey: string): string {
  const [y, m] = monthKey.split('-').map(Number);
  return new Intl.DateTimeFormat('en-IN', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(y, m - 1, 15)));
}

function shiftMonth(monthKey: string, delta: number): string {
  const [y, m] = monthKey.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1 + delta, 15));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}`;
}

export function CalendarHeatmap({
  monthKey,
  onChangeMonth,
  dailyPaiseMap,
  selectedDateKey,
  onSelectDate,
}: CalendarHeatmapProps) {
  const { theme } = useTheme();
  const { colors, fonts, mode } = theme;
  const isDark = mode === 'dark';
  const todayKey = getIstDateKey(new Date());

  const { cells, p75, maxPaise } = useMemo(() => {
    const [y, m] = monthKey.split('-').map(Number);
    const firstWeekday = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
    const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const list: (string | null)[] = [];
    for (let i = 0; i < firstWeekday; i++) list.push(null);
    const amounts: number[] = [];
    for (let d = 1; d <= daysInMonth; d++) {
      const dk = `${monthKey}-${String(d).padStart(2, '0')}`;
      list.push(dk);
      const v = dailyPaiseMap.get(dk)?.paise ?? 0;
      if (v > 0) amounts.push(v);
    }
    amounts.sort((a, b) => a - b);
    const q75 = amounts.length > 0 ? amounts[Math.floor(amounts.length * 0.75)] : 0;
    const maxV = amounts.length > 0 ? amounts[amounts.length - 1] : 0;
    return { cells: list, p75: Math.max(1, q75), maxPaise: Math.max(1, maxV) };
  }, [monthKey, dailyPaiseMap]);

  const intensityBg = (paise: number): string => {
    if (paise <= 0) return colors.surfaceAlt;
    // Cap outlier scaling at p75*1.4 so one huge bill doesn't flatten every other day
    const norm = Math.min(1, paise / Math.max(p75 * 1.4, maxPaise * 0.5));
    if (isDark) {
      if (norm < 0.25) return '#113A38';
      if (norm < 0.5) return '#0E5552';
      if (norm < 0.75) return '#0A7570';
      return '#00968F';
    }
    if (norm < 0.25) return '#D4ECE9';
    if (norm < 0.5) return '#9CD4CE';
    if (norm < 0.75) return '#4CAEA5';
    return '#006B67';
  };

  const selectedInfo = selectedDateKey ? dailyPaiseMap.get(selectedDateKey) : undefined;

  return (
    <View style={{ gap: 12 }}>
      <View style={styles.headerRow}>
        <Pressable onPress={() => onChangeMonth(shiftMonth(monthKey, -1))} style={styles.navBtn}>
          <ChevronLeft size={18} color={colors.text} />
        </Pressable>
        <Text style={[styles.monthTitle, { color: colors.text, fontFamily: fonts.bold }]}>
          {formatMonthTitle(monthKey)}
        </Text>
        <Pressable onPress={() => onChangeMonth(shiftMonth(monthKey, 1))} style={styles.navBtn}>
          <ChevronRight size={18} color={colors.text} />
        </Pressable>
      </View>

      <View style={styles.weekRow}>
        {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((w, i) => (
          <Text key={i} style={[styles.weekText, { color: colors.textMuted, fontFamily: fonts.bold }]}>
            {w}
          </Text>
        ))}
      </View>

      <View style={styles.grid}>
        {cells.map((dk, idx) => {
          if (!dk) return <View key={`e-${idx}`} style={styles.cell} />;
          const info = dailyPaiseMap.get(dk);
          const paise = info?.paise ?? 0;
          const isSelected = dk === selectedDateKey;
          const isFuture = dk > todayKey;
          const bg = intensityBg(paise);
          const darkFill = paise > 0 && (!isDark ? paise / Math.max(p75 * 1.4, maxPaise * 0.5) >= 0.5 : true);

          return (
            <Pressable
              key={dk}
              disabled={isFuture}
              onPress={() => onSelectDate(dk)}
              accessibilityLabel={`${dk}: ${formatIndianCurrency(paise)}`}
              style={[
                styles.cell,
                {
                  backgroundColor: bg,
                  borderRadius: 10,
                  borderWidth: isSelected ? 2 : 0,
                  borderColor: isSelected ? colors.primary : 'transparent',
                  opacity: isFuture ? 0.35 : 1,
                },
              ]}
            >
              <Text
                style={[
                  styles.cellText,
                  {
                    color: darkFill ? '#FFFFFF' : colors.text,
                    fontFamily: isSelected || paise > 0 ? fonts.bold : fonts.medium,
                  },
                ]}
              >
                {Number(dk.slice(8, 10))}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <View style={styles.legendRow}>
        <Text style={[styles.legendText, { color: colors.textMuted, fontFamily: fonts.medium }]}>
          Less
        </Text>
        {[0, 0.2, 0.45, 0.7, 1].map((step, i) => (
          <View
            key={i}
            style={[
              styles.legendSwatch,
              {
                backgroundColor:
                  step === 0
                    ? colors.surfaceAlt
                    : intensityBg(Math.round(step * Math.max(p75 * 1.4, maxPaise * 0.5))),
              },
            ]}
          />
        ))}
        <Text style={[styles.legendText, { color: colors.textMuted, fontFamily: fonts.medium }]}>
          More
        </Text>
      </View>

      {selectedDateKey ? (
        <View style={[styles.selectedInfoBox, { backgroundColor: colors.surfaceAlt }]}>
          <Text style={[styles.selectedTitle, { color: colors.text, fontFamily: fonts.bold }]}>
            {selectedDateKey} · {formatIndianCurrency(selectedInfo?.paise ?? 0)}
          </Text>
          <Text style={[styles.selectedSub, { color: colors.textMuted, fontFamily: fonts.medium }]}>
            {selectedInfo?.count ?? 0} expense{selectedInfo?.count === 1 ? '' : 's'}
            {selectedInfo?.topCategory ? ` · Top: ${selectedInfo.topCategory}` : ''}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  navBtn: { padding: 6 },
  monthTitle: { fontSize: 15 },
  weekRow: { flexDirection: 'row' },
  weekText: { width: '14.28%', textAlign: 'center', fontSize: 11 },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  cell: {
    width: '13.4%',
    margin: '0.4%',
    height: 38,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cellText: { fontSize: 13 },
  legendRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 5 },
  legendSwatch: { width: 14, height: 14, borderRadius: 4 },
  legendText: { fontSize: 11 },
  selectedInfoBox: { padding: 10, borderRadius: 10, gap: 2 },
  selectedTitle: { fontSize: 14 },
  selectedSub: { fontSize: 12 },
});
