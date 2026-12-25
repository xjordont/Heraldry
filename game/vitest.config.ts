import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
    isolate: false,
    maxWorkers: process.env.HS_WORKERS ? Number(process.env.HS_WORKERS) : 3,
    testTimeout: 60_000,
    reporters: ['default'],
  },
});
