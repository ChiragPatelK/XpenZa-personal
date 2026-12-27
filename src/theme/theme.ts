export type ThemeMode = 'light' | 'dark';

export const PALETTE = {
  cream: '#FFF8E7',
  white: '#FFFFFF',
  ink: '#111111',
  charcoal: '#141414',
  charcoalElevated: '#1F1F1F',
  yellow: '#FFD43B',
  blue: '#4D7CFF',
  pink: '#FF7AB6',
  green: '#35C77A',
  red: '#FF5C4D',
  mutedLight: '#5C574F',
  mutedDark: '#C9C2B2',
} as const;

export interface ThemeColors {
  mode: ThemeMode;
  background: string;
  surface: string;
  surfaceAlt: string;
  text: string;
  textMuted: string;
  border: string;
  shadow: string;
  onAccent: string;
  primary: string;
  yellow: string;
  blue: string;
  pink: string;
  green: string;
  red: string;
}

export const LIGHT_COLORS: ThemeColors = {
  mode: 'light',
  background: PALETTE.cream,
  surface: PALETTE.white,
  surfaceAlt: '#F5ECD7',
  text: PALETTE.ink,
  textMuted: PALETTE.mutedLight,
  border: PALETTE.ink,
  shadow: PALETTE.ink,
  onAccent: PALETTE.ink,
  primary: PALETTE.yellow,
  yellow: PALETTE.yellow,
  blue: PALETTE.blue,
  pink: PALETTE.pink,
  green: PALETTE.green,
  red: PALETTE.red,
};

export const DARK_COLORS: ThemeColors = {
  mode: 'dark',
  background: PALETTE.charcoal,
  surface: PALETTE.charcoalElevated,
  surfaceAlt: '#292929',
  text: PALETTE.cream,
  textMuted: PALETTE.mutedDark,
  border: PALETTE.cream,
  shadow: PALETTE.cream,
  onAccent: PALETTE.ink,
  primary: PALETTE.yellow,
  yellow: PALETTE.yellow,
  blue: PALETTE.blue,
  pink: PALETTE.pink,
  green: PALETTE.green,
  red: PALETTE.red,
};

export const BORDERS = {
  thin: 2,
  thick: 3,
} as const;

export const RADII = {
  none: 0,
  sm: 4,
  md: 6,
  lg: 8,
} as const;

export const SHADOWS = {
  offsetX: 4,
  offsetY: 4,
  smallOffsetX: 2,
  smallOffsetY: 2,
} as const;

export const SPACING = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
} as const;

export const TOUCH_TARGET = {
  minSize: 56,
} as const;

export const FONTS = {
  regular: 'SpaceGrotesk_400Regular',
  medium: 'SpaceGrotesk_500Medium',
  semibold: 'SpaceGrotesk_600SemiBold',
  bold: 'SpaceGrotesk_700Bold',
  devanagariRegular: 'NotoSansDevanagari_400Regular',
  devanagariBold: 'NotoSansDevanagari_700Bold',
} as const;

export const TYPE_SCALE = {
  heroAmount: { fontSize: 36, lineHeight: 42 },
  title: { fontSize: 24, lineHeight: 30 },
  heading: { fontSize: 18, lineHeight: 24 },
  body: { fontSize: 15, lineHeight: 22 },
  caption: { fontSize: 13, lineHeight: 18 },
} as const;

export interface AppTheme {
  mode: ThemeMode;
  colors: ThemeColors;
  borders: typeof BORDERS;
  radii: typeof RADII;
  shadows: typeof SHADOWS;
  spacing: typeof SPACING;
  touchTarget: typeof TOUCH_TARGET;
  fonts: typeof FONTS;
  typeScale: typeof TYPE_SCALE;
}

export function getTheme(mode: ThemeMode): AppTheme {
  return {
    mode,
    colors: mode === 'dark' ? DARK_COLORS : LIGHT_COLORS,
    borders: BORDERS,
    radii: RADII,
    shadows: SHADOWS,
    spacing: SPACING,
    touchTarget: TOUCH_TARGET,
    fonts: FONTS,
    typeScale: TYPE_SCALE,
  };
}
