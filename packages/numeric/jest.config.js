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
  collectCoverageFrom: [
    'src/**/*.ts',
    '!src/**/*.d.ts',
    '!src/**/*.test.ts',
    '!src/**/*.type-test.ts',
    '!src/__type_tests__/**',
    '!src/index.ts',
  ],
  coverageThreshold: {
    global: {
      branches: 25,
      functions: 30,
      lines: 45,
      statements: 45,
    },
  },
  coverageDirectory: 'coverage',
  verbose: true,
  forceExit: true,
  testTimeout: 60000,
};
