import { DARK_COLORS, LIGHT_COLORS, TOUCH_TARGET, getTheme } from '../theme';

describe('XpenZa V2 reference theme', () => {
  it('defines exact light and dark palette tokens matching XpenZa-UX.html', () => {
    expect(LIGHT_COLORS.background).toBe('#F2F2F7');
    expect(LIGHT_COLORS.surface).toBe('#FFFFFF');
    expect(LIGHT_COLORS.text).toBe('#171717');
    expect(LIGHT_COLORS.primary).toBe('#007AFF');
    expect(LIGHT_COLORS.walletCard).toBe('#0F4C4C');

    expect(DARK_COLORS.background).toBe('#000000');
    expect(DARK_COLORS.surface).toBe('#1C1C1E');
    expect(DARK_COLORS.text).toBe('#F5F5F7');
    expect(DARK_COLORS.primary).toBe('#0A84FF');
  });

  it('enforces accessible touch targets and clean radii', () => {
    const light = getTheme('light');
    expect(TOUCH_TARGET.minSize).toBeGreaterThanOrEqual(44);
    expect(light.radii.md).toBe(12);
    expect(light.radii.lg).toBe(16);
    expect(light.radii.xl).toBe(20);
    expect(light.borders.thin).toBe(1);
  });
});
