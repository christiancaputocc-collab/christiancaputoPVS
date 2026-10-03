import { defineConfig, globalIgnores } from 'eslint/config';
import nextVitals from 'eslint-config-next/core-web-vitals';
import nextTs from 'eslint-config-next/typescript';

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    // eslint-plugin-react 7.37.5 (pulled in by eslint-config-next 16.3.8) calls the
    // context.getFilename() API that ESLint 10 removed when it auto-detects the React version.
    // Naming the version skips that detection. See HANDOFF.md, risks.
    settings: { react: { version: '19.2' } },
  },
  globalIgnores(['.next/**', 'out/**', 'build/**', 'next-env.d.ts']),
]);
