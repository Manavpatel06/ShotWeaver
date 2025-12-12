// jest.config.js
module.exports = {
  testEnvironment: 'node',
  testPathIgnorePatterns: ['/node_modules/', '/data/', '/logs/'],
  collectCoverageFrom: ['**/*.js', '!node_modules/**', '!tests/**', '!.*'],
  testMatch: ['**/tests/**/*.test.js']
};
