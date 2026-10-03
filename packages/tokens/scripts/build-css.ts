import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { buildCss } from './css.ts';

const target = fileURLToPath(new URL('../../../apps/web/app/tokens.css', import.meta.url));
writeFileSync(target, buildCss());
console.log(`wrote ${target}`);
