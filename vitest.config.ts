import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./tests/vitest.setup.ts'],
    include: ['tests/unit/**/*.test.ts', 'tests/components/**/*.test.tsx'],
    exclude: ['tests/e2e/**', 'node_modules/**', 'dist/**'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json-summary'],
      // QA audit: cover all application code. Excluded below only generated
      // pin datasets (validated by data-integrity tests, not line coverage),
      // type-only files and CSS.
      include: ['src/**/*.{ts,tsx}'],
      exclude: [
        'src/data/collectiblePins.ts',
        'src/data/remainingPins.ts',
        'src/data/verifiedGtadbPins.ts',
        'src/data/gta6helpPins.ts',
        'src/types/**',
        'src/vite-env.d.ts',
      ],
    },
  },
});
