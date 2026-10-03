// eslint-config-expo 57 flat config (STACK-proposal: ESLint 10.12.0 + eslint-config-expo 57.0.2).
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  {
    // eslint-plugin-react 7.37.5 calls context.getFilename(), which ESLint 10 removed, when it
    // auto-detects the React version. Naming the version skips that path (see HANDOFF.md, risks).
    settings: { react: { version: '19.2' } },
  },
  { ignores: ['dist/*', '.expo/*', 'node_modules/*'] },
]);
