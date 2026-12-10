import type { AudioManager } from '@hs-src/hosanna-game/audio/AudioManager';
import type { Hs2dControlInputManager } from '@hs-src/hosanna-game/control';
import type { GameController } from '@hs-src/hosanna-game/core/types';
import type { Hs2dGame } from '@hs-src/hosanna-game/hosanna2d/game';
import type { Hs2dSettingsData } from '@hs-src/hosanna-game/settings';

export interface GameExampleAppConfig {
  get<T>(key: string): T;
}

export interface GameExampleAssetBundleState {
  bundleId: string;
  manifestUrl: string;
  state: 'not-loaded' | 'loading' | 'ready' | 'failed';
  manifest?: unknown;
  error?: string;
}

export interface GameExampleContext {
  screenWidth: number;
  screenHeight: number;
  targetProfile: string;
  appConfig?: GameExampleAppConfig;
  appConfigPath?: string;
  activeGameAppConfigPath?: string;
  assetBundles: GameExampleAssetBundleState[];
  audioManager: AudioManager;
  controlManager?: Hs2dControlInputManager;
  settings: Hs2dSettingsData;
  menuPageIndex?: number;
  setMenuPageIndex?: (pageIndex: number) => void;
  navigateToGame: (id: string) => void;
  navigateToMenu: (message?: string) => void;
  navigateToSettings: () => void;
  /** Standalone games use this for Quit/Back without returning to a catalogue. */
  navigateToExit?: () => void;
  /** Persist a settings key (e.g. game progression like unlocked courses). */
  updateSetting: (key: string, value: unknown) => void;
}

export interface GameExampleDefinition {
  id: string;
  label: string;
  description: string;
  overview?: string;
  screenshotUri?: string;
  logoUri?: string;
  /** Art id in the core menu bundle (screenshots/logos); defaults to the game id. */
  artId?: string;
  assetBundleId?: string;
  appConfig?: string;
  createController: (context: GameExampleContext) => GameController;
  createGame: (context: GameExampleContext) => Hs2dGame;
}
