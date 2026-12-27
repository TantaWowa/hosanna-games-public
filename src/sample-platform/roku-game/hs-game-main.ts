// hs:no-module
/* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-unused-vars */
import { GameInputAdapterManager } from '@hs-src/hosanna-game/input/GameInputAdapterManager';
import { RokuGameInputAdapter } from '@hs-src/hosanna-game/input/RokuGameInputAdapter';
import { Hs2dControlInputManager, PairedControlsInputAdapter } from '@hs-src/hosanna-game/control';
import { RokuHostedControlServer } from '@hs-src/hosanna-game/control/roku/RokuHostedControlServer';
import { GameRuntime } from '@hs-src/hosanna-game/runtime/GameRuntime';
import type { GameCompositor, GameDrawableSource, GameScreen } from '@hs-src/hosanna-game/core/types';
import { GameInput } from '@hs-src/hosanna-game/core/GameInput';
import { HsPromise } from '@hs-src/hosanna-bridge-core/Promises';
import { ExampleGamesController } from '@hs-src/hosanna-game-examples/ExampleGamesController';
import type { GameExampleAssetBundleState } from '@hs-src/hosanna-game-examples/types';
import { createRokuGameAudioManager, registerRokuGameAudioBundleResources } from '@hs-src/hosanna-game/audio/roku/RokuGameAudioManager';
import { RokuMessageGameController } from './RokuMessageGameController';
import { BaseGameApp } from '@hs-src/hosanna-game/runtime/BaseGameApp';
import { Hs2dSettingsManager, Hs2dSettingsStore } from '@hs-src/hosanna-game/settings';
import { GameJsonAppConfig } from '@hs-src/hosanna-game/ui/GameJsonAppConfig';
import { RokuSystemService } from '@hs-src/hosanna-bridge-targets/common/lib/RokuSystemService';
import type { ISGICompositor, ISGRODeviceInfo, ISGROMessagePort, ISGROScreen, ISGROTimespan } from '@hs-src/hosanna-bridge-core/brs-api';

interface GameDebugSocket {
  STATE: { OPEN: number };
  set_message_port(port: ISGROMessagePort): void;
  set_protocols(protocols: string[]): void;
  set_headers(headers: string[]): void;
  set_log_level(level: string): void;
  get_ready_state(): number;
  open(url: string): void;
  send(message: string): number;
  run(): void;
}

interface GameDebugBridge {
  client: GameDebugSocket;
  runtime: GameRuntime;
  exampleGames: ExampleGamesController;
  screenSize: { width: number; height: number };
  inputManager: GameInputAdapterManager;
  controlManager: Hs2dControlInputManager;
  debugPort: number;
  readyState: number;
  stateOpen: number;
  isConnectedAnnounced: boolean;
  pollSkipCount?: number;
  connectedPumpDue?: boolean;
  lastMessage: string;
  lastError: string;
}

interface GameDebugPayload {
  key?: string;
  pressed?: boolean;
  playerIndex?: number;
  control?: string;
  phase?: string;
  x?: number;
  y?: number;
}

interface GameDebugCommand {
  command: string;
  id?: string;
  message?: string | GameDebugPayload;
}

type GameDebugEvent = GameDebugCommand | { message: string; command?: undefined };

type GamePortMessage = { id?: string } | undefined;

type GameDebugPortMessage =
  | { id: 'ready_state'; data: number }
  | { id: 'on_open' | 'on_close' }
  | { id: 'on_message' | 'on_error'; data: GameDebugEvent };

interface GameDebugConfig {
  isEnabled?: boolean;
  host?: string;
  deviceAppServerPort?: number;
  webAppServerPort?: number;
}

interface GameBuildConfig {
  remoteDebug?: GameDebugConfig;
  game?: { assetBaseUrl?: string };
}

declare function WebSocketClient(): GameDebugSocket | undefined;
declare function Type(value: any): string;
declare function wait(timeoutMs: number, port: ISGROMessagePort): any;

function hs_game_main(launchArgs: object): void {
  // @ts-expect-error - Roku roScreen accepts a fullscreen boolean plus dimensions; the shared CreateObject overload is narrower.
  const screen = CreateObject<ISGROScreen>('roScreen', true, hs_game_get_screen_width(), hs_game_get_screen_height());
  if (!screen) {
    console.info('No roScreen available');
    return;
  }
  screen.SetAlphaEnable(true);

  const compositor = CreateObject<ISGICompositor>('roCompositor');
  // Transparent background: game controllers flush compositor sprite batches
  // mid-frame (DrawAll paints the background first); opaque black would erase
  // everything drawn before the flush.
  compositor.SetDrawTo(screen, 0x00000000);
  const gameScreen = new RokuGameScreen(screen, compositor);
  const screenSize = hs_game_get_screen_size(screen);
  if (__TELEMETRY__) {
    const deviceInfo = CreateObject<ISGRODeviceInfo>('roDeviceInfo');
    console.info('[roku-game] video mode ' + deviceInfo.GetVideoMode()
      + ' screen ' + String(screenSize.width) + 'x' + String(screenSize.height));
  }
  const port = CreateObject<ISGROMessagePort>('roMessagePort');
  screen.SetMessagePort(port);
  const timer = CreateObject<ISGROTimespan>('roTimespan');
  const app = new BaseGameApp({
    assetBaseUrl: hs_game_asset_base_url(),
    createSystemService: () => new RokuSystemService(),
  });
  const inputManager = new GameInputAdapterManager({
    now: () => timer.TotalMilliseconds(),
  });
  const rokuInput = new RokuGameInputAdapter();
  inputManager.registerAdapter(rokuInput);
  const controlManager = new Hs2dControlInputManager({
    server: new RokuHostedControlServer(),
    host: hs_game_device_ip_address(),
    port: 49280,
    now: () => timer.TotalMilliseconds(),
  });
  inputManager.registerAdapter(new PairedControlsInputAdapter(controlManager));
  const runtimeState = {
    isExitRequested: false,
  };
  const runtime = new GameRuntime({
    screen: gameScreen,
    inputManager,
    systemService: app.systemService,
    timerService: app.timerService,
    now: () => timer.TotalMilliseconds(),
  });
  const audioManager = createRokuGameAudioManager();
  const settingsManager = new Hs2dSettingsManager({
    store: new Hs2dSettingsStore(),
    audioManager,
    onFpsChanged: (fps) => runtime.setTargetFps(fps),
  });
  const exampleGames = new ExampleGamesController({
    runtime,
    screenSize,
    targetProfile: 'roku',
    loadAssetBundles: (activeBundleId) => hs_game_asset_bundle_states(app, activeBundleId),
    audioManager,
    registerAudioResources: (assetBundles, audioManager) => registerRokuGameAudioBundleResources(assetBundles, audioManager),
    settingsManager,
    createLoadingController: (message, context) => new RokuMessageGameController(message, context),
    appConfig: hs_game_load_app_config(),
    appConfigPath: 'pkg:/assets/meta/app.config.json',
    onExitRequested: () => {
      runtimeState.isExitRequested = true;
    },
  });
  runtime.setInputHandler((_deltaMs, inputs) => exampleGames.handleRuntimeInputs(inputs));
  const debugBridge = hs_game_connect_remote_debug(runtime, exampleGames, screenSize, port, inputManager, controlManager);
  const initialGameId = hs_game_launch_game_id(launchArgs);
  console.info('[roku-game] initial game ' + initialGameId);
  exampleGames.start(initialGameId);

  // Frame telemetry (gated by the __TELEMETRY__ build flag): one concise line
  // every ~300 presented frames. GameRuntime retains the bounded-window timing
  // histogram, so reading these stats does not allocate in the frame loop.
  let perfFrames = 0;
  let pendingMessage: any = undefined;
  while (true) {
    let message: any = pendingMessage;
    pendingMessage = undefined;
    if (!message) {
      message = port.GetMessage();
    }
    while (message) {
      hs_game_poll_remote_debug(debugBridge, message);
      if (hs_game_is_screen_close_message(message)) {
        return;
      }
      if (hs_game_is_roku_input_message(message)) {
        rokuInput.processMessage(message);
      }
      message = port.GetMessage();
    }

    const dt = timer.TotalMilliseconds();
    timer.Mark();
    hs_game_poll_remote_debug(debugBridge, undefined);
    const didPresentFrame = runtime.tick(dt);
    if (__TELEMETRY__) {
      if (didPresentFrame) {
        perfFrames++;
        if (perfFrames >= 300) {
          const stats = runtime.getPerformanceStats();
          const updateAverage = Math.round(stats.averageUpdateMs * 10) / 10;
          const renderAverage = Math.round(stats.averageRenderMs * 10) / 10;
          const presentAverage = Math.round(stats.averagePresentMs * 10) / 10;
          console.info(
            '[roku-game] perf ' + stats.fps + '/' + stats.targetFps + 'fps'
            + ' dt50/95/99/max=' + stats.frameDeltaP50Ms + '/' + stats.frameDeltaP95Ms + '/' + stats.frameDeltaP99Ms + '/' + stats.frameDeltaMaxMs
            + ' over=' + stats.overBudgetFrameCount + ' missed=' + stats.missedFrameBudgetCount + ' slow=' + stats.slowFrameCount + ' streak=' + stats.maxConsecutiveSlowFrames
            + ' bunch=' + stats.bunchedFrameCount + ' short-long=' + stats.shortLongFrameCount
            + ' u=' + updateAverage + '/' + stats.maxUpdateMs
            + ' r=' + renderAverage + '/' + stats.maxRenderMs
            + ' p=' + presentAverage + '/' + stats.maxPresentMs
          );
          perfFrames = 0;
        }
      }
    }
    if (runtimeState.isExitRequested) {
      return;
    }
    if (!didPresentFrame) {
      pendingMessage = wait(1000 / 60, port);
    }
  }
}

function hs_game_connect_remote_debug(
  runtime: GameRuntime,
  exampleGames: ExampleGamesController,
  screenSize: { width: number; height: number },
  port: ISGROMessagePort,
  inputManager: GameInputAdapterManager,
  controlManager: Hs2dControlInputManager
): GameDebugBridge | undefined {
  const config = hs_game_remote_debug_config();
  if (!config || !config.isEnabled) {
    return undefined;
  }
  const client = WebSocketClient();
  if (!client) {
    console.warn('[roku-game] remote debug WebSocketClient() unavailable; continuing without remote debug');
    return undefined;
  }
  const host = config.host || 'localhost';
  let debugPort = config.deviceAppServerPort;
  if (debugPort === undefined) {
    debugPort = config.webAppServerPort;
  }
  if (debugPort === undefined) {
    debugPort = 59152;
  }
  client.set_message_port(port);
  client.set_protocols([]);
  client.set_headers([]);
  client.set_log_level('INFO');
  client.open('ws://' + host + ':' + String(debugPort));
  return {
    client: client,
    runtime: runtime,
    exampleGames: exampleGames,
    screenSize: screenSize,
    inputManager: inputManager,
    controlManager: controlManager,
    debugPort: debugPort,
    readyState: client.get_ready_state(),
    stateOpen: client.STATE.OPEN,
    isConnectedAnnounced: false,
    lastMessage: '',
    lastError: ''
  };
}

function hs_game_poll_remote_debug(bridge: GameDebugBridge | undefined, message: GamePortMessage): void {
  if (!bridge || !bridge.client) {
    return;
  }
  const readyState = bridge.readyState;
  const stateOpen = bridge.stateOpen;
  // While disconnected, the websocket's run() retries the connection — a network
  // syscall costing >1ms EVERY frame (measured ~1.4ms/frame at 60fps budget).
  // Throttle reconnect attempts to ~2/second.
  if (readyState !== stateOpen) {
    bridge.pollSkipCount = (bridge.pollSkipCount ?? 0) + 1;
    if (bridge.pollSkipCount < 30 && !hs_game_is_remote_debug_port_message(message)) {
      return;
    }
    bridge.pollSkipCount = 0;
  } else if (!hs_game_is_remote_debug_port_message(message)) {
    // Connected but idle: bridge.client.run() is a per-frame socket syscall
    // costing ~5ms/frame on device. On games already near the 16.7ms vsync
    // budget, that overhead pushes the frame past vsync,
    // halving the effective rate (62 -> ~45fps, visibly jerky when moving).
    // Pump every other idle frame — debugger latency stays within one frame
    // (~16ms) while reclaiming half the poll cost. Any frame carrying an actual
    // port message (below) still pumps immediately, so inbound/outbound
    // debugger traffic is never delayed by this throttle. A boolean toggle
    // (not `n & 1`) avoids the Roku bitwise-polyfill cost on this per-frame path.
    bridge.connectedPumpDue = !bridge.connectedPumpDue;
    if (!bridge.connectedPumpDue) {
      return;
    }
  }
  bridge.client.run();
  hs_game_handle_remote_debug_port_message(bridge, message);
  if (!bridge.isConnectedAnnounced && bridge.readyState === stateOpen) {
    hs_game_announce_remote_debug_connected(bridge);
  }
}

function hs_game_handle_remote_debug_port_message(bridge: GameDebugBridge, message: GamePortMessage): void {
  if (!hs_game_is_remote_debug_port_message(message)) {
    return;
  }
  if (message.id === 'ready_state') {
    bridge.readyState = message.data;
    return;
  }
  if (message.id === 'on_open') {
    bridge.readyState = bridge.stateOpen;
    hs_game_announce_remote_debug_connected(bridge);
    return;
  }
  if (message.id === 'on_message') {
    hs_game_handle_remote_debug_message_event(bridge, message.data);
    return;
  }
  if (message.id === 'on_error') {
    hs_game_handle_remote_debug_error_event(bridge, message.data);
    return;
  }
  if (message.id === 'on_close') {
    bridge.readyState = 0;
    bridge.isConnectedAnnounced = false;
  }
}

function hs_game_announce_remote_debug_connected(bridge: GameDebugBridge): void {
  if (bridge.isConnectedAnnounced) {
    return;
  }
  bridge.isConnectedAnnounced = true;
  hs_game_debug_send(bridge.client, 'RokuConnected', {
    appId: 'hosanna-game',
    appName: 'Hosanna Game',
    assignedPort: bridge.debugPort,
    timestamp: '',
    sourcePath: '',
  }, undefined);
}

function hs_game_handle_remote_debug_message_event(bridge: GameDebugBridge, eventData: GameDebugEvent): void {
  if (!eventData || !eventData.message) {
    return;
  }
  const message = String(eventData.message);
  if (message === String(bridge.lastMessage)) {
    return;
  }
  bridge.lastMessage = message;
  hs_game_handle_debug_message(bridge.client, eventData, bridge.runtime, bridge.exampleGames, bridge.screenSize, bridge.inputManager, bridge.controlManager);
}

function hs_game_handle_remote_debug_error_event(bridge: GameDebugBridge, eventData: GameDebugEvent): void {
  if (!eventData || !eventData.message) {
    return;
  }
  const message = String(eventData.message);
  if (message === String(bridge.lastError)) {
    return;
  }
  bridge.lastError = message;
  console.warn('[roku-game] remote debug websocket error ' + message);
}

function hs_game_is_remote_debug_port_message(message: GamePortMessage): message is GameDebugPortMessage {
  if (!message || Type(message) !== 'roAssociativeArray' || !message.id) {
    return false;
  }
  return message.id === 'ready_state'
    || message.id === 'on_open'
    || message.id === 'on_message'
    || message.id === 'on_error'
    || message.id === 'on_close';
}

function hs_game_is_roku_input_message(message: any): boolean {
  if (!message) {
    return false;
  }
  return Type(message) === 'roUniversalControlEvent';
}

function hs_game_is_screen_close_message(message: unknown): boolean {
  if (!message) {
    return false;
  }
  return Type(message) === 'roScreenEvent' && (message as { isScreenClosed(): boolean }).isScreenClosed();
}

function hs_game_handle_debug_message(
  client: GameDebugSocket,
  eventData: GameDebugEvent,
  runtime: GameRuntime,
  exampleGames: ExampleGamesController,
  screenSize: { width: number; height: number },
  inputManager: GameInputAdapterManager,
  controlManager: Hs2dControlInputManager
): void {
  const command = hs_game_parse_debug_command(eventData);
  if (!command) {
    return;
  }
  if (command.command === 'GetGameDebugState' || command.command === 'GetDebugContext' || command.command === 'GetAppStructure') {
    hs_game_debug_send(client, command.command, hs_game_debug_state(runtime, exampleGames, screenSize, controlManager), command.id);
    return;
  }
  if (command.command === 'SendKeyEvent' || command.command === 'SimulateKeyEvent') {
    const result = hs_game_dispatch_debug_key_event(inputManager, command.message);
    if (result.success) {
      hs_game_debug_send(client, command.command, result, command.id);
      return;
    }
    hs_game_debug_send(client, 'SetError', result, command.id);
    return;
  }
  if (command.command === 'GetGameControllerPairingState') {
    hs_game_debug_send(client, command.command, controlManager.getPairingState(), command.id);
    return;
  }
  if (command.command === 'ResetGameControllerPairings') {
    controlManager.resetPairings();
    hs_game_debug_send(client, command.command, { success: true, state: controlManager.getPairingState() }, command.id);
    return;
  }
  if (command.command === 'SendGameControllerInput') {
    const payload = hs_game_debug_payload(command.message);
    const playerIndex = payload && payload.playerIndex !== undefined ? payload.playerIndex : 0;
    const control = payload && payload.control !== undefined ? String(payload.control) : 'a';
    const phase = payload && payload.phase !== undefined ? String(payload.phase) : 'press';
    const x = payload && payload.x !== undefined ? payload.x : 0;
    const y = payload && payload.y !== undefined ? payload.y : 0;
    controlManager._tick(0);
    hs_game_debug_send(client, command.command, { success: false, message: 'SendGameControllerInput requires a connected controller socket on Roku', playerIndex: playerIndex, control: control, phase: phase, x: x, y: y }, command.id);
    return;
  }
  hs_game_debug_send(client, 'SetError', {
    message: 'hosanna-game does not support debug command: ' + String(command.command),
  }, command.id);
}

function hs_game_dispatch_debug_key_event(inputManager: GameInputAdapterManager, message: GameDebugCommand['message']): {
  success: boolean; error?: string; key?: string; pressed?: boolean; buttonCode?: number;
} {
  const payload = hs_game_debug_payload(message);
  if (!payload || !payload.key) {
    return { success: false, error: 'SendKeyEvent requires key' };
  }
  if (typeof payload.pressed !== 'boolean') {
    return { success: false, error: 'SendKeyEvent requires pressed boolean' };
  }
  const buttonCode = hs_game_debug_key_code(String(payload.key));
  if (buttonCode < 0) {
    return { success: false, error: 'Unsupported game key: ' + String(payload.key), key: String(payload.key), pressed: payload.pressed };
  }
  inputManager.dispatchInput(new GameInput({
    buttonCode,
    press: payload.pressed,
    release: !payload.pressed,
    held: false,
    sourceAdapter: 'remoteDebug',
    deviceType: 'remote',
  }));
  return { success: true, key: String(payload.key), pressed: payload.pressed, buttonCode };
}

function hs_game_debug_payload(message: GameDebugCommand['message']): GameDebugPayload | undefined {
  if (!message) {
    return undefined;
  }
  if (typeof message === 'string') {
    try {
      return JSON.parse(message);
    } catch (error) {
      return undefined;
    }
  }
  return message;
}

function hs_game_debug_key_code(key: string): number {
  const normalized = key.toLowerCase();
  if (normalized === 'back' || normalized === 'backspace') return 0;
  if (normalized === 'up' || normalized === 'arrowup') return 2;
  if (normalized === 'down' || normalized === 'arrowdown') return 3;
  if (normalized === 'left' || normalized === 'arrowleft') return 4;
  if (normalized === 'right' || normalized === 'arrowright') return 5;
  if (normalized === 'select' || normalized === 'ok' || normalized === 'enter') return 6;
  if (normalized === 'instantreplay' || normalized === 'replay') return 7;
  if (normalized === 'rev' || normalized === 'rewind' || normalized === 'reverse') return 8;
  if (normalized === 'fwd' || normalized === 'fastforward' || normalized === 'forward') return 9;
  if (normalized === 'info' || normalized === 'options') return 10;
  if (normalized === 'play' || normalized === 'playpause') return 13;
  return -1;
}

function hs_game_parse_debug_command(eventData: GameDebugEvent): GameDebugCommand | undefined {
  if (!eventData) {
    return undefined;
  }
  if (eventData.command) {
    return eventData as GameDebugCommand;
  }
  if (typeof eventData.message !== 'string') {
    return undefined;
  }
  try {
    return JSON.parse(eventData.message);
  } catch (error) {
    return undefined;
  }
}

function hs_game_debug_send(client: GameDebugSocket, command: string, data: unknown, id: string | undefined): void {
  client.send(JSON.stringify({
    id: id,
    command: command,
    message: JSON.stringify(data),
  }));
}

function hs_game_debug_state(
  runtime: GameRuntime,
  exampleGames: ExampleGamesController,
  screenSize: { width: number; height: number },
  controlManager: Hs2dControlInputManager
): any {
  const gameDebugState = exampleGames.getDebugState();
  return {
    runtime: 'hosanna-game',
    route: gameDebugState.route,
    currentGameId: gameDebugState.currentGameId,
    currentGameLabel: gameDebugState.currentGameLabel,
    unknownGameId: gameDebugState.unknownGameId,
    screen: {
      width: screenSize.width,
      height: screenSize.height,
    },
    appConfig: {
      gamePath: gameDebugState.activeGameAppConfigPath,
    },
    assetBundles: gameDebugState.assetBundles,
    performance: runtime.getPerformanceStats(),
    hosanna2d: hs_game_hosanna2d_snapshot(runtime),
    controllerPairing: controlManager.getPairingState(),
    availableGames: gameDebugState.availableGames,
    capturedAt: hs_game_now_ms(),
  };
}

function hs_game_hosanna2d_snapshot(runtime: GameRuntime): any {
  const controller = runtime.getController();
  if (controller && controller.getHs2dDebugSnapshot) {
    return controller.getHs2dDebugSnapshot();
  }
  return undefined;
}

function hs_game_remote_debug_config(): GameDebugConfig | undefined {
  const config = hs_game_build_config();
  return config ? config.remoteDebug : undefined;
}

function hs_game_build_config(): GameBuildConfig | undefined {
  try {
    const text = ReadAsciiFile('pkg:/assets/meta/build-config.json');
    return JSON.parse(text);
  } catch (error) {
    console.warn('[roku-game] build config unavailable ' + String(error));
    return undefined;
  }
}

function hs_game_load_app_config(): GameJsonAppConfig | undefined {
  try {
    const text = ReadAsciiFile('pkg:/assets/meta/app.config.json');
    return new GameJsonAppConfig(JSON.parse(text) as Record<string, unknown>);
  } catch (error) {
    console.warn('[roku-game] app config unavailable ' + String(error));
    return undefined;
  }
}

function hs_game_now_ms(): number {
  const timespan = CreateObject<ISGROTimespan>('roTimespan');
  return timespan.TotalMilliseconds();
}

function hs_game_describe_error(reason: any): string {
  if (reason === undefined || reason === null) return 'unknown error';
  if (typeof reason === 'string') return reason;
  const described = reason as { message?: string; error?: string };
  if (described.message !== undefined) return String(described.message);
  if (described.error !== undefined) return String(described.error);
  return hs_game_safe_stringify(reason);
}

function hs_game_safe_stringify(value: any): string {
  try {
    return JSON.stringify(value);
  } catch (_error) {
    return String(value);
  }
}

function hs_game_launch_game_id(launchArgs: object): string {
  const game = (launchArgs as { game?: string }).game;
  if (game) {
    return game;
  }
  // Boot to the games menu; auto-starting a game makes quit/restart flows
  // fragile (cross-game crashes observed when quitting an auto-started game).
  return '';
}

function hs_game_asset_base_url(): string {
  const config = hs_game_build_config();
  const gameConfig = config ? config.game : undefined;
  const assetBaseUrl = gameConfig ? gameConfig.assetBaseUrl : undefined;
  return typeof assetBaseUrl === 'string' ? assetBaseUrl : '';
}

function hs_game_device_ip_address(): string {
  try {
    const deviceInfo = CreateObject<ISGRODeviceInfo>('roDeviceInfo');
    const addrs = deviceInfo.GetIPAddrs() as Record<string, string | undefined>;
    const ip = hs_game_select_device_ip_address(addrs);
    if (ip !== '') return ip;
  } catch (error) {
    return 'localhost';
  }
  return 'localhost';
}

function hs_game_select_device_ip_address(addrs: Record<string, string | undefined> | undefined): string {
  if (!addrs) return '';
  const adapterNames = ['eth0', 'eth1', 'wlan0'];
  for (let i = 0; i < adapterNames.length; i++) {
    const ip = addrs[adapterNames[i]];
    if (ip !== undefined && ip !== '') return ip;
  }
  return '';
}

function hs_game_asset_bundle_states(app: BaseGameApp, activeBundleId = ''): HsPromise<GameExampleAssetBundleState[]> {
  const bundleIds = hs_game_bootstrap_bundle_ids(activeBundleId);
  console.info('[roku-game] loading bundle count ' + String(bundleIds.length));
  const assetBundleManager = app.assetBundleManager;
  const states: GameExampleAssetBundleState[] = [];
  return new HsPromise<GameExampleAssetBundleState[]>((resolve: (value: GameExampleAssetBundleState[]) => void) => {
    console.info('[roku-game] bundle promise executor');
    if (bundleIds.length === 0) {
      resolve(states);
      return;
    }
    const remaining = { count: bundleIds.length };
    for (const bundleId of bundleIds) {
      console.info('[roku-game] request bundle ' + bundleId);
      assetBundleManager.loadBundleState(bundleId)
        .then((state: GameExampleAssetBundleState) => {
          states.push(state);
          remaining.count--;
          if (remaining.count === 0) {
            resolve(states);
          }
          return state;
        })
        .catch((reason: any) => {
          states.push({
            bundleId,
            manifestUrl: '',
            state: 'failed',
            error: hs_game_describe_error(reason),
          });
          console.error('[roku-game] bundle ' + bundleId + ' failed: ' + hs_game_describe_error(reason));
          console.error('[roku-game] bundle failure detail: ' + hs_game_safe_stringify(reason));
          remaining.count--;
          if (remaining.count === 0) {
            resolve(states);
          }
          return reason;
        });
    }
  });
}

function hs_game_bootstrap_bundle_ids(activeBundleId = ''): string[] {
  const ids = ['core', 'native-shoot-em-up'];
  if (activeBundleId !== '') {
    hs_game_push_unique(ids, activeBundleId);
  }
  return ids;
}

function hs_game_push_unique(values: string[], value: string): void {
  if (value === '') {
    return;
  }
  for (const existing of values) {
    if (existing === value) {
      return;
    }
  }
  values.push(value);
}

function hs_game_get_screen_size(screen: ISGROScreen): { width: number; height: number } {
  const width = screen.GetWidth();
  const height = screen.GetHeight();
  if (width <= 0 || height <= 0) {
    return {
      width: 1920,
      height: 1080,
    };
  }
  return { width, height };
}

function hs_game_get_screen_width(): number {
  return 1920;
}

function hs_game_get_screen_height(): number {
  return 1080;
}

class RokuGameScreen implements GameScreen {
  constructor(
    private readonly screen: ISGROScreen,
    private readonly compositor: GameCompositor
  ) {}

  Clear(color?: number): void {
    this.screen.Clear(color === undefined ? 0x000000ff : color);
  }

  DrawLine(xStart: number, yStart: number, xEnd: number, yEnd: number, color: number): any {
    return this.screen.DrawLine(xStart, yStart, xEnd, yEnd, color);
  }

  DrawObject(x: number, y: number, source: any): boolean {
    return this.screen.DrawObject(x, y, source);
  }

  DrawPoint(x: number, y: number, size: number, color: number): any {
    return this.screen.DrawPoint(x, y, size, color);
  }

  DrawScaledObject(x: number, y: number, scaleX: number, scaleY: number, source: any): boolean {
    return this.screen.DrawScaledObject(x, y, scaleX, scaleY, source);
  }

  DrawRotatedObject(x: number, y: number, angle: number, source: GameDrawableSource): boolean {
    // Parity with the web bridge (WebDraw2D.DrawRotatedObject): web rotates
    // the image about the CENTER of its destination rect, positive angles
    // clockwise, with the unrotated top-left at (x, y). Roku's native
    // DrawRotatedObject instead rotates counterclockwise about the drawn
    // point (x, y) — the image's top-left corner — so a spinning sprite
    // orbits its corner and drifts across the screen (the OutRun steering
    // wheel bug). Convert center-pivot semantics to the native corner-pivot
    // call: negate the angle and place the corner where the center-pivot
    // rotation would put it.
    const width = source.GetWidth() as number;
    const height = source.GetHeight() as number;
    const radians = angle * Math.PI / 180;
    const cosA = Math.cos(radians);
    const sinA = Math.sin(radians);
    const halfW = width / 2;
    const halfH = height / 2;
    const cornerX = x + halfW - (halfW * cosA - halfH * sinA);
    const cornerY = y + halfH - (halfW * sinA + halfH * cosA);
    return this.screen.DrawRotatedObject(Math.round(cornerX), Math.round(cornerY), -angle, source);
  }

  DrawText(text: string, x: number, y: number, color: number, font: unknown): boolean {
    return this.screen.DrawText(text, x, y, color, font);
  }

  DrawRect(x: number, y: number, width: number, height: number, color: number): boolean {
    return this.screen.DrawRect(x, y, width, height, color);
  }

  GetCompositor(): GameCompositor {
    return this.compositor;
  }

  Present(): void {
    this.screen.SwapBuffers();
  }

  Finish(): any {
    return this.screen.Finish();
  }

  GetAlphaEnable(): boolean {
    return this.screen.GetAlphaEnable();
  }

  GetByteArray(x: number, y: number, width: number, height: number): any {
    return this.screen.GetByteArray(x, y, width, height);
  }

  GetMessagePort(): any {
    return this.screen.GetMessagePort();
  }

  GetPng(x: number, y: number, width: number, height: number): any {
    return this.screen.GetPng(x, y, width, height);
  }

  GetWidth(): number {
    return this.screen.GetWidth ? this.screen.GetWidth() : hs_game_get_screen_width();
  }

  GetHeight(): number {
    return this.screen.GetHeight ? this.screen.GetHeight() : hs_game_get_screen_height();
  }

  SetAlphaEnable(enable: boolean): any {
    return this.screen.SetAlphaEnable(enable);
  }

  SetMessagePort(port: any): any {
    return this.screen.SetMessagePort(port);
  }

  SwapBuffers(): any {
    return this.screen.SwapBuffers();
  }
}
