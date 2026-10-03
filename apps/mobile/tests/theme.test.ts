import { font, color } from '@pvs/tokens';
import { type } from '../src/theme';

describe('phone type styles come from the BRAND tokens', () => {
  it('uses the phone size and line height for h1', () => {
    const t = type('h1');
    expect(t.fontSize).toBe(font.h1.phone);
    expect(t.lineHeight).toBe(Math.round(font.h1.phone * font.h1.lineHeight));
    expect(t.color).toBe(color['text-default']);
  });
  it('upper-cases label-caps', () => {
    expect(type('label-caps').textTransform).toBe('uppercase');
  });
});
