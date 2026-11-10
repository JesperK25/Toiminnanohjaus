import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';

// Root config covers packages/, tests/, scripts/ and supabase/functions.
// apps/web and apps/mobile have their own framework-specific configs.
export default tseslint.config(
  {
    ignores: [
      '**/node_modules/**',
      'apps/**',
      '**/dist/**',
      '**/coverage/**',
      '**/database.types.ts',
      'supabase/.temp/**',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['scripts/**/*.{mjs,cjs}', '**/*.config.{js,mjs,cjs,ts}', 'tests/**/*.{ts,js,mjs}'],
    languageOptions: { globals: { ...globals.node } },
  },
  {
    files: ['**/*.config.js', '**/jest.*.js', '**/*.cjs'],
    languageOptions: { sourceType: 'commonjs' },
    rules: { '@typescript-eslint/no-require-imports': 'off' },
  },
  {
    files: ['**/*.test.ts', 'tests/**/*.ts'],
    languageOptions: { globals: { ...globals.jest } },
  },
  {
    files: ['supabase/functions/**/*.ts'],
    languageOptions: { globals: { Deno: 'readonly' } },
  },
);
