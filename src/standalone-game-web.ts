import './style.css';
import { addWebGlobals } from '@hs-src/hosanna-bridge-targets/web/sg/sg-global-functions-web';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import type { TimerService } from '@hs-src/hosanna-bridge-core/TimerService';
import { HsPromise } from '@hs-src/hosanna-bridge-core/Promises';
import { bootstrapGameAppConfig, getGameLaunchArgs, type GameBootstrapConfig } from '@hs-src/hosanna-game/assets/web/bootstrapGameAppConfig';
import { getCachedGameAssetBundleStates, loadGameAssetBundle } from '@hs-src/hosanna-game/assets/web/asset-bundles';
import { GameHttpClient } from '@hs-src/hosanna-game/assets/web/GameHttpClient';
import { GameBitmapCache } from '@hs-src/hosanna-game/assets/GameBitmapCache';
import { WebGameBitmapLoader } from '@hs-src/hosanna-game/assets/web/WebGameBitmapLoader';
import { AudioManager } from '@hs-src/hosanna-game/audio/AudioManager';
import { registerWebGameAudioBundleResources } from '@hs-src/hosanna-game/audio/web/WebGameAudioManager';
import { Hs2dControlInputManager, PairedControlsInputAdapter } from '@hs-src/hosanna-game/control';
import { BrowserPopupControlServer } from '@hs-src/hosanna-game/control/web/BrowserPopupControlServer';
import { createGameFont } from '@hs-src/hosanna-game/core/GameFont';
import type { GameController, GameScreen } from '@hs-src/hosanna-game/core/types';
import { GameInputAdapterManager, RokuGameInputAdapter } from '@hs-src/hosanna-game/input';
import { WebGamepadInputAdapter } from '@hs-src/hosanna-game/input/web/WebGamepadInputAdapter';
import { WebKeyboardGameInputAdapter } from '@hs-src/hosanna-game/input/web/WebKeyboardGameInputAdapter';
import { GameRuntime } from '@hs-src/hosanna-game/runtime/GameRuntime';
import { Hs2dSettingsManager, Hs2dSettingsStore } from '@hs-src/hosanna-game/settings';
import { resolveWebInputAdapterProfile } from '@hs-src/hosanna-ui/targets/web/app/web-input-adapter-profile';
import { ExampleGamesController } from './hosanna-game-examples/ExampleGamesController';
import { GAME_EXAMPLES } from './hosanna-game-examples/registry';
import type { GameExampleAssetBundleState, GameExampleContext } from './hosanna-game-examples/types';
import type { ISGROMessagePort, ISGROTimespan } from '@hs-src/hosanna-bridge-core/brs-api';

type RoFactory = <T = unknown>(objectType: string, ...args: unknown[]) => T;
type BrowserGameScreen = GameScreen & { SetMessagePort(port: ISGROMessagePort): void; SwapBuffers(): void };

class StandaloneLoadingController implements GameController {
  private readonly font = createGameFont(28, true);

  constructor(private readonly message: string, private readonly context: GameExampleContext) {}

  update(_deltaMs: number, inputs: import('@hs-src/hosanna-game/core/GameInput').GameInput[]): void {
    for (let i = 0; i < inputs.length; i++) {
      if (!inputs[i].release && inputs[i].isButton('back')) this.context.navigateToMenu();
    }
  }

  render(screen: GameScreen): void {
    screen.Clear(0x07111fff);
    screen.DrawText(this.message, Math.floor(this.context.screenWidth * 0.5 - this.message.length * 8), Math.floor(this.context.screenHeight * 0.5), 0xffffffff, this.font);
  }

  dispose(): void {}
}

addWebGlobals();
GameBitmapCache.setDefaultLoader(new WebGameBitmapLoader());
startStandaloneGame();

function startStandaloneGame(): void {
  const root = document.getElementById('hsGameRoot');
  if (!root) throw new Error('Missing #hsGameRoot');
  const launchArgs = getGameLaunchArgs();
  bootstrapGameAppConfig(launchArgs).then((bootstrap) => {
    const createRoObject = (globalThis as unknown as { CreateObject: RoFactory }).CreateObject;
    const screen = createRoObject<BrowserGameScreen>('roScreen', 1920, 1080, root);
    const port = createRoObject<ISGROMessagePort>('roMessagePort');
    const timer = createRoObject<ISGROTimespan>('roTimespan');
    screen.SetMessagePort(port);
    const inputManager = new GameInputAdapterManager({ messagePort: port, window, navigator, now: () => performance.now() });
    registerInputAdapters(inputManager, window.location.search);
    const controlServer = new BrowserPopupControlServer({ window, location: window.location });
    const controlManager = new Hs2dControlInputManager({
      server: controlServer,
      host: window.location.hostname,
      port: Number(window.location.port) || 5180,
      now: () => performance.now(),
    });
    inputManager.registerAdapter(new PairedControlsInputAdapter(controlManager));
    const audioManager = new AudioManager({}, { nowMs: () => performance.now() });
    const runtime = new GameRuntime({ screen, inputManager, timerService: AppUtils.resolve<TimerService>('timerService'), audioManager });
    const settingsManager = new Hs2dSettingsManager({
      store: new Hs2dSettingsStore(),
      audioManager,
      onFpsChanged: (fps) => runtime.setTargetFps(fps),
    });
    const games = new ExampleGamesController({
      runtime,
      screenSize: { width: screen.GetWidth?.() ?? 1920, height: screen.GetHeight?.() ?? 1080 },
      targetProfile: launchArgs.targetProfile ?? 'web',
      loadAssetBundles: (activeBundleId) => loadStandaloneBundles(activeBundleId),
      audioManager,
      registerAudioResources: (bundles, manager) => registerWebGameAudioBundleResources(bundles, manager, createRoObject),
      settingsManager,
      createLoadingController: (message, context) => new StandaloneLoadingController(message, context),
      appConfig: bootstrap.appConfig,
      appConfigPath: bootstrap.appConfigPath,
      mergeAppConfig: (path) => mergeGameAppConfig(bootstrap.appConfig, path),
      standaloneGameId: GAME_EXAMPLES[0].id,
      onExitRequested: () => undefined,
    });
    runtime.setInputHandler((_deltaMs, inputs) => games.handleRuntimeInputs(inputs));
    games.start(GAME_EXAMPLES[0].id);
    timer.Mark();
    requestAnimationFrame(() => runFrame(runtime, timer));
  }).catch((error) => console.error('[standalone-game] failed to start', error));
}

function loadStandaloneBundles(activeBundleId: string): HsPromise<GameExampleAssetBundleState[]> {
  let chain = loadGameAssetBundle('core').then(() => undefined);
  if (activeBundleId !== '' && activeBundleId !== 'core') {
    chain = chain.then(() => loadGameAssetBundle(activeBundleId)).then(() => undefined);
  }
  return chain.then(() => getCachedGameAssetBundleStates() as unknown as GameExampleAssetBundleState[]);
}

function mergeGameAppConfig(appConfig: GameBootstrapConfig['appConfig'], path: string): HsPromise<void> {
  return new GameHttpClient().getJson<Record<string, Record<string, unknown>>>(path).then((gameConfig) => {
    for (const key of Object.keys(gameConfig)) appConfig.set(key, gameConfig[key], true);
  });
}

function runFrame(runtime: GameRuntime, timer: ISGROTimespan): void {
  const deltaMs = timer.TotalMilliseconds();
  timer.Mark();
  runtime.tick(deltaMs);
  requestAnimationFrame(() => runFrame(runtime, timer));
}

function registerInputAdapters(inputManager: GameInputAdapterManager, search: string): void {
  const profile = resolveWebInputAdapterProfile(search);
  if (profile.isRokuEmulationEnabled || profile.isKeyboardRokuEnabled) inputManager.registerAdapter(new RokuGameInputAdapter());
  if (profile.isWebKeyboardEnabled) inputManager.registerAdapter(new WebKeyboardGameInputAdapter());
  if (!profile.enabledAdapters || profile.enabledAdapters.includes('gamepad')) inputManager.registerAdapter(new WebGamepadInputAdapter());
}
