import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { TreemapBlock } from '../budgets/calculations';
import { formatIndianCurrency } from '../expenses/financialEngine';
import { useTheme } from '../theme/ThemeProvider';

export interface TreemapProps {
  blocks: TreemapBlock[];
  onSelectBlock: (block: TreemapBlock) => void;
  testID?: string;
}

const STABLE_PALETTE = [
  '#006B67',
  '#066AFA',
  '#5A4E97',
  '#058065',
  '#C2410C',
  '#0284C7',
  '#7C3AED',
  '#B45309',
];

function stableColorForLabel(label: string): string {
  let hash = 0;
  for (let i = 0; i < label.length; i++) {
    hash = (hash * 31 + label.charCodeAt(i)) >>> 0;
  }
  return STABLE_PALETTE[hash % STABLE_PALETTE.length];
}

export function Treemap({ blocks, onSelectBlock, testID }: TreemapProps) {
  const { theme } = useTheme();
  const { colors, radii, fonts } = theme;
  const [expandedMore, setExpandedMore] = useState(false);

  const positiveBlocks = blocks
    .filter((b) => b.spentPaise > 0)
    .sort((a, b) => b.spentPaise - a.spentPaise);

  if (positiveBlocks.length === 0) return null;

  const totalPaise = positiveBlocks.reduce((s, b) => s + b.spentPaise, 0);
  const majorBlocks = positiveBlocks.filter((b) => {
    const rawPct = totalPaise > 0 ? (b.spentPaise * 100) / totalPaise : 0;
    return rawPct >= 2 || positiveBlocks.length <= 6;
  });
  const minorBlocks = positiveBlocks.filter((b) => !majorBlocks.includes(b));

  const displayBlocks = expandedMore ? positiveBlocks : majorBlocks;
  const rows: TreemapBlock[][] = [];
  let idx = 0;
  if (displayBlocks.length > 0 && (displayBlocks[0].sharePercent >= 40 || displayBlocks.length === 1)) {
    rows.push([displayBlocks[0]]);
    idx = 1;
  }
  while (idx < displayBlocks.length) {
    if (idx + 1 < displayBlocks.length) {
      rows.push([displayBlocks[idx], displayBlocks[idx + 1]]);
      idx += 2;
    } else {
      rows.push([displayBlocks[idx]]);
      idx += 1;
    }
  }

  return (
    <View testID={testID} style={{ gap: 8 }}>
      <View style={[styles.container, { gap: 6 }]}>
        {rows.map((row, rowIndex) => {
          const rowSum = row.reduce((acc, b) => acc + b.spentPaise, 0);
          const rowHeight = Math.max(72, Math.min(132, 66 + Math.round((row[0].sharePercent / 100) * 75)));

          return (
            <View key={`row-${rowIndex}`} style={[styles.row, { height: rowHeight, gap: 6 }]}>
              {row.map((block) => {
                const rawPct = totalPaise > 0 ? (block.spentPaise * 100) / totalPaise : 0;
                const pctLabel = rawPct > 0 && rawPct < 1 ? '<1%' : `${Math.round(rawPct)}%`;
                const bg = block.isPrivateGroup
                  ? colors.surfaceAlt
                  : stableColorForLabel(block.label);
                const textColor = block.isPrivateGroup ? colors.text : '#FFFFFF';
                const flexWeight = Math.max(1, Math.round((block.spentPaise * 100) / Math.max(1, rowSum)));

                return (
                  <Pressable
                    key={block.key}
                    testID={`treemap-block-${block.key}`}
                    accessibilityRole="button"
                    accessibilityLabel={`${block.label}, ${pctLabel}`}
                    onPress={() => onSelectBlock(block)}
                    style={({ pressed }) => [
                      styles.block,
                      {
                        flex: flexWeight,
                        backgroundColor: bg,
                        borderRadius: radii.md,
                        opacity: pressed ? 0.86 : 1,
                      },
                    ]}
                  >
                    <Text
                      numberOfLines={1}
                      style={[styles.blockTitle, { color: textColor, fontFamily: fonts.bold }]}
                    >
                      {block.label}
                    </Text>
                    <Text
                      numberOfLines={1}
                      style={[styles.blockAmt, { color: textColor, fontFamily: fonts.semibold }]}
                    >
                      {formatIndianCurrency(block.spentPaise)}
                    </Text>
                    <Text
                      style={[
                        styles.blockPct,
                        { color: textColor, opacity: 0.85, fontFamily: fonts.medium },
                      ]}
                    >
                      {pctLabel}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          );
        })}
      </View>

      {minorBlocks.length > 0 ? (
        <Pressable
          onPress={() => setExpandedMore((v) => !v)}
          style={[
            styles.moreBtn,
            { backgroundColor: colors.surfaceAlt, borderRadius: radii.md },
          ]}
        >
          <Text style={[styles.moreText, { color: colors.primary, fontFamily: fonts.bold }]}>
            {expandedMore
              ? 'Show fewer categories'
              : `More categories (${minorBlocks.length} small)`}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { width: '100%' },
  row: { flexDirection: 'row', width: '100%' },
  block: { padding: 10, justifyContent: 'space-between' },
  blockTitle: { fontSize: 13 },
  blockAmt: { fontSize: 14 },
  blockPct: { fontSize: 11 },
  moreBtn: { paddingVertical: 8, alignItems: 'center' },
  moreText: { fontSize: 12 },
});
