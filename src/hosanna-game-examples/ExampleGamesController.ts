import { HsPromise } from '@hs-src/hosanna-bridge-core/Promises';
import type { AudioManager } from '@hs-src/hosanna-game/audio/AudioManager';
import type { GameInput } from '@hs-src/hosanna-game/core/GameInput';
import type { GameController } from '@hs-src/hosanna-game/core/types';
import type { GameRuntime } from '@hs-src/hosanna-game/runtime/GameRuntime';
import type { Hs2dSettingsManager } from '@hs-src/hosanna-game/settings/Hs2dSettingsManager';
import { GAME_EXAMPLES, findGameExample } from './registry';
import { Hs2dExamplesGame, Hs2dExamplesMenuScene, Hs2dExamplesSettingsScene } from './menu';
import type { GameExampleAppConfig, GameExampleAssetBundleState, GameExampleContext, GameExampleDefinition } from './types';

export interface ExampleGamesControllerOptions {
  runtime: GameRuntime;
  screenSize: { width: number; height: number };
  targetProfile: string;
  loadAssetBundles: (activeBundleId: string) => HsPromise<GameExampleAssetBundleState[]>;
  audioManager: AudioManager;
  registerAudioResources: (assetBundles: GameExampleAssetBundleState[], audioManager: AudioManager) => void;
  settingsManager: Hs2dSettingsManager;
  createLoadingController: (message: string, context: GameExampleContext) => GameController;
  onExitRequested?: () => void;
  /** Product games reopen this game's landing page instead of a catalogue. */
  standaloneGameId?: string;
  appConfig?: GameExampleAppConfig;
  appConfigPath?: string;
  mergeAppConfig?: (path: string) => HsPromise<void>;
}

export interface ExampleGamesDebugState {
  route: 'menu' | 'game' | 'settings';
  currentGameId?: string;
  currentGameLabel?: string;
  unknownGameId?: string;
  activeGameAppConfigPath?: string;
  assetBundles: GameExampleAssetBundleState[];
  availableGames: Array<{
    id: string;
    label: string;
    description: string;
    assetBundleId?: string;
    appConfig?: string;
  }>;
}

interface ExampleGamesRuntimeState {
  route: 'menu' | 'game' | 'settings';
  currentGame?: GameExampleDefinition;
  unknownGameId?: string;
  activeGameAppConfigPath?: string;
  menuPageIndex: number;
}

export class ExampleGamesController {
  private readonly contextRef: { current?: GameExampleContext } = {};
  private readonly launchState = { token: 0 };
  private readonly runtimeState: ExampleGamesRuntimeState = {
    route: 'menu',
    menuPageIndex: 0,
  };

  constructor(private readonly options: ExampleGamesControllerOptions) {
    this.contextRef.current = this.createContext('', []);
    this.options.runtime.setAudioManager(this.options.audioManager);
    this.options.settingsManager.setAudioManager(this.options.audioManager);
    this.options.settingsManager.setCallbacks({
      onRestartRequested: () => this.restartCurrentRoute(),
    });
  }

  start(initialGameId = ''): void {
    const gameId = initialGameId !== '' ? initialGameId : (this.options.standaloneGameId ?? '');
    if (gameId !== '') {
      this.openGame(gameId);
      return;
    }
    this.openMenu();
  }

  handleRuntimeInputs(inputs: GameInput[]): boolean {
    for (const input of inputs) {
      if (input.button === 'back' && !input.release) {
        if (this.runtimeState.route === 'game') {
          this.openMenu();
        } else if (this.options.onExitRequested) {
          this.options.onExitRequested();
        }
        return true;
      }
    }
    return false;
  }

  openMenu(message?: string): void {
    if (this.options.standaloneGameId) {
      this.openGame(this.options.standaloneGameId);
      return;
    }
    this.launchState.token += 1;
    this.clearContextAudio();
    this.closeGame();
    const loadingContext = this.contextRef.current ?? this.createContext('', []);
    if (message) {
      this.options.runtime.setController(this.options.createLoadingController(message, loadingContext));
    } else {
      this.options.runtime.setController(this.options.createLoadingController('Loading Hosanna Games...', loadingContext));
    }
    this.options.loadAssetBundles('')
      .then((assetBundles) => {
        const context = this.createContext('', assetBundles);
        this.contextRef.current = context;
        this.options.runtime.setController(new Hs2dExamplesGame(new Hs2dExamplesMenuScene(GAME_EXAMPLES, context, message)));
        return assetBundles;
      })
      .catch((reason) => {
        // Log the REAL failure — this catch also receives exceptions thrown while
        // constructing the menu scene (e.g. missing key art), not just bundle errors.
        console.error('[examples] menu load failed: ' + describeExamplesError(reason));
        this.options.runtime.setController(this.options.createLoadingController('Failed to load game menu assets', loadingContext));
        return reason;
      });
  }

  openGame(id: string): void {
    const definition = findGameExample(id);
    if (!definition) {
      this.runtimeState.unknownGameId = id;
      this.openMenu('Unknown game: ' + id);
      return;
    }

    this.launchState.token += 1;
    const currentLaunchToken = this.launchState.token;
    this.clearContextAudio();
    this.closeGame();
    this.runtimeState.route = 'game';
    this.runtimeState.currentGame = definition;
    this.runtimeState.unknownGameId = undefined;
    this.runtimeState.activeGameAppConfigPath = definition.appConfig;

    const loadingContext = this.contextRef.current ?? this.createContext('', []);
    this.options.runtime.setController(this.options.createLoadingController('Loading ' + definition.label + '...', loadingContext));

    this.loadGameBootstrap(definition)
      .then((assetBundles) => {
        if (currentLaunchToken !== this.launchState.token || this.runtimeState.route !== 'game' || this.runtimeState.currentGame?.id !== definition.id) {
          return assetBundles;
        }
        const gameContext = this.createContext(definition.assetBundleId ?? definition.id, assetBundles);
        this.contextRef.current = gameContext;
        const controller = this.createGameController(definition, gameContext);
        this.options.runtime.setController(controller);
        if (this.shouldPlayDefaultMusic(controller)) {
          this.playDefaultGameMusic(gameContext.audioManager, definition.assetBundleId ?? definition.id);
        }
        return assetBundles;
      })
      .catch((reason) => {
        if (currentLaunchToken !== this.launchState.token || this.runtimeState.route !== 'game' || this.runtimeState.currentGame?.id !== definition.id) {
          return reason;
        }
        console.warn('[ExampleGamesController] failed to open ' + definition.id + ' ' + formatGameOpenFailure(reason));
        this.closeGame();
        this.options.runtime.setController(this.options.createLoadingController('Failed to load ' + definition.label, loadingContext));
        return reason;
      });
  }

  getContext(): GameExampleContext | undefined {
    return this.contextRef.current;
  }

  openSettings(): void {
    this.launchState.token += 1;
    this.closeGame();
    this.runtimeState.route = 'settings';
    const context = this.contextRef.current ?? this.createContext('', []);
    this.options.runtime.setController(new Hs2dExamplesGame(new Hs2dExamplesSettingsScene(context, this.options.settingsManager)));
  }

  getDebugState(): ExampleGamesDebugState {
    return {
      route: this.runtimeState.route,
      currentGameId: this.runtimeState.currentGame?.id,
      currentGameLabel: this.runtimeState.currentGame?.label,
      unknownGameId: this.runtimeState.unknownGameId,
      activeGameAppConfigPath: this.runtimeState.activeGameAppConfigPath,
      assetBundles: this.contextRef.current ? this.contextRef.current.assetBundles : [],
      availableGames: GAME_EXAMPLES.map(({ id, label, description, assetBundleId, appConfig }) => ({
        id,
        label,
        description,
        assetBundleId,
        appConfig,
      })),
    };
  }

  private loadGameBootstrap(definition: GameExampleDefinition): HsPromise<GameExampleAssetBundleState[]> {
    let chain = HsPromise.resolve<void>(undefined);
    const appConfigPath = definition.appConfig;
    const mergeAppConfig = this.options.mergeAppConfig;
    if (appConfigPath && mergeAppConfig) {
      chain = chain.then(() => mergeAppConfig(appConfigPath));
    }
    return chain.then(() => this.options.loadAssetBundles(definition.assetBundleId ?? definition.id));
  }

  private createContext(activeBundleId: string, assetBundles: GameExampleAssetBundleState[]): GameExampleContext {
    const context = new ExampleGameContext(this.options, this.runtimeState, activeBundleId, assetBundles);
    context.setNavigator(
      (id) => this.openGame(id),
      (message) => this.openMenu(message),
      () => this.openSettings(),
      () => this.options.onExitRequested?.(),
    );
    return context;
  }

  private closeGame(): void {
    this.options.runtime.setController(undefined);
    this.runtimeState.route = 'menu';
    this.runtimeState.currentGame = undefined;
    this.runtimeState.activeGameAppConfigPath = undefined;
  }

  private clearContextAudio(): void {
    const context = this.contextRef.current;
    if (context) {
      context.audioManager.clear();
    }
  }

  private restartCurrentRoute(): void {
    if (this.runtimeState.route === 'game' && this.runtimeState.currentGame) {
      this.openGame(this.runtimeState.currentGame.id);
      return;
    }
    if (this.runtimeState.route === 'settings') {
      this.openSettings();
      return;
    }
    this.openMenu();
  }

  private shouldPlayDefaultMusic(controller: GameController): boolean {
    if (controller.shouldPlayDefaultMusic) {
      return controller.shouldPlayDefaultMusic();
    }
    return true;
  }

  private createGameController(definition: GameExampleDefinition, gameContext: GameExampleContext): GameController {
    return definition.createGame(gameContext);
  }

  private playDefaultGameMusic(audioManager: AudioManager, bundleId: string): void {
    if (audioManager.playMusic(bundleId + '.music', 0.11)) {
      return;
    }
    audioManager.playMusic(bundleId + '.audio.music', 0.11);
  }
}

function formatGameOpenFailure(reason: unknown): string {
  if (reason && typeof reason === 'object') {
    const failure = reason as { message?: unknown; error?: unknown; reason?: unknown };
    if (failure.message !== undefined) {
      return 'message=' + String(failure.message);
    }
    if (failure.error !== undefined) {
      return 'error=' + String(failure.error);
    }
    if (failure.reason !== undefined) {
      return 'reason=' + String(failure.reason);
    }
  }
  return String(reason);
}

class ExampleGameContext implements GameExampleContext {
  readonly screenWidth: number;
  readonly screenHeight: number;
  readonly targetProfile: string;
  readonly appConfig?: GameExampleAppConfig;
  readonly appConfigPath?: string;
  readonly assetBundles: GameExampleContext['assetBundles'];
  readonly audioManager: AudioManager;
  readonly settings: GameExampleContext['settings'];
  readonly activeGameAppConfigPath?: string;
  menuPageIndex: number;
  private navigateToGameCallback?: (id: string) => void;
  private navigateToMenuCallback?: (message?: string) => void;
  private navigateToSettingsCallback?: () => void;
  private navigateToExitCallback?: () => void;

  constructor(
    options: ExampleGamesControllerOptions,
    private readonly runtimeState: ExampleGamesRuntimeState,
    activeBundleId: string,
    assetBundles: GameExampleAssetBundleState[],
  ) {
    this.screenWidth = options.screenSize.width;
    this.screenHeight = options.screenSize.height;
    this.targetProfile = options.targetProfile;
    this.appConfig = options.appConfig;
    this.appConfigPath = options.appConfigPath;
    this.menuPageIndex = runtimeState.menuPageIndex;
    this.assetBundles = assetBundles;
    this.activeGameAppConfigPath = activeBundleId === '' ? undefined : runtimeState.activeGameAppConfigPath;
    this.audioManager = options.audioManager;
    this.settings = options.settingsManager.settings;
    this.settingsManager = options.settingsManager;
    options.registerAudioResources(this.assetBundles, options.audioManager);
  }

  private readonly settingsManager: Hs2dSettingsManager;

  updateSetting(key: string, value: unknown): void {
    this.settingsManager.set(key, value);
  }

  setNavigator(
    navigateToGame: (id: string) => void,
    navigateToMenu: (message?: string) => void,
    navigateToSettings: () => void,
    navigateToExit: () => void,
  ): void {
    this.navigateToGameCallback = navigateToGame;
    this.navigateToMenuCallback = navigateToMenu;
    this.navigateToSettingsCallback = navigateToSettings;
    this.navigateToExitCallback = navigateToExit;
  }

  setMenuPageIndex(pageIndex: number): void {
    this.menuPageIndex = pageIndex;
    this.runtimeState.menuPageIndex = pageIndex;
  }

  navigateToGame(id: string): void {
    if (this.navigateToGameCallback) {
      this.navigateToGameCallback(id);
    }
  }

  navigateToMenu(message?: string): void {
    if (this.navigateToMenuCallback) {
      this.navigateToMenuCallback(message);
    }
  }

  navigateToSettings(): void {
    if (this.navigateToSettingsCallback) {
      this.navigateToSettingsCallback();
    }
  }

  navigateToExit(): void {
    if (this.navigateToExitCallback) {
      this.navigateToExitCallback();
    }
  }
}

function describeExamplesError(reason: unknown): string {
  if (reason === undefined || reason === null) {
    return 'unknown';
  }
  const error = reason as { message?: string };
  if (error.message !== undefined) {
    return String(error.message);
  }
  return String(reason);
}
