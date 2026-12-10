import { defineConfig, type ConfigEnv, type Plugin } from 'vite';
import path from 'path';
import fs from 'fs';
import type { ServerOptions as HttpsServerOptions } from 'https';
import {
  CORS_TEST_PORT,
  corsTestServer,
  gameControllerServerPlugin,
  hosannaBuildConfigHotReloadPlugin,
  hosannaBuildConfigPlugin,
  pkgAssetsManifestPlugin,
  webFileSystemServerPlugin,
} from '@tantawowa/hosanna-tools/vite';

function getVitePort(): number {
  // PORT is set by tooling that assigns a free port (e.g. editor preview servers).
  const port = Number(process.env.HS_VITE_PORT ?? process.env.PORT ?? 5180);
  return Number.isFinite(port) && port > 0 ? port : 5180;
}

function getHttpsConfig(): HttpsServerOptions | undefined {
  if (process.env.HS_HTTPS !== 'true') {
    return undefined;
  }

  const defaultCertPath = path.resolve(__dirname, '.dev-certs/https/hosanna-ui-dev-cert.pem');
  const defaultKeyPath = path.resolve(__dirname, '.dev-certs/https/hosanna-ui-dev-key.pem');
  const certPath = process.env.HS_HTTPS_CERT ?? defaultCertPath;
  const keyPath = process.env.HS_HTTPS_KEY ?? defaultKeyPath;

  if (fs.existsSync(certPath) && fs.existsSync(keyPath)) {
    return {
      cert: fs.readFileSync(certPath),
      key: fs.readFileSync(keyPath),
    };
  }

  return undefined;
}

function excludeTestFiles() {
  return {
    name: 'exclude-test-files',
    resolveId(id: string) {
      // Filter test files and Roku-only sources out of the web build.
      if (/\.test\.(ts|tsx|js|jsx)$/.test(id) || /__test__/.test(id) || /roku\//.test(id) || /hosanna-bridge-targets\/roku\//.test(id)) {
        return { id: '\0virtual:test-file', external: true };
      }
      return null;
    },
    load(id: string) {
      // Return an empty module for filtered sources.
      if (id === '\0virtual:test-file') {
        return 'export {}';
      }
      return null;
    }
  };
}

function generatedCoreImportRewritePlugin(): Plugin {
  const replacements = new Map([
    ['@hs-src/hosanna-bridge-lib/AppUtils', '@hs-src/hosanna-bridge-core/AppUtils'],
  ]);

  return {
    name: 'hosanna-generated-core-import-rewrite',
    enforce: 'pre',
    transform(source, id) {
      if (!id.includes('/src-generated/') || !id.endsWith('.ts')) {
        return null;
      }
      let code = source;
      for (const [from, to] of replacements) {
        code = code.split(from).join(to);
      }
      if (code === source) {
        return null;
      }
      return { code, map: null };
    },
  };
}

/**
 * Production/preview builds need the same runtime `pkg:/assets/...` files that
 * the dev server exposes directly from the project root. Keep this build-only so
 * normal Vite/Hosanna dev server behavior is unchanged.
 */
function copyRuntimeAssetsForBuildPlugin(): Plugin {
  const roots: Array<{ source: string; destination: string }> = [
    { source: 'assets', destination: 'assets' },
    { source: 'public/assets', destination: 'assets' },
    { source: 'asset-bundles', destination: 'asset-bundles' },
  ];
  let projectRoot = process.cwd();
  let outDir = 'dist';

  return {
    name: 'hosanna-copy-runtime-assets-for-build',
    apply: 'build',
    configResolved(config) {
      projectRoot = config.root;
      outDir = path.resolve(config.root, config.build.outDir);
    },
    closeBundle() {
      for (const { source, destination } of roots) {
        const sourcePath = path.resolve(projectRoot, source);
        if (!fs.existsSync(sourcePath)) {
          continue;
        }
        const destinationPath = path.resolve(outDir, destination);
        fs.cpSync(sourcePath, destinationPath, {
          recursive: true,
          force: true,
          errorOnExist: false,
        });
      }
    },
  };
}

export default defineConfig(({ mode, command }: ConfigEnv) => {
  const env = process.env.NODE_ENV || process.env.HS_ENV || mode || 'dev';

  // Determine environment for build-time constants
  const isProduction = env === 'prod';
  const isQA = env === 'qa';
  /** When true, web forwards every `console.*` to `remote` — can flood WebSocket/CPU; default off (`HS_REMOTE_LOGGING=true`). */
  const remoteLogging = process.env.HS_REMOTE_LOGGING === 'true';
  /** High-volume scroll/list diagnostics; opt in with `HS_SCROLL_JANK_TELEMETRY=true`. */
  const scrollJankTelemetry = process.env.HS_SCROLL_JANK_TELEMETRY === 'true';
  const telemetry = process.env.HS_TELEMETRY === 'true';
  const perfTraceCv = process.env.HS_PERF_TRACE_CV === 'true';
  const perfLogCv = process.env.HS_PERF_LOG_CV === 'true';
  const remoteDebugCvRecording = process.env.HS_REMOTE_DEBUG_CV_RECORDING === 'true';
  const remoteDebugScreenRecording = process.env.HS_REMOTE_DEBUG_SCREEN_RECORDING === 'true';

  const devOnlyPlugins =
    command === 'serve' ? [pkgAssetsManifestPlugin(), webFileSystemServerPlugin(), gameControllerServerPlugin()] : [];

  return {
    plugins: [
      excludeTestFiles(),
      generatedCoreImportRewritePlugin(),
      hosannaBuildConfigPlugin({ platform: 'web' }),
      hosannaBuildConfigHotReloadPlugin(),
      corsTestServer(),
      copyRuntimeAssetsForBuildPlugin(),
      ...devOnlyPlugins,
    ],
    resolve: {
      preserveSymlinks: true,
      extensions: ['.ts', '.js', '.json'],
      alias: {
        '@hs-platform/PlatformAppInitializer': path.resolve(__dirname, './src/hosanna-ui/targets/web/app/AppInitializer.web.ts'),
        '@hs-platform/PlatformTaskAppInitializer': path.resolve(__dirname, './src/hosanna-ui/targets/web/app/TaskAppInitializer.web.ts'),
        '@hs-platform/PlatformSGVideo': path.resolve(__dirname, './src/hosanna-bridge-targets/web/sg/WebSGVideo.ts'),
        '@hs-platform/PlatformVideoSlot': path.resolve(__dirname, './src/hosanna-bridge-targets/web/sg/WebVideoSlot.ts'),
        '@hs-platform/PlatformRoAudioGuide': path.resolve(__dirname, './src/hosanna-bridge-targets/web/brs/WebRoAudioGuide.ts'),
        '@hs-platform/PlatformRoDeviceInfo': path.resolve(__dirname, './src/hosanna-bridge-targets/web/brs/WebRoDeviceInfo.ts'),
        '@hs-platform/PlatformWebVideoRuntime': path.resolve(__dirname, './src/hosanna-bridge-targets/web/lib/video/WebVideoRuntime.browser.ts'),
        '@hs-generated-async': path.resolve(__dirname, './src-generated/async'),
        '@hs-generated': path.resolve(__dirname, './src-generated/runtime'),
        '@hs-generated-reflection': path.resolve(__dirname, './src-generated/reflection'),
        '@hs-src': path.resolve(__dirname, './src'),
        '@hs-platform/PlatformAppInitializer': path.resolve(__dirname, './src/hosanna-ui/targets/web/app/AppInitializer.web.ts'),
        '@hs-platform/PlatformTaskAppInitializer': path.resolve(__dirname, './src/hosanna-ui/targets/web/app/TaskAppInitializer.web.ts'),
      }
    },
    build: {
      sourcemap: true,
      minify: 'esbuild',
      rollupOptions: {
        input: {
          main: path.resolve(__dirname, 'index.html'),
        },
        output: {
          // Ensure proper module resolution for generated files
          preserveModules: false,
        },
      },
    },
    esbuild: {
      sourcemap: true, // Enable source maps for esbuild
    },
    test: {
      // sourcemap: true, // Enable source maps for Vitest
      environment: 'jsdom',
      setupFiles: path.resolve(__dirname, 'setupTests.ts'),
    },
    server: {
      host: '0.0.0.0',
      strictPort: true,
      port: getVitePort(),
      https: getHttpsConfig(),
      watch: {
        ignored: [
          '**/src-generated/**',
          'node_modules/**',
          'dist/**',
          '.git/**',
          '**/src/__test__/**'
        ],
        awaitWriteFinish: {
          stabilityThreshold: 5000,
          pollInterval: 100
        }
      },
      hmr: {
        overlay: false,
        timeout: 1500
      }
    },
    preview: {
      host: '0.0.0.0',
      strictPort: true,
      port: getVitePort(),
      https: getHttpsConfig(),
    },
  optimizeDeps: {
    // Force Vite to wait longer before processing dependencies
    force: false,
    include: ['dashjs'],
    // exclude: ['src-generated/**/*'],
  },

    define: {
      'process.env.SRC_PATH': JSON.stringify(__dirname + '/src'),
      'process.env.ABS_PROJECT_PATH': JSON.stringify(__dirname),
      'IS_WEB': true,
      // Define environment constants for runtime detection
      'IS_PRODUCTION': isProduction,
      'IS_QA': isQA,
      'CORS_TEST_PORT': CORS_TEST_PORT,
      // Platform and env flags (available everywhere at app start)
      '__DEV__': !isProduction,
      '__PROD__': isProduction,
      '__WEB__': true,
      '__ROKU__': false,
      '__TELEMETRY__': telemetry,
      '__ROKU_RENDER_LOOP_EVENT__': false,
      '__ROKU_RENDER_LOOP_MAIN_THREAD__': false,
      '__PERF_TRACE_CV__': perfTraceCv,
      '__PERF_LOG_CV__': perfLogCv,
      '__REMOTE_DEBUG_CV_RECORDING__': remoteDebugCvRecording,
      '__REMOTE_DEBUG_SCREEN_RECORDING__': remoteDebugScreenRecording,
      '__REMOTE_LOGGING__': remoteLogging,
      '__SCROLL_JANK_TELEMETRY__': scrollJankTelemetry,
    }
  };
});
