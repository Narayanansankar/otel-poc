/** @type {import('jest').Config} */
module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  roots: ['<rootDir>/libs', '<rootDir>/apps/main-service', '<rootDir>/apps/payment-service'],
  testMatch: ['**/*.spec.ts'],
  transform: {
    '^.+\\.ts$': [
      'ts-jest',
      { tsconfig: { esModuleInterop: true, strict: true } },
    ],
  },
  moduleNameMapper: {
    '^@otel-poc/contracts$': '<rootDir>/libs/contracts/src/index.ts',
    '^@otel-poc/contracts/(.*)$': '<rootDir>/libs/contracts/src/$1.ts',
  },
};
