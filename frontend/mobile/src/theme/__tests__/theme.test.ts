import { DARK_COLORS, LIGHT_COLORS, TOUCH_TARGET, getTheme } from '../theme';

describe('XpenZa V2 Insights Reference Theme', () => {
  it('defines exact light and dark palette tokens matching XpenZa-Insights.html', () => {
    expect(LIGHT_COLORS.background).toBe('#F4F5F9');
    expect(LIGHT_COLORS.surface).toBe('#FFFFFF');
    expect(LIGHT_COLORS.text).toBe('#14171D');
    expect(LIGHT_COLORS.primary).toBe('#066AFA');
    expect(LIGHT_COLORS.walletCard).toBe('#006B67');
    expect(LIGHT_COLORS.personalCard).toBe('#5A4E97');

    expect(DARK_COLORS.background).toBe('#101216');
    expect(DARK_COLORS.surface).toBe('#1E2025');
    expect(DARK_COLORS.text).toBe('#F7F8FA');
    expect(DARK_COLORS.primary).toBe('#63ADFF');
  });

  it('enforces accessible touch targets and prototype radii', () => {
    const light = getTheme('light');
    expect(TOUCH_TARGET.minSize).toBeGreaterThanOrEqual(44);
    expect(light.radii.md).toBe(13);
    expect(light.radii.lg).toBe(15);
    expect(light.radii.xl).toBe(19);
    expect(light.borders.thin).toBe(1);
  });
});
