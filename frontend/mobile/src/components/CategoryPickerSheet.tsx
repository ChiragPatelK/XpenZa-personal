import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Check, Plus } from 'lucide-react-native';
import { useTheme } from '../theme/ThemeProvider';
import type { Category } from '../types/database';
import { BottomSheet } from './BottomSheet';
import { Button } from './Button';
import {
  CategoryIconBadge,
  PRESET_CATEGORY_COLORS,
  PRESET_CATEGORY_ICONS,
  renderCategoryIconById,
} from './CategoryIconBadge';
import { Input } from './Input';

export interface CategoryCreatorModalProps {
  visible: boolean;
  onClose: () => void;
  onCreate: (name: string, icon: string, color: string) => Promise<{ error: string | null }>;
}

export function CategoryCreatorSheet({ visible, onClose, onCreate }: CategoryCreatorModalProps) {
  const { theme } = useTheme();
  const { colors, fonts, radii, spacing } = theme;
  const [name, setName] = useState('');
  const [iconSearch, setIconSearch] = useState('');
  const [selectedIcon, setSelectedIcon] = useState<string>('tag');
  const [selectedColor, setSelectedColor] = useState<string>(PRESET_CATEGORY_COLORS[0]);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const filteredIcons = useMemo(() => {
    const q = iconSearch.trim().toLowerCase();
    if (!q) return PRESET_CATEGORY_ICONS;
    return PRESET_CATEGORY_ICONS.filter(
      (i) => i.label.toLowerCase().includes(q) || i.group.toLowerCase().includes(q)
    );
  }, [iconSearch]);

  const handleSave = async () => {
    if (!name.trim()) {
      setErr('Enter a category name');
      return;
    }
    setSaving(true);
    setErr(null);
    try {
      const res = await onCreate(name.trim(), selectedIcon, selectedColor);
      if (res.error) {
        setErr(res.error);
      } else {
        setName('');
        setIconSearch('');
        onClose();
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <BottomSheet visible={visible} title="New category" onClose={onClose}>
      <ScrollView style={{ maxHeight: 460 }} keyboardShouldPersistTaps="handled">
        <View style={{ gap: spacing.md, paddingBottom: spacing.md }}>
          {/* Live Preview */}
          <View
            style={[
              styles.previewBox,
              { backgroundColor: colors.background, borderColor: colors.border, borderRadius: radii.lg },
            ]}
          >
            <CategoryIconBadge
              categoryName={name || 'Category'}
              iconName={selectedIcon}
              customColor={selectedColor}
              size={44}
            />
            <Text style={[styles.previewName, { color: colors.text, fontFamily: fonts.bold }]}>
              {name.trim() || 'Category preview'}
            </Text>
          </View>

          <Input
            label="Category name"
            placeholder="e.g. Tuition, Pet Care, Chai"
            value={name}
            onChangeText={setName}
            error={err ?? undefined}
          />

          <View style={{ gap: 6 }}>
            <Text style={[styles.label, { color: colors.textMuted, fontFamily: fonts.bold }]}>
              COLOUR
            </Text>
            <View style={styles.colorRow}>
              {PRESET_CATEGORY_COLORS.map((hex) => {
                const active = selectedColor === hex;
                return (
                  <Pressable
                    key={hex}
                    onPress={() => setSelectedColor(hex)}
                    style={[
                      styles.colorDot,
                      {
                        backgroundColor: hex,
                        borderColor: active ? colors.text : 'transparent',
                        borderWidth: active ? 2.5 : 0,
                      },
                    ]}
                  >
                    {active ? <Check size={14} color="#FFFFFF" strokeWidth={3} /> : null}
                  </Pressable>
                );
              })}
            </View>
          </View>

          <View style={{ gap: 6 }}>
            <Text style={[styles.label, { color: colors.textMuted, fontFamily: fonts.bold }]}>
              ICON
            </Text>
            <Input
              placeholder="Search icons (food, car, baby, wifi...)"
              value={iconSearch}
              onChangeText={setIconSearch}
            />
            <View style={styles.iconGrid}>
              {filteredIcons.map((ic) => {
                const active = selectedIcon === ic.id;
                return (
                  <Pressable
                    key={ic.id}
                    accessibilityLabel={ic.label}
                    onPress={() => setSelectedIcon(ic.id)}
                    style={[
                      styles.iconCell,
                      {
                        backgroundColor: active ? `${selectedColor}22` : colors.background,
                        borderColor: active ? selectedColor : colors.border,
                        borderRadius: radii.md,
                      },
                    ]}
                  >
                    {renderCategoryIconById(ic.id, 20, active ? selectedColor : colors.text)}
                  </Pressable>
                );
              })}
            </View>
          </View>

          <Button
            label={saving ? 'Saving…' : 'Create category'}
            variant="primary"
            fullWidth
            loading={saving}
            disabled={saving}
            onPress={() => void handleSave()}
          />
        </View>
      </ScrollView>
    </BottomSheet>
  );
}

export interface CategoryPickerRowProps {
  categories: Category[];
  recentCategoryIds?: string[];
  selectedId: string;
  onSelect: (cat: Category) => void;
  onPressCreate?: () => void;
}

export function CategoryPickerGrid({
  categories,
  recentCategoryIds = [],
  selectedId,
  onSelect,
  onPressCreate,
}: CategoryPickerRowProps) {
  const { theme } = useTheme();
  const { colors, fonts, radii } = theme;
  const recentCats = recentCategoryIds
    .map((id) => categories.find((c) => c.id === id))
    .filter((c): c is Category => Boolean(c));

  return (
    <View style={{ gap: 12 }}>
      {recentCats.length > 0 ? (
        <View style={{ gap: 6 }}>
          <Text style={[styles.label, { color: colors.textMuted, fontFamily: fonts.bold }]}>
            RECENTLY USED
          </Text>
          <View style={styles.grid}>
            {recentCats.slice(0, 4).map((cat) => {
              const selected = cat.id === selectedId;
              return (
                <Pressable
                  key={`rec-${cat.id}`}
                  onPress={() => onSelect(cat)}
                  style={[
                    styles.catItem,
                    {
                      backgroundColor: selected ? colors.softPrimary : colors.surfaceAlt,
                      borderColor: selected ? colors.primary : colors.border,
                      borderRadius: radii.md,
                    },
                  ]}
                >
                  <CategoryIconBadge
                    categoryName={cat.name}
                    iconName={cat.icon}
                    customColor={cat.color}
                    size={28}
                  />
                  <Text
                    style={[
                      styles.catLabel,
                      {
                        color: selected ? colors.primary : colors.text,
                        fontFamily: selected ? fonts.bold : fonts.medium,
                      },
                    ]}
                    numberOfLines={1}
                  >
                    {cat.name}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      ) : null}

      <View style={{ gap: 6 }}>
        <View style={styles.rowBetween}>
          <Text style={[styles.label, { color: colors.textMuted, fontFamily: fonts.bold }]}>
            ALL CATEGORIES
          </Text>
          {onPressCreate ? (
            <Pressable onPress={onPressCreate} style={styles.newBtn}>
              <Plus size={14} color={colors.primary} />
              <Text style={[styles.newBtnText, { color: colors.primary, fontFamily: fonts.bold }]}>
                New
              </Text>
            </Pressable>
          ) : null}
        </View>
        <View style={styles.grid}>
          {categories.map((cat) => {
            const selected = cat.id === selectedId;
            return (
              <Pressable
                key={cat.id}
                onPress={() => onSelect(cat)}
                style={[
                  styles.catItem,
                  {
                    backgroundColor: selected ? colors.softPrimary : colors.surfaceAlt,
                    borderColor: selected ? colors.primary : colors.border,
                    borderRadius: radii.md,
                  },
                ]}
              >
                <CategoryIconBadge
                  categoryName={cat.name}
                  iconName={cat.icon}
                  customColor={cat.color}
                  size={28}
                />
                <Text
                  style={[
                    styles.catLabel,
                    {
                      color: selected ? colors.primary : colors.text,
                      fontFamily: selected ? fonts.bold : fonts.medium,
                    },
                  ]}
                  numberOfLines={1}
                >
                  {cat.name}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  previewBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderWidth: 1,
  },
  previewName: { fontSize: 16 },
  label: { fontSize: 11, letterSpacing: 0.6 },
  colorRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  colorDot: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  iconCell: {
    width: 44,
    height: 44,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  catItem: {
    width: '48%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 10,
    borderWidth: 1,
  },
  catLabel: { fontSize: 14, flex: 1 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  newBtn: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  newBtnText: { fontSize: 13 },
});
