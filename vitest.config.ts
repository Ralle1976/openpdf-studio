import { defineConfig } from 'vitest/config';

import { gzipFaces } from './vite.config.ts';

export default defineConfig({
  // The faces travel gzipped in the bundle; the tests read them the same way.
  plugins: [gzipFaces()],
  test: {
    environment: 'node',
    setupFiles: ['tests/setup.ts'],
    include: ['tests/**/*.test.ts', 'tests/**/*.test.tsx'],
    reporters: ['default'],
    pool: 'threads',
    testTimeout: 30_000,
    maxWorkers: 4,
  },
});
