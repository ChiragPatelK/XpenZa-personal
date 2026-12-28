import { DARK_COLORS, LIGHT_COLORS, TOUCH_TARGET, getTheme } from '../theme';

describe('XpenZa V2 Apple Wallet-inspired theme', () => {
  it('defines exact light and dark palette tokens', () => {
    expect(LIGHT_COLORS.background).toBe('#F5F5F7');
    expect(LIGHT_COLORS.surface).toBe('#FFFFFF');
    expect(LIGHT_COLORS.text).toBe('#171717');
    expect(LIGHT_COLORS.primary).toBe('#0F5E5C');
    expect(LIGHT_COLORS.walletCard).toBe('#103E3C');
    expect(LIGHT_COLORS.yellow).toBe('#F2B137');

    expect(DARK_COLORS.background).toBe('#000000');
    expect(DARK_COLORS.surface).toBe('#1C1C1E');
    expect(DARK_COLORS.text).toBe('#F5F5F7');
    expect(DARK_COLORS.primary).toBe('#62C8BD');
  });

  it('enforces >= 48dp minimum touch targets and wallet/surface radii', () => {
    const light = getTheme('light');
    expect(TOUCH_TARGET.minSize).toBeGreaterThanOrEqual(48);
    expect(light.radii.md).toBe(12);
    expect(light.radii.lg).toBe(16);
    expect(light.radii.xl).toBe(22);
    expect(light.borders.thin).toBe(1);
  });
});
