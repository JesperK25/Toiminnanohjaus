import type { Config } from 'jest';

// Each project keeps its own jest.config.js so it can also be run on its own.
const config: Config = {
  projects: [
    '<rootDir>/packages/shared',
    '<rootDir>/apps/web',
    '<rootDir>/apps/mobile',
    '<rootDir>/tests/integration',
  ],
};

export default config;
