import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { buildCss } from '../scripts/css.ts';
import { color, missing, radius } from '../tokens.ts';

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
  it('leaves the F7 tokens missing instead of inventing them', () => {
    expect(missing.scrimOpacity).toBeNull();
    expect(missing.destructiveHover).toBeNull();
  });
});
