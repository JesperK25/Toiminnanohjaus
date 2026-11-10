const nextJest = require('next/jest');

// next/jest wires up the SWC transform, CSS/asset mocks and .env loading.
// Jest cannot run async Server Components, so only client components and pure
// logic are unit-tested here. RLS, RPCs and Edge Functions are covered by tests/integration.
const createJestConfig = nextJest({ dir: __dirname });

module.exports = createJestConfig({
  displayName: 'web',
  rootDir: __dirname,
  testEnvironment: 'jsdom',
  setupFilesAfterEnv: ['<rootDir>/jest.setup.ts'],
  testMatch: ['<rootDir>/src/**/*.test.{ts,tsx}'],
  // The standalone build copies package.json files; keep them out of the module map.
  modulePathIgnorePatterns: ['<rootDir>/.next/'],
  moduleNameMapper: {
    // dnd-kit's CommonJS build requires this package, whose browser entry is ESM-only.
    '^@preact/signals-core$':
      '<rootDir>/../../node_modules/@preact/signals-core/dist/signals-core.js',
    '^@/(.*)$': '<rootDir>/src/$1',
    '^@kotiohjaus/shared$': '<rootDir>/../../packages/shared/src/index.ts',
  },
});
