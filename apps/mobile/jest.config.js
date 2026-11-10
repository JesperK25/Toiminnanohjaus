// jest-expo sets up the React Native transform and mocks for Expo modules.
// Native builds are not part of CI: lint, typecheck and these tests are.
/** @type {import('jest').Config} */
module.exports = {
  displayName: 'mobile',
  rootDir: __dirname,
  preset: 'jest-expo',
  testMatch: ['<rootDir>/src/**/*.test.{ts,tsx}'],
  moduleNameMapper: {
    '^@/(.*)$': '<rootDir>/src/$1',
    '^@kotiohjaus/shared$': '<rootDir>/../../packages/shared/src/index.ts',
  },
};
