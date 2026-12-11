// Server tests: Node environment, Jest-style globals (describe/it/expect),
// test files run one at a time because each starts its own in-memory MongoDB.
const { defineConfig } = require('vitest/config');

module.exports = defineConfig({
  test: {
    environment: 'node',
    globals: true,
    include: ['tests/**/*.test.js'],
    fileParallelism: false,
    testTimeout: 60000,
    hookTimeout: 120000,
  },
});
