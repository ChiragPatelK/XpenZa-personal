import React from 'react';
import { StyleSheet, View } from 'react-native';
import {
  BookOpen,
  Car,
  Fuel,
  HeartPulse,
  Home,
  Receipt,
  Shirt,
  ShoppingBag,
  ShoppingCart,
  Tag,
  Tv,
  Utensils,
} from 'lucide-react-native';
import { useTheme } from '../theme/ThemeProvider';

export interface CategoryIconBadgeProps {
  categoryName?: string | null;
  size?: number;
}

const STYLE_MAP: Record<string, { bgLight: string; bgDark: string; color: string }> = {
  fuel: { bgLight: '#FCE8E6', bgDark: '#3B1E1C', color: '#D93025' },
  food: { bgLight: '#E6F4EA', bgDark: '#1C3524', color: '#1E8E3E' },
  groceries: { bgLight: '#E6F4EA', bgDark: '#1C3524', color: '#1E8E3E' },
  shopping: { bgLight: '#F3E8FD', bgDark: '#2E1E3E', color: '#8430CE' },
  travel: { bgLight: '#E8F0FE', bgDark: '#1A2B45', color: '#1967D2' },
  bills: { bgLight: '#FEF3E2', bgDark: '#3B2C16', color: '#E37400' },
  health: { bgLight: '#FCE8E6', bgDark: '#3B1E1C', color: '#D93025' },
  education: { bgLight: '#E8F0FE', bgDark: '#1A2B45', color: '#1967D2' },
  entertainment: { bgLight: '#F3E8FD', bgDark: '#2E1E3E', color: '#8430CE' },
  clothing: { bgLight: '#FCE8F4', bgDark: '#3A1E30', color: '#C2185B' },
  household: { bgLight: '#FEF3E2', bgDark: '#3B2C16', color: '#E37400' },
};

export function CategoryIconBadge({ categoryName, size = 34 }: CategoryIconBadgeProps) {
  const { theme } = useTheme();
  const key = (categoryName ?? 'other').trim().toLowerCase();
  const styleCfg = STYLE_MAP[key] ?? {
    bgLight: '#E8F0FE',
    bgDark: '#1A2B45',
    color: theme.colors.primary,
  };
  const bg = theme.mode === 'dark' ? styleCfg.bgDark : styleCfg.bgLight;
  const iconSize = Math.round(size * 0.52);

  const renderIcon = () => {
    if (key.includes('fuel')) return <Fuel size={iconSize} color={styleCfg.color} strokeWidth={2} />;
    if (key.includes('food')) return <Utensils size={iconSize} color={styleCfg.color} strokeWidth={2} />;
    if (key.includes('grocer')) return <ShoppingCart size={iconSize} color={styleCfg.color} strokeWidth={2} />;
    if (key.includes('shop')) return <ShoppingBag size={iconSize} color={styleCfg.color} strokeWidth={2} />;
    if (key.includes('travel')) return <Car size={iconSize} color={styleCfg.color} strokeWidth={2} />;
    if (key.includes('bill')) return <Receipt size={iconSize} color={styleCfg.color} strokeWidth={2} />;
    if (key.includes('health')) return <HeartPulse size={iconSize} color={styleCfg.color} strokeWidth={2} />;
    if (key.includes('educat')) return <BookOpen size={iconSize} color={styleCfg.color} strokeWidth={2} />;
    if (key.includes('entertain')) return <Tv size={iconSize} color={styleCfg.color} strokeWidth={2} />;
    if (key.includes('cloth')) return <Shirt size={iconSize} color={styleCfg.color} strokeWidth={2} />;
    if (key.includes('house')) return <Home size={iconSize} color={styleCfg.color} strokeWidth={2} />;
    return <Tag size={iconSize} color={styleCfg.color} strokeWidth={2} />;
  };

  return (
    <View
      style={[
        styles.badge,
        {
          width: size,
          height: size,
          borderRadius: Math.round(size * 0.28),
          backgroundColor: bg,
        },
      ]}
    >
      {renderIcon()}
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    alignItems: 'center',
    justifyContent: 'center',
  },
});
