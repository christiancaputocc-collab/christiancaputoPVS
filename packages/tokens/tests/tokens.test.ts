import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { buildCss } from '../scripts/css.ts';
import { color, opacity, radius, scrimNative } from '../tokens.ts';

describe('tokens', () => {
  it('apps/web/app/tokens.css is in sync with tokens.ts', () => {
    const file = fileURLToPath(new URL('../../../apps/web/app/tokens.css', import.meta.url));
    expect(readFileSync(file, 'utf8')).toBe(buildCss());
  });
  it('keeps the BRAND values used for the primary button and tags', () => {
    expect(color['action-primary']).toBe('#15855D');
    expect(color['warning-800']).toBe('#784903');
    expect(color['error-700']).toBe('#B02B27');
    expect(radius.full).toBe(9999);
  });
  it('has the PVS-012 scrim and destructive-button tokens exactly as BRAND gives them', () => {
    expect(opacity.scrim).toBe(0.52);
    expect(color.scrim).toBe('rgba(0, 46, 55, 0.52)');
    expect(scrimNative).toBe('#002E3785');
    expect(color['action-destructive']).toBe(color['error-700']);
    expect(color['action-destructive-hover']).toBe('#9F1617');
    expect(color['action-destructive-pressed']).toBe('#8B000A');
  });
  it('builds color-scrim from brand-teal-900 at opacity-scrim, in both forms', () => {
    const hex = color['brand-teal-900'];
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
    expect(color.scrim).toBe(`rgba(${r}, ${g}, ${b}, ${opacity.scrim})`);
    expect(scrimNative.slice(0, 7)).toBe(hex);
    expect(Math.round(opacity.scrim * 255)).toBe(parseInt(scrimNative.slice(7), 16));
  });
});
