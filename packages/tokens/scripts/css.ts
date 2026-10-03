import {
  color,
  delay,
  duration,
  easing,
  font,
  fontFamily,
  gradient,
  gradientFallback,
  layout,
  opacity,
  radius,
  shadow,
  size,
  space,
} from '../tokens.ts';

/** Builds the CSS custom properties for the web app from tokens.ts. */
export function buildCss(): string {
  const lines: string[] = [];
  const root: string[] = [];
  for (const [k, v] of Object.entries(color)) root.push(`  --color-${k}: ${v};`);
  for (const [k, v] of Object.entries(gradient)) root.push(`  --gradient-${k}: ${v};`);
  for (const [k, v] of Object.entries(gradientFallback))
    root.push(`  --gradient-${k}-fallback: ${v};`);
  root.push(`  --font-display: var(--font-montserrat, ${fontFamily.display});`);
  root.push(`  --font-body: var(--font-inter, ${fontFamily.body});`);
  for (const [k, v] of Object.entries(space)) root.push(`  --space-${k}: ${v / 16}rem;`);
  for (const [k, v] of Object.entries(radius)) root.push(`  --radius-${k}: ${v}px;`);
  for (const [k, v] of Object.entries(shadow)) root.push(`  --shadow-${k}: ${v};`);
  for (const [k, v] of Object.entries(opacity))
    root.push(`  --opacity-${k.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`)}: ${v};`);
  const kebab = (k: string) => k.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`);
  for (const [k, v] of Object.entries(size)) root.push(`  --size-${kebab(k)}: ${v}rem;`);
  for (const [k, v] of Object.entries(delay)) root.push(`  --delay-${kebab(k)}: ${v}ms;`);
  for (const [k, v] of Object.entries(duration)) root.push(`  --duration-${kebab(k)}: ${v}ms;`);
  for (const [k, v] of Object.entries(easing))
    root.push(`  --easing-${kebab(k)}: cubic-bezier(${v.join(', ')});`);
  for (const [k, v] of Object.entries(layout)) {
    const name = k.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`);
    root.push(`  --layout-${name}: ${k.endsWith('Ms') ? `${v}ms` : `${v}px`};`);
  }
  const typeVars = (size: 'phone' | 'desktop') =>
    Object.entries(font).map(([k, t]) => {
      const fam = t.family === 'display' ? 'var(--font-display)' : 'var(--font-body)';
      return [
        `  --font-${k}-size: ${t[size] / 16}rem;`,
        `  --font-${k}-family: ${fam};`,
        `  --font-${k}-weight: ${t.weight};`,
        `  --font-${k}-line-height: ${t.lineHeight};`,
        `  --font-${k}-letter-spacing: ${t.letterSpacing}em;`,
      ].join('\n');
    });
  lines.push(
    '/* Generated from packages/tokens/tokens.ts by `pnpm --filter @pvs/tokens css`. Do not edit. */',
  );
  lines.push(':root {');
  lines.push(...root);
  lines.push(...typeVars('phone'));
  lines.push('}');
  lines.push(`@media (min-width: ${layout.breakpointCompact / 16}rem) {`);
  lines.push('  :root {');
  lines.push(...typeVars('desktop').map((block) => block.replace(/^ {2}/gm, '    ')));
  lines.push('  }');
  lines.push('}');
  return lines.join('\n') + '\n';
}
