/** @type {import('jest').Config} */
module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  setupFilesAfterEnv: ['<rootDir>/jest.setup.ts'],
  testMatch: [
    '<rootDir>/src/engine/__tests__/**/*.test.ts',
    '<rootDir>/src/store/__tests__/**/*.test.ts',
    '<rootDir>/src/services/__tests__/**/*.test.ts',
    '<rootDir>/src/room/__tests__/**/*.test.ts',
    '<rootDir>/src/components/__tests__/**/*.test.ts',
  ],
  moduleNameMapper: {
    '^@react-native-async-storage/async-storage$':
      '@react-native-async-storage/async-storage/jest/async-storage-mock',
  },
  clearMocks: true,
};
