import './style.css';
import { addWebGlobals } from '@hs-src/hosanna-bridge-targets/web/sg/sg-global-functions-web';
import { GAME_EXAMPLES, findGameExample } from './hosanna-game-examples';
import { GameLoadingController } from './hosanna-game-examples/menu/GameLoadingController';
import { Hs2dGameMenuController } from './hosanna-game-examples/menu/Hs2dGameMenuController';
import { Hs2dSettingsController } from './hosanna-game-examples/menu/Hs2dSettingsController';
import type { GameExampleContext, GameExampleDefinition } from './hosanna-game-examples/types';
import { bootstrapGameAppConfig, getGameLaunchArgs, type GameBootstrapConfig } from './hosanna-game/assets/web/bootstrapGameAppConfig';
import { GameBitmapCache } from './hosanna-game/assets/GameBitmapCache';
import type { GameDebugState } from './hosanna-game/debug';
import { getCachedGameAssetBundleStates, loadGameAssetBundle } from './hosanna-game/assets/web/asset-bundles';
import { WebGameBitmapLoader } from './hosanna-game/assets/web/WebGameBitmapLoader';
import { GameRuntime } from './hosanna-game/runtime';
import { GameHttpClient } from './hosanna-game/assets/web/GameHttpClient';
import { GameInputAdapterManager, RokuGameInputAdapter } from './hosanna-game/input';
import { WebGamepadInputAdapter } from './hosanna-game/input/web/WebGamepadInputAdapter';
import { WebKeyboardGameInputAdapter } from './hosanna-game/input/web/WebKeyboardGameInputAdapter';
import { Hs2dControlInputManager, PairedControlsInputAdapter } from './hosanna-game/control';
import { BrowserPopupControlServer } from './hosanna-game/control/web/BrowserPopupControlServer';
import { resolveWebInputAdapterProfile } from '@hs-src/hosanna-ui/targets/web/app/web-input-adapter-profile';
import { AudioManager, type GameAudioResource } from './hosanna-game/audio/AudioManager';
import { registerWebGameAudioBundleResources } from './hosanna-game/audio/web/WebGameAudioManager';
import { Hs2dSettingsManager, Hs2dSettingsStore } from './hosanna-game/settings';
import type { GameController } from './hosanna-game/core/types';
import type { GameScreen } from './hosanna-game/core/types';
import { HOSANNA_BLASTER_AUDIO } from './hosanna-game-examples/hosanna-blaster';
import { HOSANARIO_AUDIO } from './hosanna-game-examples/hosanario';
import { HOSANTRIS_AUDIO } from './hosanna-game-examples/hosantris';
import { NATIVE_SHOOT_EM_UP_ASSETS } from './hosanna-game-examples/native-shoot-em-up/NativeShootEmUpAssets';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import type { TimerService } from '@hs-src/hosanna-bridge-core/TimerService';
import { HsPromise } from '@hs-src/hosanna-bridge-core/Promises';
import type { ISGRODeviceInfo, ISGROMessagePort, ISGROTimespan } from '@hs-src/hosanna-bridge-core/brs-api';

type RoFactory = <T = unknown>(objectType: string, ...args: unknown[]) => T;
const SOUND_RIG_AUDIO_ROOT = 'pkg:/asset-bundles/sound-rig/audio/';
const SOUND_RIG_AUDIO = {
  background: `${SOUND_RIG_AUDIO_ROOT}background.mp3`,
  sfx1: `${SOUND_RIG_AUDIO_ROOT}sfx-1.wav`,
  sfx2: `${SOUND_RIG_AUDIO_ROOT}sfx-2.wav`,
  sfx3: `${SOUND_RIG_AUDIO_ROOT}sfx-3.wav`,
  sfx4: `${SOUND_RIG_AUDIO_ROOT}sfx-4.wav`,
  sfx5: `${SOUND_RIG_AUDIO_ROOT}sfx-5.wav`,
  sfx6: `${SOUND_RIG_AUDIO_ROOT}sfx-6.wav`,
  sfx7: `${SOUND_RIG_AUDIO_ROOT}sfx-7.wav`,
  sfx8: `${SOUND_RIG_AUDIO_ROOT}sfx-8.wav`,
  sfx9: `${SOUND_RIG_AUDIO_ROOT}sfx-9.wav`,
  sfx10: `${SOUND_RIG_AUDIO_ROOT}sfx-10.wav`,
};
type BrowserGameScreen = GameScreen & {
  SetMessagePort(port: ISGROMessagePort): void;
  SwapBuffers(): void;
  GetCanvas?(): HTMLCanvasElement;
};
const REMOTE_KEY_TO_BROWSER_KEY: Record<string, string> = {
  Left: 'ArrowLeft',
  Right: 'ArrowRight',
  Up: 'ArrowUp',
  Down: 'ArrowDown',
  Select: 'Enter',
  Back: 'Backspace',
  Play: 'p',
  Rev: ',',
  Fwd: '.',
  InstantReplay: 'InstantReplay',
  Info: '*',
  Options: '*',
  Search: '*',
};

addWebGlobals();
GameBitmapCache.setDefaultLoader(new WebGameBitmapLoader());

startGameRuntime();

function startGameRuntime(): void {
  const root = document.getElementById('hsGameRoot');
  if (!root) {
    throw new Error('Missing #hsGameRoot');
  }

  const launchArgs = getGameLaunchArgs();
  bootstrapGameAppConfig(launchArgs).then((bootstrap) => {
    const appConfig = bootstrap.appConfig;
    const timerService = AppUtils.resolve<TimerService>('timerService');
    const createRoObject = (globalThis as unknown as { CreateObject: RoFactory }).CreateObject;

    // Dev-only bundle-cache refresh. The asset bundle loader treats a cachefs
    // file that exists as fresh (no version/hash compare), so edited source
    // assets under /asset-bundles never surface on reload. In the dev server,
    // drop a bundle's cachefs dir before loading so a plain reload always shows
    // current source art. Opt out with ?bundleCache=keep to exercise the real
    // cached path. Uses the roFileSystem shim only (no browser APIs).
    const refreshBundleCacheInDev =
      import.meta.env.DEV && new URLSearchParams(window.location.search).get('bundleCache') !== 'keep';
    const clearBundleCache = (bundleId: string): void => {
      if (!refreshBundleCacheInDev) {
        return;
      }
      try {
        const fs = createRoObject<{
          Exists(path: string): boolean;
          FindRecurse(dirPath: string, regEx: string): string[];
          Delete(path: string): boolean;
        }>('roFileSystem');
        const dir = `cachefs:/hosanna-assets/${bundleId}`;
        if (!fs.Exists(dir)) {
          return;
        }
        for (const relativePath of fs.FindRecurse(dir, '.*')) {
          fs.Delete(`${dir}/${relativePath}`);
        }
        fs.Delete(dir);
      } catch {
        // Best-effort dev nicety; the loader falls back to its normal path.
      }
    };
    const screen = createRoObject<BrowserGameScreen>('roScreen', 1920, 1080, root);
    const port = createRoObject<ISGROMessagePort>('roMessagePort');
    const timer = createRoObject<ISGROTimespan>('roTimespan');
    screen.SetMessagePort(port);
    const inputManager = new GameInputAdapterManager({
      messagePort: port,
      window,
      navigator,
      now: () => performance.now(),
    });
    registerGameInputAdapters(inputManager, window.location.search);
    const controlServer = new BrowserPopupControlServer({ window, location: window.location });
    const controlManager = new Hs2dControlInputManager({
      server: controlServer,
      host: getGameDeviceIpAddress(createRoObject, window.location.hostname),
      port: Number(window.location.port) || 5180,
      now: () => performance.now(),
    });
    inputManager.registerAdapter(new PairedControlsInputAdapter(controlManager));

    const audioManager = new AudioManager({
      ok: createRoObject<GameAudioResource>('roAudioResource', HOSANARIO_AUDIO.coin, 2),
      menuFocus: createRoObject<GameAudioResource>('roAudioResource', HOSANARIO_AUDIO.land, 2),
      menuClick: createRoObject<GameAudioResource>('roAudioResource', HOSANARIO_AUDIO.coin, 2),
      'hosanna-blaster.bomb': createRoObject<GameAudioResource>('roAudioResource', HOSANNA_BLASTER_AUDIO.bomb, 2),
      'hosanna-blaster.blast': createRoObject<GameAudioResource>('roAudioResource', HOSANNA_BLASTER_AUDIO.blast, 2),
      'hosanna-blaster.powerup': createRoObject<GameAudioResource>('roAudioResource', HOSANNA_BLASTER_AUDIO.powerup, 2),
      'hosanna-blaster.defeat': createRoObject<GameAudioResource>('roAudioResource', HOSANNA_BLASTER_AUDIO.defeat, 2),
      'hosanna-blaster.win': createRoObject<GameAudioResource>('roAudioResource', HOSANNA_BLASTER_AUDIO.win, 2),
      'hosanario.jump': createRoObject<GameAudioResource>('roAudioResource', HOSANARIO_AUDIO.jump, 2),
      'hosanario.land': createRoObject<GameAudioResource>('roAudioResource', HOSANARIO_AUDIO.land, 2),
      'hosanario.stomp': createRoObject<GameAudioResource>('roAudioResource', HOSANARIO_AUDIO.stomp, 2),
      'hosanario.death': createRoObject<GameAudioResource>('roAudioResource', HOSANARIO_AUDIO.death, 2),
      'hosanario.coin': createRoObject<GameAudioResource>('roAudioResource', HOSANARIO_AUDIO.coin, 2),
      'hosanario.win': createRoObject<GameAudioResource>('roAudioResource', HOSANARIO_AUDIO.win, 2),
      'hosanario.checkpoint': createRoObject<GameAudioResource>('roAudioResource', HOSANARIO_AUDIO.checkpoint, 2),
      'hosanario.life-lost': createRoObject<GameAudioResource>('roAudioResource', HOSANARIO_AUDIO.lifeLost, 2),
      'hosanario.game-over': createRoObject<GameAudioResource>('roAudioResource', HOSANARIO_AUDIO.gameOver, 2),
      'hosanario.music': createRoObject<GameAudioResource>('roAudioResource', HOSANARIO_AUDIO.music, 1),
      'hosantris.music': createRoObject<GameAudioResource>('roAudioResource', HOSANTRIS_AUDIO.music, 1),
      'hosantris.move': createRoObject<GameAudioResource>('roAudioResource', HOSANTRIS_AUDIO.move, 2),
      'hosantris.rotate': createRoObject<GameAudioResource>('roAudioResource', HOSANTRIS_AUDIO.rotate, 2),
      'hosantris.lock': createRoObject<GameAudioResource>('roAudioResource', HOSANTRIS_AUDIO.lock, 2),
      'hosantris.clear': createRoObject<GameAudioResource>('roAudioResource', HOSANTRIS_AUDIO.clear, 2),
      'hosantris.down': createRoObject<GameAudioResource>('roAudioResource', HOSANTRIS_AUDIO.down, 2),
      'hosantris.gameOver': createRoObject<GameAudioResource>('roAudioResource', HOSANTRIS_AUDIO.gameOver, 2),
      'rampage-city.punch': createRoObject<GameAudioResource>('roAudioResource', HOSANNA_BLASTER_AUDIO.blast, 2),
      'rampage-city.crumble': createRoObject<GameAudioResource>('roAudioResource', HOSANNA_BLASTER_AUDIO.bomb, 2),
      'rampage-city.eat': createRoObject<GameAudioResource>('roAudioResource', HOSANARIO_AUDIO.coin, 2),
      'rampage-city.hurt': createRoObject<GameAudioResource>('roAudioResource', HOSANNA_BLASTER_AUDIO.defeat, 2),
      'rampage-city.win': createRoObject<GameAudioResource>('roAudioResource', HOSANARIO_AUDIO.win, 2),
      'mini-golf.putt': createRoObject<GameAudioResource>('roAudioResource', HOSANARIO_AUDIO.land, 2),
      'mini-golf.bounce': createRoObject<GameAudioResource>('roAudioResource', HOSANNA_BLASTER_AUDIO.blast, 2),
      'mini-golf.splash': createRoObject<GameAudioResource>('roAudioResource', HOSANNA_BLASTER_AUDIO.defeat, 2),
      'mini-golf.hole': createRoObject<GameAudioResource>('roAudioResource', HOSANARIO_AUDIO.win, 2),
      'mini-golf.coin': createRoObject<GameAudioResource>('roAudioResource', HOSANARIO_AUDIO.coin, 2),
      'mini-golf.powerup': createRoObject<GameAudioResource>('roAudioResource', HOSANNA_BLASTER_AUDIO.powerup, 2),
      'mini-golf.enemy': createRoObject<GameAudioResource>('roAudioResource', HOSANNA_BLASTER_AUDIO.defeat, 2),
      'mini-golf.land': createRoObject<GameAudioResource>('roAudioResource', HOSANARIO_AUDIO.land, 2),
      'pool.shot': createRoObject<GameAudioResource>('roAudioResource', HOSANARIO_AUDIO.land, 2),
      'pool.clack': createRoObject<GameAudioResource>('roAudioResource', HOSANARIO_AUDIO.stomp, 2),
      'pool.cushion': createRoObject<GameAudioResource>('roAudioResource', HOSANNA_BLASTER_AUDIO.blast, 2),
      'pool.pocket': createRoObject<GameAudioResource>('roAudioResource', HOSANARIO_AUDIO.coin, 2),
      'pool.scratch': createRoObject<GameAudioResource>('roAudioResource', HOSANNA_BLASTER_AUDIO.defeat, 2),
      'pool.clear': createRoObject<GameAudioResource>('roAudioResource', HOSANARIO_AUDIO.win, 2),
      'micro-racer.missile': createRoObject<GameAudioResource>('roAudioResource', HOSANNA_BLASTER_AUDIO.blast, 2),
      'micro-racer.hit': createRoObject<GameAudioResource>('roAudioResource', HOSANNA_BLASTER_AUDIO.defeat, 2),
      'micro-racer.bump': createRoObject<GameAudioResource>('roAudioResource', HOSANARIO_AUDIO.land, 2),
      'micro-racer.ramp': createRoObject<GameAudioResource>('roAudioResource', HOSANARIO_AUDIO.jump, 2),
      'micro-racer.lap': createRoObject<GameAudioResource>('roAudioResource', HOSANARIO_AUDIO.win, 2),
      'audio.background': createRoObject<GameAudioResource>('roAudioResource', SOUND_RIG_AUDIO.background, 1),
      'audio.sfx1': createRoObject<GameAudioResource>('roAudioResource', SOUND_RIG_AUDIO.sfx1, 2),
      'audio.sfx2': createRoObject<GameAudioResource>('roAudioResource', SOUND_RIG_AUDIO.sfx2, 2),
      'audio.sfx3': createRoObject<GameAudioResource>('roAudioResource', SOUND_RIG_AUDIO.sfx3, 2),
      'audio.sfx4': createRoObject<GameAudioResource>('roAudioResource', SOUND_RIG_AUDIO.sfx4, 2),
      'audio.sfx5': createRoObject<GameAudioResource>('roAudioResource', SOUND_RIG_AUDIO.sfx5, 2),
      'audio.sfx6': createRoObject<GameAudioResource>('roAudioResource', SOUND_RIG_AUDIO.sfx6, 2),
      'audio.sfx7': createRoObject<GameAudioResource>('roAudioResource', SOUND_RIG_AUDIO.sfx7, 2),
      'audio.sfx8': createRoObject<GameAudioResource>('roAudioResource', SOUND_RIG_AUDIO.sfx8, 2),
      'audio.sfx9': createRoObject<GameAudioResource>('roAudioResource', SOUND_RIG_AUDIO.sfx9, 2),
      'audio.sfx10': createRoObject<GameAudioResource>('roAudioResource', SOUND_RIG_AUDIO.sfx10, 2),
      [NATIVE_SHOOT_EM_UP_ASSETS.hitSoundKey]: createRoObject<GameAudioResource>('roAudioResource', NATIVE_SHOOT_EM_UP_ASSETS.hit, 2),
      [NATIVE_SHOOT_EM_UP_ASSETS.explosionSoundKey]: createRoObject<GameAudioResource>('roAudioResource', NATIVE_SHOOT_EM_UP_ASSETS.explosion, 2),
    });

    const runtime = new GameRuntime({ screen, inputManager, timerService, audioManager });
    const settingsManager = new Hs2dSettingsManager({
      store: new Hs2dSettingsStore(),
      audioManager,
      onFpsChanged: (fps) => runtime.setTargetFps(fps),
      onRestartRequested: () => restartCurrentRoute(),
    });

    const launchState = {
      token: 0,
    };
    const runtimeState: {
      route: GameDebugState['route'];
      currentGame?: GameExampleDefinition;
      unknownGameId?: string;
      activeGameAppConfigPath?: string;
      menuPageIndex: number;
    } = {
      route: 'menu',
      menuPageIndex: 0,
    };
    const context: GameExampleContext = {
      screenWidth: screen.GetWidth?.() ?? 1920,
      screenHeight: screen.GetHeight?.() ?? 1080,
      targetProfile: launchArgs.targetProfile ?? 'web',
      appConfig,
      appConfigPath: bootstrap.appConfigPath,
      activeGameAppConfigPath: runtimeState.activeGameAppConfigPath,
      assetBundles: [],
      audioManager,
      controlManager,
      settings: settingsManager.settings,
      updateSetting: (key: string, value: unknown) => settingsManager.set(key, value),
      menuPageIndex: runtimeState.menuPageIndex,
      setMenuPageIndex: (pageIndex) => {
        runtimeState.menuPageIndex = pageIndex;
        context.menuPageIndex = pageIndex;
      },
      navigateToGame: (id) => openGame(id),
      navigateToMenu: (message) => openMenu(message),
      navigateToSettings: () => openSettings(),
    };

    const refreshAssetBundleState = (): void => {
      context.assetBundles = getCachedGameAssetBundleStates();
      context.activeGameAppConfigPath = runtimeState.activeGameAppConfigPath;
      registerWebGameAudioBundleResources(context.assetBundles, audioManager, createRoObject);
    };

    const loadGameBootstrap = (definition: GameExampleDefinition): HsPromise<void> => {
      let chain = HsPromise.resolve<void>(undefined);
      if (definition.appConfig) {
        runtimeState.activeGameAppConfigPath = definition.appConfig;
        context.activeGameAppConfigPath = runtimeState.activeGameAppConfigPath;
        chain = chain.then(() => mergeGameAppConfig(appConfig, definition.appConfig!));
      }
      if (definition.assetBundleId) {
        chain = chain.then(() => {
          clearBundleCache(definition.assetBundleId!);
          return loadGameAssetBundle(definition.assetBundleId!);
        })
          .then(() => {
            refreshAssetBundleState();
          });
      }
      return chain;
    };

    const openGame = (id: string): void => {
      const definition = findGameExample(id);
      if (!definition) {
        openMenu(`Unknown game: ${id}`);
        runtimeState.unknownGameId = id;
        return;
      }

      launchState.token += 1;
      audioManager.clear();
      const currentLaunchToken = launchState.token;
      runtimeState.route = 'game';
      runtimeState.currentGame = definition;
      runtimeState.unknownGameId = undefined;
      runtime.setController(new GameLoadingController(definition, context));
      loadGameBootstrap(definition).then(() => {
        if (currentLaunchToken !== launchState.token || runtimeState.route !== 'game' || runtimeState.currentGame?.id !== definition.id) {
          return;
        }
        const controller = definition.createController(context);
        runtime.setController(controller);
        if (shouldPlayDefaultMusic(controller)) {
          playDefaultGameMusic(audioManager, definition.assetBundleId ?? definition.id);
        }
      }).catch((error) => {
        if (currentLaunchToken !== launchState.token || runtimeState.route !== 'game' || runtimeState.currentGame?.id !== definition.id) {
          return;
        }
        openMenu(`Failed to load ${definition.label}: ${error instanceof Error ? error.message : String(error)}`);
      });
    };

    const openMenu = (message?: string): void => {
      launchState.token += 1;
      runtimeState.route = 'menu';
      runtimeState.currentGame = undefined;
      runtimeState.activeGameAppConfigPath = undefined;
      context.activeGameAppConfigPath = undefined;
      audioManager.clear();
      runtime.setController(new Hs2dGameMenuController(GAME_EXAMPLES, context, message));
    };

    const openSettings = (): void => {
      launchState.token += 1;
      runtimeState.route = 'settings';
      runtimeState.currentGame = undefined;
      runtimeState.activeGameAppConfigPath = undefined;
      context.activeGameAppConfigPath = undefined;
      audioManager.stopMusic();
      runtime.setController(new Hs2dSettingsController(context, settingsManager));
    };

    const restartCurrentRoute = (): void => {
      if (runtimeState.route === 'game' && runtimeState.currentGame) {
        openGame(runtimeState.currentGame.id);
        return;
      }
      if (runtimeState.route === 'settings') {
        openSettings();
        return;
      }
      openMenu();
    };

    clearBundleCache('core');
    loadGameAssetBundle('core').then(() => {
      refreshAssetBundleState();
      openMenu(launchArgs.game ? `Loading ${launchArgs.game}...` : undefined);

      if (launchArgs.game) {
        openGame(launchArgs.game);
      }
      return undefined;
    });

    const getDebugState = (): GameDebugState => ({
      runtime: 'hosanna-game',
      route: runtimeState.route,
      currentGameId: runtimeState.currentGame?.id,
      currentGameLabel: runtimeState.currentGame?.label,
      unknownGameId: runtimeState.unknownGameId,
      screen: {
        width: context.screenWidth,
        height: context.screenHeight,
      },
      appConfig: {
        path: bootstrap.appConfigPath,
        gamePath: runtimeState.activeGameAppConfigPath,
      },
      assetBundles: getCachedGameAssetBundleStates(),
      performance: runtime.getPerformanceStats(),
      hosanna2d: runtime.getController()?.getHs2dDebugSnapshot?.(),
      controllerPairing: controlManager.getPairingState(),
      availableGames: GAME_EXAMPLES.map(({ id, label, description, assetBundleId, appConfig }) => ({
        id,
        label,
        description,
        assetBundleId,
        appConfig,
      })),
      capturedAt: Date.now(),
    });

    const debugClient = createGameDebugClient(bootstrap.buildConfig, getDebugState, screen, controlManager, controlServer);
    Object.assign(window, {
      __HS_GAME_DEBUG__: {
        audioManager,
        runtime,
        getController: () => runtime.getController(),
        getDebugState,
        debugClient,
      },
    });

    startWebGameRuntime(runtime, timer);

  }).catch((error) => {
    console.error('[hosanna-game] failed to start runtime', error);
  });
}

function getGameDeviceIpAddress(createRoObject: RoFactory, fallbackHost: string): string {
  try {
    const deviceInfo = createRoObject<ISGRODeviceInfo>('roDeviceInfo');
    const ip = getDeviceInfoIpAddress(deviceInfo.GetIPAddrs() as Record<string, string | undefined>);
    if (ip !== '') return ip;
  } catch (_error) {
    return fallbackHost;
  }
  return fallbackHost;
}

function getDeviceInfoIpAddress(addrs: Record<string, string | undefined> | undefined): string {
  if (!addrs) return '';
  const adapterNames = ['eth0', 'eth1', 'wlan0', 'wlan1', 'en0', 'en1', 'cellular0', 'pdp_ip0', 'rmnet_data0'];
  for (let i = 0; i < adapterNames.length; i++) {
    const ip = addrs[adapterNames[i]];
    if (isUsableDeviceIpAddress(ip)) return ip;
  }
  const fallback = Object.values(addrs).find(isUsableDeviceIpAddress);
  if (fallback !== undefined) return fallback;
  return '';
}

function isUsableDeviceIpAddress(ip: string | undefined): ip is string {
  if (ip === undefined) return false;
  const value = ip.trim();
  if (value === '' || value === '0.0.0.0' || value === '::' || value === '::1') return false;
  if (value.startsWith('127.') || value.startsWith('169.254.') || value.toLowerCase().startsWith('fe80')) return false;
  return true;
}

function playDefaultGameMusic(audioManager: AudioManager, bundleId: string): void {
  if (audioManager.playMusic(`${bundleId}.music`, 0.22)) {
    return;
  }
  audioManager.playMusic(`${bundleId}.audio.music`, 0.22);
}

function shouldPlayDefaultMusic(controller: GameController): boolean {
  if (controller.shouldPlayDefaultMusic) {
    return controller.shouldPlayDefaultMusic();
  }
  return true;
}

function startWebGameRuntime(runtime: GameRuntime, timer: ISGROTimespan): void {
  timer.Mark();
  requestAnimationFrame(() => hs_game_run_web_frame(runtime, timer));
}

function hs_game_run_web_frame(runtime: GameRuntime, timer: ISGROTimespan): void {
  const deltaMs = timer.TotalMilliseconds();
  timer.Mark();
  runtime.tick(deltaMs);
  requestAnimationFrame(() => hs_game_run_web_frame(runtime, timer));
}

function registerGameInputAdapters(inputManager: GameInputAdapterManager, search: string): void {
  const adapterProfile = resolveWebInputAdapterProfile(search);
  if (adapterProfile.isRokuEmulationEnabled || adapterProfile.isKeyboardRokuEnabled) {
    inputManager.registerAdapter(new RokuGameInputAdapter());
  }
  if (adapterProfile.isWebKeyboardEnabled) {
    inputManager.registerAdapter(new WebKeyboardGameInputAdapter());
  }
  if (!adapterProfile.enabledAdapters || adapterProfile.enabledAdapters.includes('gamepad')) {
    inputManager.registerAdapter(new WebGamepadInputAdapter());
  }
  if (adapterProfile.enabledAdapters) {
    console.info(`Game input adapters filtered by ?adapters= param: [${adapterProfile.enabledAdapters.join(', ')}]`);
  }
}

function mergeGameAppConfig(
  appConfig: GameBootstrapConfig['appConfig'],
  path: string
): HsPromise<void> {
  return new GameHttpClient().getJson<Record<string, Record<string, unknown>>>(path).then((gameConfig) => {
    Object.entries(gameConfig).forEach(([key, value]) => {
      appConfig.set(key, value, true);
    });
    const currentConfig = (globalThis as unknown as { __HS_GAME_APP_CONFIG__?: Record<string, unknown> }).__HS_GAME_APP_CONFIG__ ?? {};
    (globalThis as unknown as { __HS_GAME_APP_CONFIG__?: Record<string, unknown> }).__HS_GAME_APP_CONFIG__ = {
      ...currentConfig,
      gameConfig,
    };
  });
}

function createGameDebugClient(
  buildConfig: GameBootstrapConfig['buildConfig'],
  getState: () => GameDebugState,
  screen: BrowserGameScreen,
  controlManager: Hs2dControlInputManager,
  controlServer: BrowserPopupControlServer
): { getIsConnected(): boolean } | undefined {
  if (!buildConfig?.remoteDebug?.isEnabled) return undefined;
  const host = buildConfig.remoteDebug.host ?? 'localhost';
  const port = buildConfig.remoteDebug.webAppServerPort ?? 59151;
  const wsClient = (globalThis as unknown as { CreateObject: RoFactory }).CreateObject('roSGNode', 'WebSocketClient') as {
    observeFieldScoped(field: string, callback: (event: { getData(): unknown }) => void): void;
    protocols: string[];
    headers: string[];
    log_level: string;
    open: string;
    send: string[];
  };
  const connectionState = { isConnected: false };
  wsClient.observeFieldScoped('on_open', () => {
    connectionState.isConnected = true;
    sendGameDebugWireMessage(wsClient, 'RokuConnected', {
      appId: 'hosanna-game',
      appName: 'Hosanna Game',
      assignedPort: port,
      timestamp: new Date().toISOString(),
    });
  });
  wsClient.observeFieldScoped('on_close', () => {
    connectionState.isConnected = false;
  });
  wsClient.observeFieldScoped('on_message', (event) => {
    handleGameDebugWireMessage(
      wsClient,
      event.getData(),
      getState,
      () => screen.GetCanvas?.()?.toDataURL?.('image/png'),
      dispatchGameBrowserKey,
      controlManager,
      controlServer
    );
  });
  wsClient.observeFieldScoped('on_error', (event) => {
    console.warn('[hosanna-game] remote debug websocket error', event.getData());
  });
  wsClient.protocols = [];
  wsClient.headers = [];
  wsClient.log_level = 'INFO';
  wsClient.open = `ws://${host}:${port}`;
  return {
    getIsConnected: () => connectionState.isConnected,
  };
}

// Number() returns NaN on bad input, which is dangerous on Roku — clamp to a
// fallback (debug wire payloads are untyped).
function toSafeNumber(value: unknown, fallback: number): number {
  // eslint-disable-next-line @hosanna-eslint/no-unsafe-number-parsing -- NaN is validated on the next line
  const parsed = Number(value);
  return isNaN(parsed) ? fallback : parsed;
}

function toSafeOptionalNumber(value: unknown): number | undefined {
  // eslint-disable-next-line @hosanna-eslint/no-unsafe-number-parsing -- NaN is validated on the next line
  const parsed = Number(value);
  return isNaN(parsed) ? undefined : parsed;
}

function handleGameDebugWireMessage(
  wsClient: { send: string[] },
  eventData: unknown,
  getState: () => GameDebugState,
  captureScreenshot: () => string | undefined,
  dispatchKey: (message: string | object | undefined) => void,
  controlManager: Hs2dControlInputManager,
  controlServer: BrowserPopupControlServer
): void {
  const command = parseGameDebugWireCommand(eventData);
  if (!command) return;
  if (command.command === 'GetGameDebugState' || command.command === 'GetDebugContext' || command.command === 'GetAppStructure') {
    sendGameDebugWireMessage(wsClient, command.command, getState(), command.id);
    return;
  }
  if (command.command === 'CaptureScreenshot') {
    sendGameDebugWireMessage(wsClient, command.command, { data: captureScreenshot() }, command.id);
    return;
  }
  if (command.command === 'SendKeyEvent' || command.command === 'SimulateKeyEvent') {
    dispatchKey(command.message);
    sendGameDebugWireMessage(wsClient, command.command, { success: true }, command.id);
    return;
  }
  if (command.command === 'GetGameControllerPairingState') {
    sendGameDebugWireMessage(wsClient, command.command, controlManager.getPairingState(), command.id);
    return;
  }
  if (command.command === 'OpenGameControllerPopup') {
    const payload = typeof command.message === 'string' ? parseGameDebugMessage(command.message) : command.message;
    const count = typeof payload === 'object' && payload && 'count' in payload ? toSafeNumber((payload as { count?: unknown }).count, 1) : 1;
    const playerIndex = typeof payload === 'object' && payload && 'playerIndex' in payload ? toSafeOptionalNumber((payload as { playerIndex?: unknown }).playerIndex) : undefined;
    const opened = controlServer.openControllerPopups({ count, playerIndex });
    sendGameDebugWireMessage(wsClient, command.command, { success: true, opened, state: controlManager.getPairingState() }, command.id);
    return;
  }
  if (command.command === 'CloseGameControllerPopup') {
    controlServer.closePopups();
    sendGameDebugWireMessage(wsClient, command.command, { success: true }, command.id);
    return;
  }
  if (command.command === 'SendGameControllerInput') {
    const payload = typeof command.message === 'string' ? parseGameDebugMessage(command.message) : command.message;
    const playerIndex = typeof payload === 'object' && payload && 'playerIndex' in payload ? toSafeNumber((payload as { playerIndex?: unknown }).playerIndex, 0) : 0;
    const control = typeof payload === 'object' && payload && 'control' in payload ? String((payload as { control?: unknown }).control) : 'a';
    const phase = typeof payload === 'object' && payload && 'phase' in payload ? String((payload as { phase?: unknown }).phase) : 'press';
    const x = typeof payload === 'object' && payload && 'x' in payload ? toSafeNumber((payload as { x?: unknown }).x, 0) : 0;
    const y = typeof payload === 'object' && payload && 'y' in payload ? toSafeNumber((payload as { y?: unknown }).y, 0) : 0;
    controlServer.sendControllerInput(playerIndex, control, phase === 'held' || phase === 'release' || phase === 'axis' ? phase : 'press', x, y);
    sendGameDebugWireMessage(wsClient, command.command, { success: true }, command.id);
    return;
  }
  if (command.command === 'ResetGameControllerPairings') {
    controlManager.resetPairings();
    sendGameDebugWireMessage(wsClient, command.command, { success: true, state: controlManager.getPairingState() }, command.id);
    return;
  }
  sendGameDebugWireMessage(wsClient, 'SetError', {
    message: `hosanna-game does not support debug command: ${command.command}`,
  }, command.id);
}

function parseGameDebugWireCommand(eventData: unknown): { id?: string; command: string; message?: string | object } | undefined {
  const data = eventData as { id?: string; command?: string; message?: string | object } | undefined;
  if (!data) return undefined;
  if (data.command) {
    return data as { id?: string; command: string; message?: string | object };
  }
  if (typeof data.message !== 'string') return undefined;
  try {
    return JSON.parse(data.message) as { id?: string; command: string; message?: string | object };
  } catch {
    return undefined;
  }
}

function sendGameDebugWireMessage(wsClient: { send: string[] }, command: string, data: unknown, id?: string): void {
  wsClient.send = [JSON.stringify({
    id,
    command,
    message: JSON.stringify(data),
  })];
}

function dispatchGameBrowserKey(message: string | object | undefined): void {
  const payload = typeof message === 'string' ? parseGameDebugMessage(message) : message;
  const key = typeof payload === 'object' && payload && 'key' in payload
    ? String((payload as { key?: unknown }).key)
    : 'Enter';
  const pressed = typeof payload === 'object' && payload && 'pressed' in payload
    ? Boolean((payload as { pressed?: unknown }).pressed)
    : true;
  const browserKey = REMOTE_KEY_TO_BROWSER_KEY[key] ?? key;
  window.dispatchEvent(new KeyboardEvent(pressed ? 'keydown' : 'keyup', {
    key: browserKey,
    bubbles: true,
    cancelable: true,
  }));
}

function parseGameDebugMessage(message: string): object | undefined {
  try {
    return JSON.parse(message) as object;
  } catch {
    return undefined;
  }
}
