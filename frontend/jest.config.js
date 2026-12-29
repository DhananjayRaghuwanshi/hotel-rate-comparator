const nextJest = require('next/jest');

/** @type {import('jest').Config} */
const config = {
  testEnvironment: 'jsdom',
  setupFilesAfterEnv: ['<rootDir>/test/setup.ts'],
  testMatch: ['<rootDir>/test/**/*.test.tsx'],
};

module.exports = nextJest({ dir: __dirname })(config);
