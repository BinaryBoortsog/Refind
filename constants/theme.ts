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
  background: '#FFFFFF',
  surface: '#FFFFFF',
  surfaceElevated: '#FFFFFF',
  surfaceMuted: '#F5F8FC',
  textPrimary: '#0F172A',
  textSecondary: '#475569',
  textMuted: '#64748B',
  textOnAccent: '#FFFFFF',
  primary: '#0F6FE0',
  primaryContainer: '#E8F2FE',
  onPrimaryContainer: '#0B57B0',
  accent: '#0F6FE0',
  accentContainer: '#E8F2FE',
  border: '#E2E8F0',
  divider: '#F1F5F9',
  success: '#157F54',
  successContainer: '#E4F5EC',
  warning: '#8A5A00',
  warningContainer: '#FFF4D6',
  danger: '#C83232',
  dangerContainer: '#FEECEC',
  overlay: 'rgba(15, 23, 42, 0.42)',
  imagePlaceholder: '#F1F5F9',
};

export const darkColors: ThemeColors = {
  background: '#000000',
  surface: '#0B0F17',
  surfaceElevated: '#121824',
  surfaceMuted: '#151D2B',
  textPrimary: '#F8FAFC',
  textSecondary: '#CBD5E1',
  textMuted: '#94A3B8',
  textOnAccent: '#0A1526',
  primary: '#5CAEFF',
  primaryContainer: '#102A4A',
  onPrimaryContainer: '#C4E2FF',
  accent: '#5CAEFF',
  accentContainer: '#102A4A',
  border: '#1E293B',
  divider: '#172030',
  success: '#6BE0AD',
  successContainer: '#123829',
  warning: '#F3C969',
  warningContainer: '#3D2E10',
  danger: '#F58B8B',
  dangerContainer: '#461D1D',
  overlay: 'rgba(0, 0, 0, 0.68)',
  imagePlaceholder: '#161F2E',
};

export const spacing = {xxs: 4, xs: 8, sm: 12, md: 16, lg: 24, xl: 32} as const;
export const radii = {sm: 10, md: 14, lg: 18, xl: 24, pill: 999} as const;
export const typography = {
  display: {fontSize: 28, lineHeight: 35, fontWeight: '800' as const},
  screenTitle: {fontSize: 25, lineHeight: 31, fontWeight: '800' as const},
  sectionTitle: {fontSize: 18, lineHeight: 24, fontWeight: '700' as const},
  cardTitle: {fontSize: 15, lineHeight: 21, fontWeight: '700' as const},
  body: {fontSize: 15, lineHeight: 21, fontWeight: '400' as const},
  supporting: {fontSize: 13, lineHeight: 18, fontWeight: '400' as const},
  label: {fontSize: 11, lineHeight: 15, fontWeight: '700' as const},
} as const;
export const iconSizes = {sm: 18, md: 22, lg: 26} as const;
export const componentHeights = {button: 48, input: 48, touchTarget: 44, tabBar: 62} as const;
export const elevation = {
  low: {shadowColor: '#000', shadowOpacity: 0.04, shadowRadius: 8, shadowOffset: {width: 0, height: 2}, elevation: 1},
};

export type AppTheme = {colors: ThemeColors; isDark: boolean};

export function resolveAppearance(appearance: AppSettings['appearance'], system: ColorSchemeName): 'light' | 'dark' {
  if (appearance === 'system') return system === 'dark' ? 'dark' : 'light';
  return appearance;
}

const LIGHT_THEME: AppTheme = {colors: lightColors, isDark: false};
const DARK_THEME: AppTheme = {colors: darkColors, isDark: true};

export function themeFor(appearance: AppSettings['appearance'], system: ColorSchemeName): AppTheme {
  const mode = resolveAppearance(appearance, system);
  return mode === 'dark' ? DARK_THEME : LIGHT_THEME;
}

export const colors = {
  ink: lightColors.textPrimary,
  muted: lightColors.textSecondary,
  line: lightColors.border,
  bg: lightColors.background,
  surface: lightColors.surface,
  accent: lightColors.primary,
  accentSoft: lightColors.primaryContainer,
  coral: lightColors.danger,
  amber: lightColors.warning,
  navy: '#0B57B0',
  violet: '#0F6FE0',
};
