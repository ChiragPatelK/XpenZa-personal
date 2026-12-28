export type ThemeMode = 'light' | 'dark';

export const PALETTE = {
  // Light (Apple Wallet / XpenZa-UX reference)
  bgLight: '#F2F2F7',
  surfaceLight: '#FFFFFF',
  surfaceAltLight: '#E5E5EA',
  textLight: '#171717',
  mutedLight: '#6E6E73',
  dividerLight: '#E5E5EA',

  // Dark
  bgDark: '#000000',
  surfaceDark: '#1C1C1E',
  surfaceAltDark: '#2C2C2E',
  textDark: '#F5F5F7',
  mutedDark: '#A1A1A6',
  dividerDark: '#38383A',

  // Brand & Semantic (Reference Blue + Deep Teal)
  actionBlueLight: '#007AFF',
  actionBlueDark: '#0A84FF',
  softBlueLight: '#E5F1FF',
  softBlueDark: '#142942',
  walletTeal: '#0F4C4C',
  walletMint: '#DCEDEA',
  walletMintDark: '#163230',
  amber: '#F2B137',
  positiveLight: '#1E8E3E',
  positiveDark: '#30D158',
  negativeLight: '#C93B2B',
  negativeDark: '#FF453A',
  white: '#FFFFFF',
  ink: '#171717',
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
  softPrimary: string;
  walletCard: string;
  walletCardAlt: string;
  walletCardText: string;
  yellow: string;
  blue: string;
  pink: string;
  green: string;
  red: string;
}

export const LIGHT_COLORS: ThemeColors = {
  mode: 'light',
  background: PALETTE.bgLight,
  surface: PALETTE.surfaceLight,
  surfaceAlt: PALETTE.surfaceAltLight,
  text: PALETTE.textLight,
  textMuted: PALETTE.mutedLight,
  border: PALETTE.dividerLight,
  shadow: '#000000',
  onAccent: PALETTE.white,
  primary: PALETTE.actionBlueLight,
  softPrimary: PALETTE.softBlueLight,
  walletCard: PALETTE.walletTeal,
  walletCardAlt: PALETTE.walletMint,
  walletCardText: PALETTE.white,
  yellow: PALETTE.amber,
  blue: PALETTE.actionBlueLight,
  pink: '#F3E8FD',
  green: PALETTE.positiveLight,
  red: PALETTE.negativeLight,
};

export const DARK_COLORS: ThemeColors = {
  mode: 'dark',
  background: PALETTE.bgDark,
  surface: PALETTE.surfaceDark,
  surfaceAlt: PALETTE.surfaceAltDark,
  text: PALETTE.textDark,
  textMuted: PALETTE.mutedDark,
  border: PALETTE.dividerDark,
  shadow: '#000000',
  onAccent: PALETTE.white,
  primary: PALETTE.actionBlueDark,
  softPrimary: PALETTE.softBlueDark,
  walletCard: PALETTE.walletTeal,
  walletCardAlt: PALETTE.walletMintDark,
  walletCardText: PALETTE.textDark,
  yellow: PALETTE.amber,
  blue: PALETTE.actionBlueDark,
  pink: '#2A1F36',
  green: PALETTE.positiveDark,
  red: PALETTE.negativeDark,
};

export const BORDERS = {
  thin: 1,
  thick: 1,
} as const;

export const RADII = {
  none: 0,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
} as const;

export const SHADOWS = {
  offsetX: 0,
  offsetY: 2,
  smallOffsetX: 0,
  smallOffsetY: 1,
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
  minSize: 44,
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
  heroAmount: { fontSize: 34, lineHeight: 40 },
  title: { fontSize: 28, lineHeight: 34 },
  heading: { fontSize: 18, lineHeight: 24 },
  body: { fontSize: 16, lineHeight: 22 },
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
