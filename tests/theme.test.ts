import {darkColors, lightColors, resolveAppearance, themeFor} from '@/constants/theme';

describe('theme selection', () => {
  test('follows the Android system when appearance is system', () => {
    expect(resolveAppearance('system', 'dark')).toBe('dark');
    expect(themeFor('system', 'dark').colors).toBe(darkColors);
  });

  test('explicit light and dark settings override the system', () => {
    expect(themeFor('light', 'dark').colors).toBe(lightColors);
    expect(themeFor('dark', 'light').colors).toBe(darkColors);
  });

  test.each([
    ['light primary', lightColors.primary, lightColors.textOnAccent],
    ['light accent', lightColors.accent, lightColors.textOnAccent],
    ['light danger', lightColors.danger, lightColors.textOnAccent],
    ['dark primary', darkColors.primary, darkColors.textOnAccent],
    ['dark accent', darkColors.accent, darkColors.textOnAccent],
    ['dark danger', darkColors.danger, darkColors.textOnAccent],
  ])('%s action text meets WCAG AA contrast', (_label, background, foreground) => {
    const channel = (value: number) => {
      const normalized = value / 255;
      return normalized <= 0.03928 ? normalized / 12.92 : ((normalized + 0.055) / 1.055) ** 2.4;
    };
    const luminance = (hex: string) => {
      const value = Number.parseInt(hex.slice(1), 16);
      return (channel((value >> 16) & 255) * 0.2126)
        + (channel((value >> 8) & 255) * 0.7152)
        + (channel(value & 255) * 0.0722);
    };
    const first = luminance(background);
    const second = luminance(foreground);
    const contrast = (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05);
    expect(contrast).toBeGreaterThanOrEqual(4.5);
  });
});
