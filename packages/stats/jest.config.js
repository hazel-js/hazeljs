/** @type {import('ts-jest').JestConfigWithTsJest} */
module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  roots: ['<rootDir>/src'],
  testMatch: ['**/*.test.ts'],
  transform: {
    '^.+\\.tsx?$': [
      'ts-jest',
      {
        tsconfig: { skipLibCheck: true, isolatedModules: true },
      },
    ],
  },
  collectCoverageFrom: ['src/**/*.ts', '!src/**/*.d.ts', '!src/**/*.test.ts', '!src/index.ts'],
  coverageThreshold: {
    global: {
      branches: 20,
      functions: 25,
      lines: 35,
      statements: 35,
    },
  },
  coverageDirectory: 'coverage',
  verbose: true,
  forceExit: true,
  testTimeout: 60000,
};
