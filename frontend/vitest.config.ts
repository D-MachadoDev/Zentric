import path from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  test: {
    globals: true,
    environment: 'jsdom',
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx'],
    setupFiles: ['./vitest.setup.ts'],
    pool: 'vmThreads',
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json', 'html', 'lcov'],
      include: ['src/**/*.{ts,tsx}'],
      exclude: [
        'src/**/*.{test,spec}.{ts,tsx}',
        'src/app/**/index.ts',
        'src/core/index.ts',
        'src/core/api/**/index.ts',
        'src/core/session/index.ts',
        'src/core/types/**/index.ts',
        'src/core/utils/index.ts',
        'src/features/**/index.ts',
        'src/ui/**/index.ts',
        'src/main.tsx',
        'src/jest-dom.d.ts',
        'src/vite-env.d.ts',
      ],
      thresholds: {
        lines: 80,
        branches: 72,
        functions: 75,
        statements: 80,
      },
    },
    testTimeout: 20000,
    hookTimeout: 20000,
  },
  resolve: {
    alias: [
      { find: '@', replacement: path.resolve(import.meta.dirname, './src') },
      {
        find: /^@zentric\/ui\/(.*)$/,
        replacement: path.resolve(import.meta.dirname, './src/ui/$1'),
      },
      { find: '@zentric/ui', replacement: path.resolve(import.meta.dirname, './src/ui') },
    ],
  },
});
