const path = require('node:path');

// Integration tests run against the LOCAL Supabase stack (`npm run db:start`).
// Run them serially: `npm run test:integration` passes --runInBand.
/** @type {import('jest').Config} */
module.exports = {
  displayName: 'integration',
  rootDir: __dirname,
  testEnvironment: 'node',
  testMatch: ['<rootDir>/**/*.test.ts'],
  globalSetup: '<rootDir>/globalSetup.ts',
  globalTeardown: '<rootDir>/globalTeardown.ts',
  setupFilesAfterEnv: ['<rootDir>/jest.setup.ts'],
  moduleNameMapper: {
    '^@kotiohjaus/shared$': path.join(
      __dirname,
      '..',
      '..',
      'packages',
      'shared',
      'src',
      'index.ts',
    ),
  },
  transform: {
    '^.+\\.ts$': ['@swc/jest', { jsc: { parser: { syntax: 'typescript' }, target: 'es2022' } }],
  },
};
