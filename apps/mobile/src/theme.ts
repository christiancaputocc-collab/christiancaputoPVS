import {
  color,
  font,
  gradient,
  gradientFallback,
  layout,
  opacity,
  radius,
  shadow,
  space,
  type FontToken,
} from '@pvs/tokens';
import type { TextStyle } from 'react-native';

/**
 * The phone app reads BRAND values straight from @pvs/tokens (STACK-proposal: "The phone app
 * imports the same file directly"). Nothing here is a new value.
 *
 * Fonts: Montserrat and Inter need font files and a loader; @expo-google-fonts isn't on STACK's
 * pre-approved list, so the phone app uses the system fallbacks that BRAND's own font stacks name
 * (system-ui / -apple-system / Roboto). See HANDOFF.md, risks.
 */
export function type(token: FontToken, weight?: 400 | 500 | 600 | 700): TextStyle {
  const t = font[token];
  const size = t.phone;
  return {
    fontSize: size,
    lineHeight: Math.round(size * t.lineHeight),
    fontWeight: String(weight ?? t.weight) as TextStyle['fontWeight'],
    letterSpacing: t.letterSpacing * size,
    color: color['text-default'],
    ...('uppercase' in t && t.uppercase ? { textTransform: 'uppercase' as const } : null),
  };
}

export { color, gradient, gradientFallback, layout, opacity, radius, shadow, space };
