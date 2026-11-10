// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ['dist/*', '.expo/*', 'android/*', 'ios/*'],
  },
  {
    // The workspace package is resolved by Metro and TypeScript paths, not by node resolution.
    settings: {
      'import/core-modules': ['@kotiohjaus/shared'],
    },
  },
]);
