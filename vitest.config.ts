import { defineConfig } from 'vitest/config';
import { resolve } from 'path';

export default defineConfig({
  /** Match vite.config.ts `define` for code that uses `__REMOTE_LOGGING__` (e.g. remote-debug-*). Vitest uses this file, not vite.config.ts, when present. */
  define: {
    '__REMOTE_LOGGING__': false,
    '__REMOTE_DEBUG_CV_RECORDING__': true,
    '__TELEMETRY__': true,
    '__SCROLL_JANK_TELEMETRY__': false
  },
  test: {
    environment: 'jsdom',
    globalSetup: [resolve(__dirname, 'scripts/vitest-global-setup.ts')],
    setupFiles: [resolve(__dirname, 'setupTests.ts')],
    include: [
      'scripts/**/*.{test,spec}.{js,mjs,cjs,ts,mts,cts,jsx,tsx}',
      'src/hosanna-game-examples/**/*.{test,spec}.{js,mjs,cjs,ts,mts,cts,jsx,tsx}',
      'src/sample-platform/**/*.{test,spec}.{js,mjs,cjs,ts,mts,cts,jsx,tsx}'
    ],
    exclude: [
      '**/node_modules/**',
      '**/dist/**',
      'hosanna-ui/**', // Untracked nested copy; stale sources break import resolution
      'src/hosanna-bridge-core/**',
      'src/hosanna-bridge-http/**',
      'src/hosanna-bridge-lib/**',
      'src/hosanna-bridge-targets/**',
      'src/hosanna-list/**',
      'src/hosanna-ui/**',
      'src/hosanna-game/**',
    ],
  },
  resolve: {
    preserveSymlinks: true,
    alias: {
      '@hs-platform/PlatformAppInitializer': resolve(__dirname, './src/hosanna-ui/targets/web/app/AppInitializer.web.ts'),
      '@hs-platform/PlatformTaskAppInitializer': resolve(__dirname, './src/hosanna-ui/targets/web/app/TaskAppInitializer.web.ts'),
      '@hs-generated-async': resolve(__dirname, './src-generated/async'),
      '@hs-generated': resolve(__dirname, './src-generated/runtime'),
      '@hs-generated-reflection': resolve(__dirname, './src-generated/reflection'),
      '@hs-src': resolve(__dirname, './src'),
    },
  },
});
