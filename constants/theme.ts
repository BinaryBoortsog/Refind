import {ColorSchemeName} from 'react-native';
import {AppSettings} from '@/types';

export interface ThemeColors {
  background: string;
  surface: string;
  surfaceElevated: string;
  surfaceMuted: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  textOnAccent: string;
  primary: string;
  primaryContainer: string;
  onPrimaryContainer: string;
  accent: string;
  accentContainer: string;
  border: string;
  divider: string;
  success: string;
  successContainer: string;
  warning: string;
  warningContainer: string;
  danger: string;
  dangerContainer: string;
  overlay: string;
  imagePlaceholder: string;
}

export const lightColors: ThemeColors = {
  background: '#F6F7F4',
  surface: '#FFFFFF',
  surfaceElevated: '#FFFFFF',
  surfaceMuted: '#EDF1EE',
  textPrimary: '#17211D',
  textSecondary: '#4F5E57',
  textMuted: '#6B7872',
  textOnAccent: '#FFFFFF',
  primary: '#116B5D',
  primaryContainer: '#DCEFEA',
  onPrimaryContainer: '#174C43',
  accent: '#B94730',
  accentContainer: '#FDE8E1',
  border: '#D8E0DB',
  divider: '#E5EAE7',
  success: '#26705A',
  successContainer: '#DDF1E8',
  warning: '#805A00',
  warningContainer: '#FFF0C7',
  danger: '#A53D38',
  dangerContainer: '#FBE7E5',
  overlay: 'rgba(8, 20, 15, 0.48)',
  imagePlaceholder: '#E7ECE9',
};

export const darkColors: ThemeColors = {
  background: '#101714',
  surface: '#17211D',
  surfaceElevated: '#1D2924',
  surfaceMuted: '#22302A',
  textPrimary: '#F3F7F4',
  textSecondary: '#C1CEC7',
  textMuted: '#A2B2AA',
  // Dark-theme action fills are intentionally light, so their readable
  // foreground is near-black rather than white.
  textOnAccent: '#0A1712',
  primary: '#69C9B5',
  primaryContainer: '#23453D',
  onPrimaryContainer: '#B8F0E3',
  accent: '#F08A6E',
  accentContainer: '#593026',
  border: '#33443D',
  divider: '#293831',
  success: '#75D0AC',
  successContainer: '#24483B',
  warning: '#F1C569',
  warningContainer: '#4B3D1C',
  danger: '#F0A09A',
  dangerContainer: '#562D2A',
  overlay: 'rgba(0, 0, 0, 0.68)',
  imagePlaceholder: '#26342E',
};

export const spacing = {xxs: 4, xs: 8, sm: 12, md: 16, lg: 24, xl: 32} as const;
export const radii = {sm: 10, md: 14, lg: 18, xl: 24, pill: 999} as const;
export const typography = {
  display: {fontSize: 30, lineHeight: 37, fontWeight: '800' as const},
  screenTitle: {fontSize: 28, lineHeight: 34, fontWeight: '800' as const},
  sectionTitle: {fontSize: 19, lineHeight: 25, fontWeight: '800' as const},
  cardTitle: {fontSize: 16, lineHeight: 22, fontWeight: '700' as const},
  body: {fontSize: 15, lineHeight: 22, fontWeight: '400' as const},
  supporting: {fontSize: 13, lineHeight: 19, fontWeight: '400' as const},
  label: {fontSize: 12, lineHeight: 16, fontWeight: '700' as const},
} as const;
export const iconSizes = {sm: 18, md: 22, lg: 26} as const;
export const componentHeights = {button: 52, input: 52, touchTarget: 48, tabBar: 68} as const;
export const elevation = {
  low: {shadowColor: '#000', shadowOpacity: 0.06, shadowRadius: 8, shadowOffset: {width: 0, height: 3}, elevation: 1},
};

export type AppTheme = {colors: ThemeColors; isDark: boolean};

export function resolveAppearance(appearance: AppSettings['appearance'], system: ColorSchemeName): 'light' | 'dark' {
  if (appearance === 'system') return system === 'dark' ? 'dark' : 'light';
  return appearance;
}

export function themeFor(appearance: AppSettings['appearance'], system: ColorSchemeName): AppTheme {
  const mode = resolveAppearance(appearance, system);
  return {colors: mode === 'dark' ? darkColors : lightColors, isDark: mode === 'dark'};
}

// Temporary compatibility for service code while screens migrate to semantic tokens.
export const colors = {
  ink: lightColors.textPrimary,
  muted: lightColors.textSecondary,
  line: lightColors.border,
  bg: lightColors.background,
  surface: lightColors.surface,
  accent: lightColors.primary,
  accentSoft: lightColors.primaryContainer,
  coral: lightColors.accent,
  amber: lightColors.warning,
  navy: '#284C72',
  violet: '#7056A5',
};
