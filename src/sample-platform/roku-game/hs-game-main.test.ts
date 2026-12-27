import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { GAME_EXAMPLES } from '@hs-src/hosanna-game-examples';

const testDir = dirname(fileURLToPath(import.meta.url));
const source = readFileSync(join(testDir, 'hs-game-main.ts'), 'utf8');
const exampleControllerSource = readFileSync(join(testDir, '../../hosanna-game-examples/ExampleGamesController.ts'), 'utf8');
const rokuAudioSource = readFileSync(join(testDir, '../../hosanna-game/audio/roku/RokuGameAudioManager.ts'), 'utf8');
const rokuGameDevHsConfig = JSON.parse(readFileSync(join(testDir, '../../../platforms/hsconfig-roku.dev.json'), 'utf8'));
const rokuGameDebugHsConfig = JSON.parse(readFileSync(join(testDir, '../../../platforms/hsconfig-roku.debug.json'), 'utf8'));
const rokuGameProdHsConfig = JSON.parse(readFileSync(join(testDir, '../../../platforms/hsconfig-roku.prod.json'), 'utf8'));
const rokuGameHsConfig = rokuGameDevHsConfig;
const packageJson = JSON.parse(readFileSync(join(testDir, '../../../package.json'), 'utf8'));
const rokuGameTemplateManifestPath = join(testDir, '../../../platforms/roku-game/manifest');

describe('Roku game launcher', () => {
  it('delegates example registry and menu ownership out of the Roku platform bootstrap', () => {
    expect(source).toContain("import { ExampleGamesController } from '@hs-src/hosanna-game-examples/ExampleGamesController'");
    expect(source).toContain('const exampleGames = new ExampleGamesController({');
    expect(source).not.toContain('function hs_game_menu_definitions');
    expect(source).not.toContain('class GameDefinition implements GameExampleDefinition');
    expect(source).not.toContain('function hs_game_create_controller');
    expect(exampleControllerSource).toContain("import { GAME_EXAMPLES, findGameExample } from './registry'");
    expect(exampleControllerSource).toContain('new Hs2dExamplesGame(new Hs2dExamplesMenuScene(GAME_EXAMPLES, context, message))');
    expect(exampleControllerSource).toContain('definition.createGame(gameContext)');
    expect(GAME_EXAMPLES.length).toBeGreaterThan(0);
  });

  it('keeps game lookup and controller creation in the shared example controller', () => {
    expect(exampleControllerSource).toContain('const definition = findGameExample(id)');
    expect(exampleControllerSource).toContain('definition.createGame(gameContext)');
    expect(exampleControllerSource).not.toContain('definition.createGame.call');
  });

  it('routes playable Roku games to their controllers instead of placeholder message screens', () => {
    const playableGameIds = GAME_EXAMPLES
      .map((definition) => definition.id)
      .filter((id) => !['particles', 'color-blend', 'tilemap-lab', 'sprite-lab'].includes(id));

    for (const id of playableGameIds) {
      expect(source).not.toContain(`if (id === '${id}') return new RokuMessageGameController`);
    }
  });

  it('builds the game context from detected screen size with a 1080p fallback', () => {
    expect(source).toContain('const screenSize = hs_game_get_screen_size(screen)');
    expect(exampleControllerSource).toContain('class ExampleGameContext implements GameExampleContext');
    expect(source).toContain('new GameRuntime({');
    expect(exampleControllerSource).toContain('this.screenWidth = options.screenSize.width');
    expect(exampleControllerSource).toContain('this.screenHeight = options.screenSize.height');
    expect(exampleControllerSource).toContain('setMenuPageIndex(pageIndex: number): void');
    expect(exampleControllerSource).toContain('navigateToGame(id: string): void');
    expect(exampleControllerSource).toContain('navigateToMenu(message?: string): void');
    expect(source).toMatch(/CreateObject(?:<[^>]+>)?\('roScreen', true, hs_game_get_screen_width\(\), hs_game_get_screen_height\(\)\)/);
    expect(source).toContain('width: 1920');
    expect(source).toContain('height: 1080');
  });

  it('logs the actual video mode and game surface for pacing diagnosis', () => {
    expect(source).toContain("' screen ' + String(screenSize.width) + 'x' + String(screenSize.height)");
    expect(source).toContain("'[roku-game] video mode ' + deviceInfo.GetVideoMode()");
    expect(source).not.toContain('IsAutoAdjustRefreshRateEnabled');
  });

  it('wraps roScreen without converting shared Roku RGBA colors', () => {
    expect(source).toContain("const compositor = CreateObject<ISGICompositor>('roCompositor')");
    // Transparent compositor background: game controllers flush sprite batches
    // mid-frame, and DrawAll paints the background color first.
    expect(source).toContain('compositor.SetDrawTo(screen, 0x00000000)');
    expect(source).toContain('const gameScreen = new RokuGameScreen(screen, compositor)');
    expect(source).toContain('screen: gameScreen');
    expect(source).toContain('class RokuGameScreen implements GameScreen');
    expect(source).toContain('GetCompositor(): GameCompositor');
    expect(source).not.toContain('this.compositor.Draw()');
    expect(source).not.toContain('hs_game_argb_to_signed_rgba');
    expect(source).toContain('return this.screen.DrawRect(x, y, width, height, color)');
    expect(source).toContain('return this.screen.DrawText(text, x, y, color, font)');
  });

  it('uses the shared examples game menu scene', () => {
    expect(exampleControllerSource).toContain("import { Hs2dExamplesGame, Hs2dExamplesMenuScene, Hs2dExamplesSettingsScene } from './menu'");
    expect(exampleControllerSource).toContain('new Hs2dExamplesGame(new Hs2dExamplesMenuScene(GAME_EXAMPLES, context, message))');
    expect(source).not.toContain('class RokuGameMenuController');
  });

  it('uses the shared game runtime to tick the active controller', () => {
    expect(source).toContain("import { GameRuntime } from '@hs-src/hosanna-game/runtime/GameRuntime'");
    expect(source).toContain("import { BaseGameApp } from '@hs-src/hosanna-game/runtime/BaseGameApp'");
    expect(source).toContain('const app = new BaseGameApp({');
    expect(source).toContain('createSystemService: () => new RokuSystemService()');
    expect(source).toContain('systemService: app.systemService');
    expect(source).toContain('timerService: app.timerService');
    expect(source).toContain('runtime.setInputHandler((_deltaMs, inputs) => exampleGames.handleRuntimeInputs(inputs))');
    expect(source).toContain('runtime.tick(dt)');
    expect(source).not.toContain('function hs_game_initialize_services');
    expect(source).not.toContain('function hs_game_handle_runtime_inputs');
    expect(source).not.toContain('runtimeState.controller.update');
    expect(source).not.toContain('runtimeState.controller.render');
  });

  it('drains queued Roku messages and yields only when the runtime skips a frame', () => {
    expect(source).toContain('let pendingMessage: any = undefined');
    expect(source).toContain('let message: any = pendingMessage');
    expect(source).toContain('while (message) {');
    expect(source).toContain('message = port.GetMessage()');
    expect(source).toContain('const didPresentFrame = runtime.tick(dt)');
    expect(source).not.toContain('const frameCountBefore = runtime.getPerformanceStats().frameCount');
    expect(source).not.toContain('const tickResult = runtime.tick(dt) as unknown');
    expect(source).toContain('if (!didPresentFrame) {');
    expect(source).toContain('pendingMessage = wait(1000 / 60, port)');
    expect(source).not.toMatch(/^\s{4}runtime\.tick\(dt\);\n\s{4}if \(__TELEMETRY__\)/m);
  });

  it('logs retained frame pacing and bounded CPU timing telemetry', () => {
    expect(source).toContain("' dt50/95/99/max=' + stats.frameDeltaP50Ms");
    expect(source).toContain("'[roku-game] perf ' + stats.fps + '/' + stats.targetFps + 'fps'");
    expect(source).toContain("' over=' + stats.overBudgetFrameCount + ' missed=' + stats.missedFrameBudgetCount + ' slow=' + stats.slowFrameCount");
    expect(source).toContain("' bunch=' + stats.bunchedFrameCount + ' short-long=' + stats.shortLongFrameCount");
    expect(source).toContain("' u=' + updateAverage + '/' + stats.maxUpdateMs");
    expect(source).toContain("' r=' + renderAverage + '/' + stats.maxRenderMs");
    expect(source).toContain("' p=' + presentAverage + '/' + stats.maxPresentMs");
  });

  it('handles Roku screen close events in the game loop', () => {
    expect(source).toContain('if (hs_game_is_screen_close_message(message))');
    expect(source).toContain('function hs_game_is_screen_close_message(message: unknown): boolean');
    expect(source).toContain("return Type(message) === 'roScreenEvent' && (message as { isScreenClosed(): boolean }).isScreenClosed()");
  });

  it('boots to the games menu unless launchArgs.game requests a game', () => {
    expect(source).toContain('const initialGameId = hs_game_launch_game_id(launchArgs)');
    expect(source).toContain('exampleGames.start(initialGameId)');
    expect(source).toContain('function hs_game_launch_game_id(launchArgs: object): string');
    expect(source).toContain("const game = (launchArgs as { game?: string }).game");
    // Auto-starting a game makes quit/restart fragile (cross-game crashes);
    // deep-link with launchArgs.game to boot straight into a game instead.
    expect(source).not.toContain("return 'hosanario-2';");
    expect(source).toContain("return '';");
  });

  it('loads only core, menu audio, and the active game bundle on Roku', () => {
    expect(source).toContain("const ids = ['core', 'native-shoot-em-up']");
    expect(source).toContain("function hs_game_bootstrap_bundle_ids(activeBundleId = '')");
    expect(source).toContain('loadAssetBundles: (activeBundleId) => hs_game_asset_bundle_states(app, activeBundleId)');
    expect(exampleControllerSource).toContain('return chain.then(() => this.options.loadAssetBundles(definition.assetBundleId ?? definition.id));');
    expect(source).toContain('const assetBundleManager = app.assetBundleManager');
    expect(source).toContain('return new HsPromise<GameExampleAssetBundleState[]>');
    expect(source).not.toContain('const definitions = hs_game_menu_definitions();');
  });

  it('reads the Roku game asset host from runtime build config', () => {
    expect(source).not.toContain('RokuGameAssetHost-generated-local');
    expect(source).toContain('assetBaseUrl: hs_game_asset_base_url()');
    expect(source).toContain("const config = hs_game_build_config()");
    expect(source).toContain('return typeof assetBaseUrl === \'string\' ? assetBaseUrl : \'\';');
    expect(source).toContain("ReadAsciiFile('pkg:/assets/meta/build-config.json')");
    expect(packageJson.scripts['roku:game:build:dev']).not.toContain('prepare-roku-game-build');
  });

  it('builds and deploys the Roku game from a disposable package root', () => {
    expect(packageJson.scripts['roku:game:build']).toBe('npm run roku:game:build:dev');
    expect(packageJson.scripts['roku:game:build:dev']).toContain('--source-root ./out/roku-game/pkg');
    expect(packageJson.scripts['roku:game:run']).toBe('npm run roku:game:run:dev');
    expect(packageJson.scripts['roku:game:run:dev']).toContain('--source-root ./out/roku-game/pkg');
    expect(rokuGameHsConfig.outDir).toBe('./out/roku-game/pkg/source');
    expect(existsSync(rokuGameTemplateManifestPath)).toBe(true);

    const manifest = readFileSync(rokuGameTemplateManifestPath, 'utf8');
    expect(manifest).toContain('title=Hosanna Game Samples');
    expect(manifest).toContain('supports_input_launch=1');
    expect(manifest).not.toContain('mm_icon');
    expect(manifest).not.toContain('splash_screen');
  });

  it('copies only game package static files into the disposable Roku game root', () => {
    const staticFiles = rokuGameHsConfig.staticFiles.map((entry: { src: string; dest: string }) => `${entry.src} -> ${entry.dest}`);
    expect(staticFiles).toContain('platforms/roku-game/manifest -> ../manifest');
    expect(staticFiles).toContain('platforms/roku-game/main.brs -> main.brs');
    expect(staticFiles).toContain('assets/meta/build-config.json -> ../assets/meta/build-config.json');
    expect(staticFiles).not.toContain('platforms/roku-game/src/manifest -> ../manifest');
    expect(packageJson.scripts['roku:game:run:dev']).not.toContain('platforms/roku-game/src');
  });

  it('excludes SceneGraph app-roku components from the roScreen game package', () => {
    expect(rokuGameHsConfig.excludedFiles).toEqual(expect.arrayContaining([
      'src/hosanna-ui/app-roku',
      'src/hosanna-ui/app-roku/**',
      'src/hosanna-ui/app-roku/**/*',
    ]));
  });

  it('creates Roku audio resources from downloaded bundle paths with normalized volume scaling', () => {
    expect(source).toContain("import { createRokuGameAudioManager, registerRokuGameAudioBundleResources } from '@hs-src/hosanna-game/audio/roku/RokuGameAudioManager'");
    expect(source).toContain('const audioManager = createRokuGameAudioManager()');
    expect(source).toContain('audioManager,');
    expect(source).toContain('registerAudioResources: (assetBundles, audioManager) => registerRokuGameAudioBundleResources(assetBundles, audioManager)');
    expect(rokuAudioSource).toContain('rokuGameAudioUri(state.bundleId, asset)');
    expect(rokuAudioSource).toContain('function packagedRokuGameAudioUri(url: string)');
    expect(rokuAudioSource).toContain("return 'pkg:' + url.substring(assetBundleIndex)");
    expect(rokuAudioSource).toContain("const musicPlayer = CreateObject<ISGROAudioPlayer>('roAudioPlayer')");
    expect(rokuAudioSource).toContain('return new RokuGameAudioResource(resource, new RokuGameAudioTriggerBudget(35))');
    expect(rokuAudioSource).not.toContain('const sfxBudget = new RokuGameAudioTriggerBudget(180)');
    expect(rokuAudioSource).toContain('const isMusic = streams === 1 || isRokuGameMusicKey(key) || isRokuGameMusicUri(uri)');
    expect(rokuAudioSource).toContain('return 8;');
    expect(rokuAudioSource).toContain('const resource = createRokuGameAudioResource(uri, isMusic, streams, musicPlayer)');
    expect(rokuAudioSource).toContain('const fallbackResource = createRokuGameAudioResource(fallbackUri, isMusic || isRokuGameMusicUri(fallbackUri), streams, musicPlayer)');
    expect(rokuAudioSource).toContain('if (isMusic || isRokuGameMusicUri(uri))');
    expect(rokuAudioSource).toContain('function isRokuGameMusicKey(key: string): boolean');
    expect(rokuAudioSource).toContain("return rokuGameEndsWith(lower, '.music') || rokuGameEndsWith(lower, '.audio.music') || key === 'audio.background'");
    expect(rokuAudioSource).toContain("return rokuGameEndsWith(lower, '.mp3') || rokuGameEndsWith(lower, '.m4a')");
    expect(rokuAudioSource).toContain('return new RokuGameMusicResource(musicPlayer, uri)');
    expect(rokuAudioSource).toContain('this.player.SetContentList([{ url: this.uri }])');
    expect(rokuAudioSource).toContain('this.player.SetLoop(true)');
    expect(rokuAudioSource).toContain("const resource = CreateObject<RokuSoundEffect>('roAudioResource', uri)");
    expect(rokuAudioSource).toContain('void streams');
    expect(rokuAudioSource).toContain('this.maxStreams = Math.max(1, this.readMaxStreams(resource))');
    expect(rokuAudioSource).toContain('GetMaxStreams(): number');
    expect(rokuAudioSource).toContain('return resource.MaxSimulStreams()');
    expect(rokuAudioSource).toContain('return Math.max(0, Math.floor(streamIndex)) % this.maxStreams');
    expect(rokuAudioSource).toContain('if (this.budget && !this.budget.tryAcquire())');
    expect(rokuAudioSource).toContain('this.resource.Trigger(rokuGameAudioVolume(volume), this.normalizeStreamIndex(streamIndex))');
    // Perceptual SFX boost: roAudioPlayer music ignores volume (always full), so the
    // 0..1 SFX path maps through sqrt to keep effects audible next to it.
    expect(rokuAudioSource).toContain('return Math.floor(Math.sqrt(clamped) * 100)');
    expect(rokuAudioSource).toContain('return true;');
    expect(rokuAudioSource).toContain('class RokuGameAudioTriggerBudget');
    expect(rokuAudioSource).toContain('if (nowMs - this.lastTriggerMs < this.minIntervalMs)');
  });

  it('stops active music and clears game state around failed game transitions', () => {
    expect(exampleControllerSource).toContain('private clearContextAudio(): void');
    expect(exampleControllerSource).toContain('context.audioManager.clear()');
    expect(exampleControllerSource).toContain('this.clearContextAudio();\n    this.closeGame();');
    expect(exampleControllerSource).toContain("this.closeGame();\n        this.options.runtime.setController(this.options.createLoadingController('Failed to load ' + definition.label, loadingContext));");
  });

  it('uses direct option callbacks so transpiler regressions stay visible', () => {
    expect(exampleControllerSource).not.toContain('invokeOptionCallback');
    expect(exampleControllerSource).not.toContain('hs_native_roku');
    expect(exampleControllerSource).toContain('options.registerAudioResources(this.assetBundles, options.audioManager)');
    expect(exampleControllerSource).toContain("this.options.loadAssetBundles('')");
    expect(exampleControllerSource).toContain('this.options.loadAssetBundles(definition.assetBundleId ?? definition.id)');
    expect(exampleControllerSource).toContain('this.options.createLoadingController(');
    expect(exampleControllerSource).toContain('this.options.onExitRequested();');
  });

  it('starts bundle music through the audio manager after opening a game', () => {
    expect(exampleControllerSource).toContain('if (this.shouldPlayDefaultMusic(controller))');
    expect(exampleControllerSource).toContain('this.playDefaultGameMusic(gameContext.audioManager, definition.assetBundleId ?? definition.id)');
    expect(exampleControllerSource).toContain('private shouldPlayDefaultMusic(controller: GameController): boolean');
    expect(exampleControllerSource).toContain('return controller.shouldPlayDefaultMusic()');
    expect(exampleControllerSource).toContain('private playDefaultGameMusic(audioManager: AudioManager, bundleId: string): void');
    expect(exampleControllerSource).toContain("if (audioManager.playMusic(bundleId + '.music', 0.11))");
    expect(exampleControllerSource).toContain("audioManager.playMusic(bundleId + '.audio.music', 0.11)");
  });

  it('uses raw source-root websocket support for Roku game remote debug', () => {
    expect(source).toContain('declare function WebSocketClient(): GameDebugSocket | undefined');
    expect(source).toContain('const client = WebSocketClient()');
    expect(source).toContain('client.set_message_port(port)');
    expect(source).toContain('bridge.client.run()');
    expect(source).toContain("command.command === 'SendKeyEvent' || command.command === 'SimulateKeyEvent'");
    expect(source).toContain("sourceAdapter: 'remoteDebug'");
    expect(source).toContain("if (normalized === 'select' || normalized === 'ok' || normalized === 'enter') return 6");
    expect(source).toContain("if (normalized === 'back' || normalized === 'backspace') return 0");
    expect(source).not.toContain("CreateObject<any>('roSGNode', 'WebSocketClient')");

    const staticFiles = rokuGameDebugHsConfig.staticFiles.map((entry: { src: string; dest: string }) => `${entry.src} -> ${entry.dest}`);
    expect(staticFiles).toContain('platforms/roku/DebugTools/web_socket_client/WebSocketClient.brs -> WebSocketClient.brs');
    expect(staticFiles).toContain('platforms/roku/DebugTools/web_socket_client/Logger.brs -> Logger.brs');
    expect(staticFiles).toContain('platforms/roku/DebugTools/web_socket_client/ByteUtil.brs -> ByteUtil.brs');
    expect(staticFiles).toContain('platforms/roku/DebugTools/web_socket_client/TlsUtil.brs -> TlsUtil.brs');
    expect(staticFiles.some((entry: string) => entry.includes('../components/web_socket_client'))).toBe(false);
    expect(staticFiles.some((entry: string) => entry.includes('WebSocketClient.xml'))).toBe(false);
    expect(staticFiles.some((entry: string) => entry.includes('WebSocketClientTask.brs'))).toBe(false);
  });

  it('keeps dev, debug, and prod Roku game hsconfig profiles distinct', () => {
    const devStaticFiles = rokuGameDevHsConfig.staticFiles.map((entry: { src: string; dest: string }) => `${entry.src} -> ${entry.dest}`);
    const prodStaticFiles = rokuGameProdHsConfig.staticFiles.map((entry: { src: string; dest: string }) => `${entry.src} -> ${entry.dest}`);

    expect(rokuGameDevHsConfig.transpileOptions.logLevel).toBe('info');
    expect(rokuGameDevHsConfig.transpileOptions.remoteLogging).toBe(false);
    expect(rokuGameDevHsConfig.buildFlags).toMatchObject({
      DEV: true,
      REMOTE_LOGGING: false,
    });
    expect(devStaticFiles.some((entry: string) => entry.includes('DebugTools'))).toBe(false);

    expect(rokuGameDebugHsConfig.transpileOptions.logLevel).toBe('debug');
    expect(rokuGameDebugHsConfig.transpileOptions.remoteLogging).toBe(true);
    expect(rokuGameDebugHsConfig.buildFlags).toMatchObject({
      DEV: true,
      REMOTE_LOGGING: true,
      SCROLL_JANK_TELEMETRY: true,
    });

    expect(rokuGameProdHsConfig.transpileOptions.logLevel).toBe('off');
    expect(rokuGameProdHsConfig.transpileOptions.remoteLogging).toBe(false);
    expect(rokuGameProdHsConfig.transpileOptions.emitConsoleFilePathPrintStatements).toBe(false);
    expect(rokuGameProdHsConfig.buildFlags).toMatchObject({
      DEV: false,
      REMOTE_LOGGING: false,
    });
    expect(prodStaticFiles.some((entry: string) => entry.includes('DebugTools'))).toBe(false);
  });

  it('uses roDeviceInfo IP addresses for paired-controller URLs', () => {
    expect(source).toContain('host: hs_game_device_ip_address()');
    expect(source).toContain("const deviceInfo = CreateObject<ISGRODeviceInfo>('roDeviceInfo')");
    expect(source).toContain('deviceInfo.GetIPAddrs()');
    expect(source).toContain("const adapterNames = ['eth0', 'eth1', 'wlan0']");
  });
});
