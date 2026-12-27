import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { TreemapBlock } from '../budgets/calculations';
import { useTheme } from '../theme/ThemeProvider';
import { Amount } from './Amount';

export interface TreemapProps {
  blocks: TreemapBlock[];
  onSelectBlock: (block: TreemapBlock) => void;
  testID?: string;
}

const TONE_ORDER = ['yellow', 'blue', 'green', 'pink', 'red'] as const;

export function Treemap({ blocks, onSelectBlock, testID }: TreemapProps) {
  const { theme } = useTheme();
  const { colors, borders, radii, fonts } = theme;

  if (blocks.length === 0) return null;

  // Group blocks into proportional 2-item rows (with top item full-width if >= 45%)
  const rows: TreemapBlock[][] = [];
  let idx = 0;
  if (blocks[0].sharePercent >= 45 || blocks.length === 1) {
    rows.push([blocks[0]]);
    idx = 1;
  }
  while (idx < blocks.length) {
    if (idx + 1 < blocks.length) {
      rows.push([blocks[idx], blocks[idx + 1]]);
      idx += 2;
    } else {
      rows.push([blocks[idx]]);
      idx += 1;
    }
  }

  let colorCounter = 0;

  return (
    <View
      testID={testID}
      style={[
        styles.container,
        {
          borderColor: colors.border,
          borderWidth: borders.thick,
          borderRadius: radii.lg,
          backgroundColor: colors.border,
        },
      ]}
    >
      {rows.map((row, rowIndex) => {
        const rowSum = row.reduce((acc, b) => acc + b.spentPaise, 0);
        const rowHeight = Math.max(76, Math.min(148, 68 + Math.round((row[0].sharePercent / 100) * 90)));

        return (
          <View key={`row-${rowIndex}`} style={[styles.row, { height: rowHeight }]}>
            {row.map((block) => {
              const bg = block.isPrivateGroup
                ? colors.surfaceAlt
                : colors[TONE_ORDER[colorCounter++ % TONE_ORDER.length]];
              const textColor = block.isPrivateGroup ? colors.text : colors.onAccent;
              const flexWeight = Math.max(1, Math.round((block.spentPaise * 100) / Math.max(1, rowSum)));

              return (
                <Pressable
                  key={block.key}
                  testID={`treemap-block-${block.key}`}
                  accessibilityRole="button"
                  accessibilityLabel={`${block.label}, ${block.sharePercent} percent`}
                  onPress={() => onSelectBlock(block)}
                  style={({ pressed }) => [
                    styles.block,
                    {
                      flex: flexWeight,
                      backgroundColor: bg,
                      borderColor: colors.border,
                      borderWidth: 1.5,
                      opacity: pressed ? 0.85 : 1,
                    },
                  ]}
                >
                  <Text
                    numberOfLines={1}
                    style={[styles.blockLabel, { color: textColor, fontFamily: fonts.bold }]}
                  >
                    {block.label}
                  </Text>
                  <Amount
                    value={block.spentPaise / 100}
                    size="sm"
                    onAccentBackground={!block.isPrivateGroup}
                  />
                  <Text style={[styles.blockPct, { color: textColor, fontFamily: fonts.medium }]}>
                    {block.sharePercent}%
                  </Text>
                </Pressable>
              );
            })}
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
    width: '100%',
  },
  block: {
    padding: 10,
    justifyContent: 'space-between',
    minHeight: 56,
  },
  blockLabel: {
    fontSize: 14,
  },
  blockPct: {
    fontSize: 12,
  },
});
