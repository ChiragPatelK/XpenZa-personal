import React from 'react';
import { StyleSheet, View } from 'react-native';
import {
  Baby,
  Bike,
  BookOpen,
  Briefcase,
  Bus,
  Camera,
  Car,
  Coffee,
  CreditCard,
  Droplets,
  Dumbbell,
  Film,
  Folder,
  Fuel,
  Gamepad2,
  Gift,
  GraduationCap,
  Heart,
  HeartPulse,
  Home,
  Laptop,
  Lightbulb,
  Milk,
  Music,
  Package,
  PawPrint,
  Phone,
  Pizza,
  Plane,
  Receipt,
  Scissors,
  Shirt,
  ShoppingBag,
  ShoppingCart,
  Sparkles,
  Star,
  Stethoscope,
  Tag,
  Train,
  Tv,
  Utensils,
  Wallet,
  Wifi,
  Wrench,
  Zap,
} from 'lucide-react-native';
import { useTheme } from '../theme/ThemeProvider';

export const PRESET_CATEGORY_ICONS = [
  { id: 'utensils', label: 'Food', group: 'Food & Drink' },
  { id: 'coffee', label: 'Coffee', group: 'Food & Drink' },
  { id: 'pizza', label: 'Pizza', group: 'Food & Drink' },
  { id: 'milk', label: 'Milk', group: 'Food & Drink' },
  { id: 'shopping-cart', label: 'Groceries', group: 'Shopping' },
  { id: 'shopping-bag', label: 'Shopping', group: 'Shopping' },
  { id: 'shirt', label: 'Clothing', group: 'Shopping' },
  { id: 'gift', label: 'Gift', group: 'Shopping' },
  { id: 'package', label: 'Package', group: 'Shopping' },
  { id: 'fuel', label: 'Fuel', group: 'Transport' },
  { id: 'car', label: 'Car', group: 'Transport' },
  { id: 'bike', label: 'Bike', group: 'Transport' },
  { id: 'bus', label: 'Bus', group: 'Transport' },
  { id: 'train', label: 'Train', group: 'Transport' },
  { id: 'plane', label: 'Flight', group: 'Transport' },
  { id: 'home', label: 'Home', group: 'Home' },
  { id: 'zap', label: 'Electricity', group: 'Home' },
  { id: 'droplets', label: 'Water', group: 'Home' },
  { id: 'wifi', label: 'Wi-Fi', group: 'Home' },
  { id: 'wrench', label: 'Maintenance', group: 'Home' },
  { id: 'lightbulb', label: 'Utilities', group: 'Home' },
  { id: 'receipt', label: 'Bills', group: 'Home' },
  { id: 'phone', label: 'Phone', group: 'Home' },
  { id: 'heart-pulse', label: 'Health', group: 'Health' },
  { id: 'stethoscope', label: 'Doctor', group: 'Health' },
  { id: 'dumbbell', label: 'Fitness', group: 'Health' },
  { id: 'heart', label: 'Care', group: 'Health' },
  { id: 'book-open', label: 'Books', group: 'Education' },
  { id: 'graduation-cap', label: 'Education', group: 'Education' },
  { id: 'laptop', label: 'Laptop', group: 'Education' },
  { id: 'briefcase', label: 'Work', group: 'Education' },
  { id: 'tv', label: 'TV', group: 'Entertainment' },
  { id: 'film', label: 'Movies', group: 'Entertainment' },
  { id: 'music', label: 'Music', group: 'Entertainment' },
  { id: 'gamepad', label: 'Gaming', group: 'Entertainment' },
  { id: 'camera', label: 'Camera', group: 'Entertainment' },
  { id: 'baby', label: 'Baby', group: 'Family' },
  { id: 'paw-print', label: 'Pets', group: 'Family' },
  { id: 'scissors', label: 'Grooming', group: 'Family' },
  { id: 'sparkles', label: 'Celebration', group: 'Family' },
  { id: 'wallet', label: 'Wallet', group: 'General' },
  { id: 'credit-card', label: 'Card', group: 'General' },
  { id: 'tag', label: 'Tag', group: 'General' },
  { id: 'star', label: 'Star', group: 'General' },
  { id: 'folder', label: 'Folder', group: 'General' },
] as const;

export const PRESET_CATEGORY_COLORS = [
  '#066AFA',
  '#006B67',
  '#5A4E97',
  '#058065',
  '#D93025',
  '#E37400',
  '#8430CE',
  '#C2185B',
  '#0284C7',
  '#65A30D',
  '#B45309',
  '#4F46E5',
  '#0F766E',
  '#475569',
] as const;

export interface CategoryIconBadgeProps {
  categoryName?: string | null;
  iconName?: string | null;
  customColor?: string | null;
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

export function renderCategoryIconById(id: string, iconSize: number, color: string) {
  switch (id) {
    case 'utensils': return <Utensils size={iconSize} color={color} strokeWidth={2} />;
    case 'coffee': return <Coffee size={iconSize} color={color} strokeWidth={2} />;
    case 'pizza': return <Pizza size={iconSize} color={color} strokeWidth={2} />;
    case 'milk': return <Milk size={iconSize} color={color} strokeWidth={2} />;
    case 'shopping-cart': return <ShoppingCart size={iconSize} color={color} strokeWidth={2} />;
    case 'shopping-bag': return <ShoppingBag size={iconSize} color={color} strokeWidth={2} />;
    case 'shirt': return <Shirt size={iconSize} color={color} strokeWidth={2} />;
    case 'gift': return <Gift size={iconSize} color={color} strokeWidth={2} />;
    case 'package': return <Package size={iconSize} color={color} strokeWidth={2} />;
    case 'fuel': return <Fuel size={iconSize} color={color} strokeWidth={2} />;
    case 'car': return <Car size={iconSize} color={color} strokeWidth={2} />;
    case 'bike': return <Bike size={iconSize} color={color} strokeWidth={2} />;
    case 'bus': return <Bus size={iconSize} color={color} strokeWidth={2} />;
    case 'train': return <Train size={iconSize} color={color} strokeWidth={2} />;
    case 'plane': return <Plane size={iconSize} color={color} strokeWidth={2} />;
    case 'home': return <Home size={iconSize} color={color} strokeWidth={2} />;
    case 'zap': return <Zap size={iconSize} color={color} strokeWidth={2} />;
    case 'droplets': return <Droplets size={iconSize} color={color} strokeWidth={2} />;
    case 'wifi': return <Wifi size={iconSize} color={color} strokeWidth={2} />;
    case 'wrench': return <Wrench size={iconSize} color={color} strokeWidth={2} />;
    case 'lightbulb': return <Lightbulb size={iconSize} color={color} strokeWidth={2} />;
    case 'receipt': return <Receipt size={iconSize} color={color} strokeWidth={2} />;
    case 'phone': return <Phone size={iconSize} color={color} strokeWidth={2} />;
    case 'heart-pulse': return <HeartPulse size={iconSize} color={color} strokeWidth={2} />;
    case 'stethoscope': return <Stethoscope size={iconSize} color={color} strokeWidth={2} />;
    case 'dumbbell': return <Dumbbell size={iconSize} color={color} strokeWidth={2} />;
    case 'heart': return <Heart size={iconSize} color={color} strokeWidth={2} />;
    case 'book-open': return <BookOpen size={iconSize} color={color} strokeWidth={2} />;
    case 'graduation-cap': return <GraduationCap size={iconSize} color={color} strokeWidth={2} />;
    case 'laptop': return <Laptop size={iconSize} color={color} strokeWidth={2} />;
    case 'briefcase': return <Briefcase size={iconSize} color={color} strokeWidth={2} />;
    case 'tv': return <Tv size={iconSize} color={color} strokeWidth={2} />;
    case 'film': return <Film size={iconSize} color={color} strokeWidth={2} />;
    case 'music': return <Music size={iconSize} color={color} strokeWidth={2} />;
    case 'gamepad': return <Gamepad2 size={iconSize} color={color} strokeWidth={2} />;
    case 'camera': return <Camera size={iconSize} color={color} strokeWidth={2} />;
    case 'baby': return <Baby size={iconSize} color={color} strokeWidth={2} />;
    case 'paw-print': return <PawPrint size={iconSize} color={color} strokeWidth={2} />;
    case 'scissors': return <Scissors size={iconSize} color={color} strokeWidth={2} />;
    case 'sparkles': return <Sparkles size={iconSize} color={color} strokeWidth={2} />;
    case 'wallet': return <Wallet size={iconSize} color={color} strokeWidth={2} />;
    case 'credit-card': return <CreditCard size={iconSize} color={color} strokeWidth={2} />;
    case 'star': return <Star size={iconSize} color={color} strokeWidth={2} />;
    case 'folder': return <Folder size={iconSize} color={color} strokeWidth={2} />;
    default: return <Tag size={iconSize} color={color} strokeWidth={2} />;
  }
}

export function CategoryIconBadge({
  categoryName,
  iconName,
  customColor,
  size = 34,
}: CategoryIconBadgeProps) {
  const { theme } = useTheme();
  const key = (categoryName ?? 'other').trim().toLowerCase();
  const styleCfg = STYLE_MAP[key] ?? {
    bgLight: '#E8F0FE',
    bgDark: '#1A2B45',
    color: theme.colors.primary,
  };
  const fgColor = customColor || styleCfg.color;
  const bg = customColor
    ? `${customColor}22`
    : theme.mode === 'dark'
      ? styleCfg.bgDark
      : styleCfg.bgLight;
  const iconSize = Math.round(size * 0.52);

  const renderIcon = () => {
    if (iconName) return renderCategoryIconById(iconName, iconSize, fgColor);
    if (key.includes('fuel')) return <Fuel size={iconSize} color={fgColor} strokeWidth={2} />;
    if (key.includes('food')) return <Utensils size={iconSize} color={fgColor} strokeWidth={2} />;
    if (key.includes('grocer')) return <ShoppingCart size={iconSize} color={fgColor} strokeWidth={2} />;
    if (key.includes('shop')) return <ShoppingBag size={iconSize} color={fgColor} strokeWidth={2} />;
    if (key.includes('travel')) return <Car size={iconSize} color={fgColor} strokeWidth={2} />;
    if (key.includes('bill')) return <Receipt size={iconSize} color={fgColor} strokeWidth={2} />;
    if (key.includes('health')) return <HeartPulse size={iconSize} color={fgColor} strokeWidth={2} />;
    if (key.includes('educat')) return <BookOpen size={iconSize} color={fgColor} strokeWidth={2} />;
    if (key.includes('entertain')) return <Tv size={iconSize} color={fgColor} strokeWidth={2} />;
    if (key.includes('cloth')) return <Shirt size={iconSize} color={fgColor} strokeWidth={2} />;
    if (key.includes('house')) return <Home size={iconSize} color={fgColor} strokeWidth={2} />;
    return <Tag size={iconSize} color={fgColor} strokeWidth={2} />;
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
