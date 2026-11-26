import type { Config } from 'jest';

const moduleNameMapper: Record<string, string> = {
  '^@config/(.*)$': '<rootDir>/src/config/$1',
  '^@shared/(.*)$': '<rootDir>/src/shared/$1',
  '^@modules/(.*)$': '<rootDir>/src/modules/$1',
  '^@test/(.*)$': '<rootDir>/test/$1',
};

const config: Config = {
  testTimeout: 180_000,
  maxWorkers: 1,
  projects: [
    {
      displayName: 'unit',
      preset: 'ts-jest',
      testEnvironment: 'node',
      rootDir: '.',
      testMatch: ['<rootDir>/test/unit/**/*.spec.ts'],
      moduleNameMapper,
      clearMocks: true,
    },
    {
      displayName: 'integration',
      preset: 'ts-jest',
      testEnvironment: 'node',
      rootDir: '.',
      testMatch: ['<rootDir>/test/integration/**/*.spec.ts'],
      moduleNameMapper,
      clearMocks: true,
    },
  ],
};

export default config;
