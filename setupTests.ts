/* eslint-disable @typescript-eslint/no-explicit-any */
import { JSDOM } from 'jsdom';
import { vi } from 'vitest';

const dashjsMock = vi.hoisted(() => {
  const events = {
    ERROR: 'ERROR',
    MANIFEST_LOADED: 'MANIFEST_LOADED',
    PROTECTION_CREATED: 'PROTECTION_CREATED',
    KEY_SESSION_CREATED: 'KEY_SESSION_CREATED',
    KEY_SESSION_UPDATED: 'KEY_SESSION_UPDATED',
    LICENSE_REQUEST_COMPLETE: 'LICENSE_REQUEST_COMPLETE',
  };
  const createPlayer = () => ({
    attachSource: vi.fn(),
    attachView: vi.fn(),
    destroy: vi.fn(),
    getCurrentTrackFor: vi.fn(),
    getTracksFor: vi.fn(() => []),
    initialize: vi.fn(),
    off: vi.fn(),
    on: vi.fn(),
    reset: vi.fn(),
    setConfig: vi.fn(),
    setCurrentTrack: vi.fn(),
    setProtectionData: vi.fn(),
    updateSettings: vi.fn(),
  });
  return {
    MediaPlayer: Object.assign(() => ({ create: createPlayer, events }), { events }),
    ProtectionEvents: events,
  };
});

vi.mock('dashjs', () => ({
  ...dashjsMock,
  default: dashjsMock,
}));

// Shim global dashjs object.
(globalThis as any).dashjs = dashjsMock;

// CRITICAL: Pre-emptively mock platform-only modules that may be imported transitively
// These do not exist in the web test environment and must be mocked BEFORE any imports execute
vi.mock('@hs-platform/PlatformTaskAppInitializer', () => ({
  PlatformTaskAppInitializer: {},
  default: {}
}));
vi.mock('@hs-platform/PlatformAppInitializer', () => ({ default: {} }));

const { window } = new JSDOM('', { pretendToBeVisual: true });

// Mock the canvas element
window.HTMLCanvasElement.prototype.getContext = function () {
  return {
    font: '',
    measureText: (text: string) => ({
      width: text.length * 10, // Simple mock implementation
      fontBoundingBoxAscent: 10,
      fontBoundingBoxDescent: 2,
    }),
  };
};

// Provide minimal globals expected by some tests/utilities
(global as any).window = window as any;
(global as any).document = window.document;
// Safe default for confirm in JSDOM; specific tests can override per-case
if (!(global as any).confirm) {
  (global as any).confirm = vi.fn().mockReturnValue(true);
}

// Define platform constants for tests (default to web unless platform-specific test)
// Note: Vite define also injects __DEV__, __PROD__, __WEB__, etc. at build time.
// These runtime assignments support code that reads from globalThis.
(global as any).__WEB__ = true;
(global as any).__ROKU__ = false;
(global as any).__DEV__ = true;
(global as any).__PROD__ = false;
(global as any).__REMOTE_DEBUG_CV_RECORDING__ = true;
(global as any).__REMOTE_DEBUG_SCREEN_RECORDING__ = true;
(global as any).__SCROLL_JANK_TELEMETRY__ = false;
(globalThis as any).__WEB__ = true;
(globalThis as any).__ROKU__ = false;
(globalThis as any).__DEV__ = true;
(globalThis as any).__PROD__ = false;
(globalThis as any).__REMOTE_DEBUG_CV_RECORDING__ = true;
(globalThis as any).__REMOTE_DEBUG_SCREEN_RECORDING__ = true;
(globalThis as any).__SCROLL_JANK_TELEMETRY__ = false;

let testGlobalAA: Record<string, any> = {
  __hs_container: {},
  __hs_pre_init_commands: [],
};

(globalThis as any).GetGlobalAA = () => {
  if (!testGlobalAA.__hs_container) {
    testGlobalAA.__hs_container = {};
  }
  if (!testGlobalAA.__hs_pre_init_commands) {
    testGlobalAA.__hs_pre_init_commands = [];
  }
  return testGlobalAA;
};

(globalThis as any).SetGlobalAA = (aa: Record<string, any>) => {
  if (!aa.__hs_container) {
    aa.__hs_container = {};
  }
  if (!aa.__hs_pre_init_commands) {
    aa.__hs_pre_init_commands = [];
  }
  testGlobalAA = aa;
};

// hs_native_roku is a transpiler intrinsic: on Roku the string body executes as
// BrightScript; on web/tests it is a no-op and the TypeScript fallback after the
// block runs instead.
(globalThis as { hs_native_roku?: (body: string) => void }).hs_native_roku = () => {};
