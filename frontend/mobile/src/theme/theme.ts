export type ThemeMode = 'light' | 'dark';

export const PALETTE = {
  // Light (XpenZa-Insights.html authoritative tokens)
  bgLight: '#F4F5F9',
  surfaceLight: '#FFFFFF',
  surfaceAltLight: '#E4E5EC',
  textLight: '#14171D',
  mutedLight: '#616875',
  dividerLight: '#E4E5EC',

  // Dark (XpenZa-Insights.html authoritative tokens)
  bgDark: '#101216',
  surfaceDark: '#1E2025',
  surfaceAltDark: '#2C2E35',
  textDark: '#F7F8FA',
  mutedDark: '#B3B9C6',
  dividerDark: '#34363D',

  // Brand & Semantic
  actionBlueLight: '#066AFA',
  actionBlueDark: '#63ADFF',
  softBlueLight: '#E7F0FF',
  softBlueDark: '#193252',
  walletTeal: '#006B67',
  walletTealLight: '#007972',
  personalViolet: '#5A4E97',
  walletMint: '#CEFAE2',
  walletMintDark: '#163230',
  amber: '#E59438',
  positiveLight: '#058065',
  positiveDark: '#56D3B0',
  negativeLight: '#B83111',
  negativeDark: '#FF997C',
  white: '#FFFFFF',
  ink: '#14171D',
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
  personalCard: string;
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
  shadow: '#11223B',
  onAccent: PALETTE.white,
  primary: PALETTE.actionBlueLight,
  softPrimary: PALETTE.softBlueLight,
  walletCard: PALETTE.walletTeal,
  walletCardAlt: PALETTE.walletMint,
  walletCardText: PALETTE.white,
  personalCard: PALETTE.personalViolet,
  yellow: PALETTE.amber,
  blue: PALETTE.actionBlueLight,
  pink: '#E2D7FF',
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
  personalCard: PALETTE.personalViolet,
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
  sm: 9,
  md: 13,
  lg: 15,
  xl: 19,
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
  xl: 22,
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
  title: { fontSize: 30, lineHeight: 36 },
  heading: { fontSize: 18, lineHeight: 24 },
  body: { fontSize: 15, lineHeight: 21 },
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
