/** @type {import('jest').Config} */
module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  roots: ['<rootDir>/libs', '<rootDir>/apps/main-service'],
  testMatch: ['**/*.spec.ts'],
  transform: {
    '^.+\\.ts$': [
      'ts-jest',
      { tsconfig: { esModuleInterop: true, strict: true } },
    ],
  },
  moduleNameMapper: {
    '^@klefki-poc/contracts$': '<rootDir>/libs/contracts/src/index.ts',
  },
};
