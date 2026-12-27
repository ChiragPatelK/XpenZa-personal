import { DARK_COLORS, LIGHT_COLORS, PALETTE, TOUCH_TARGET, getTheme } from '../theme';

describe('XpenZa neo-brutalist theme', () => {
  it('defines exact light and dark palette tokens', () => {
    expect(LIGHT_COLORS.background).toBe('#FFF8E7');
    expect(LIGHT_COLORS.text).toBe('#111111');
    expect(LIGHT_COLORS.primary).toBe('#FFD43B');

    expect(DARK_COLORS.background).toBe('#141414');
    expect(DARK_COLORS.text).toBe('#FFF8E7');
    expect(DARK_COLORS.border).toBe('#FFF8E7');
    expect(DARK_COLORS.onAccent).toBe(PALETTE.ink);
  });

  it('enforces 56dp minimum touch targets and 0-8px corners', () => {
    const light = getTheme('light');
    expect(TOUCH_TARGET.minSize).toBeGreaterThanOrEqual(56);
    expect(light.radii.lg).toBeLessThanOrEqual(8);
    expect(light.borders.thin).toBeGreaterThanOrEqual(2);
    expect(light.borders.thick).toBeGreaterThanOrEqual(3);
  });

  it('returns distinct theme objects for light and dark modes', () => {
    const light = getTheme('light');
    const dark = getTheme('dark');
    expect(light.mode).toBe('light');
    expect(dark.mode).toBe('dark');
    expect(light.colors.background).not.toBe(dark.colors.background);
  });
});
