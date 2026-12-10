export const HOSANARIO_ASSET_ROOT = 'pkg:/asset-bundles/hosanario/images/';
export const HOSANARIO_AUDIO_ROOT = 'pkg:/asset-bundles/hosanario/audio/';
export const HOSANARIO_LEVEL_ROOT = 'pkg:/asset-bundles/hosanario/levels/';

/**
 * Fallback pkg URIs + asset-bundle keys (the names in asset-bundle.json).
 * The scene resolves bundle keys first and falls back to the pkg URI.
 */
export const HOSANARIO_ASSETS = {
  bundleId: 'hosanario',
  sky: `${HOSANARIO_ASSET_ROOT}sky.png`,
  skyBundleKey: 'sky',
  hillsStrip: `${HOSANARIO_ASSET_ROOT}hills-strip.png`,
  hillsStripBundleKey: 'hills-strip',
  cloudsStrip: `${HOSANARIO_ASSET_ROOT}clouds-strip.png`,
  cloudsStripBundleKey: 'clouds-strip',
  waterStrip: `${HOSANARIO_ASSET_ROOT}water-strip.png`,
  waterStripBundleKey: 'water-strip',
  tileAtlas: `${HOSANARIO_ASSET_ROOT}tile-atlas.png`,
  tileAtlasBundleKey: 'tile-atlas',
  playerAtlas: `${HOSANARIO_ASSET_ROOT}player-atlas.png`,
  playerAtlasBundleKey: 'player-atlas',
  coin: `${HOSANARIO_ASSET_ROOT}coin.png`,
  coinBundleKey: 'coin',
  enemyAtlas: `${HOSANARIO_ASSET_ROOT}enemy-atlas.png`,
  enemyAtlasBundleKey: 'enemy-atlas',
  walker: `${HOSANARIO_ASSET_ROOT}enemy-walker.png`,
  walkerBundleKey: 'enemy.walker',
  flyer: `${HOSANARIO_ASSET_ROOT}enemy-flyer.png`,
  flyerBundleKey: 'enemy.flyer',
  goal: `${HOSANARIO_ASSET_ROOT}goal.png`,
  goalBundleKey: 'goal',
  checkpoint: `${HOSANARIO_ASSET_ROOT}checkpoint.png`,
  checkpointBundleKey: 'checkpoint',
  platform: `${HOSANARIO_ASSET_ROOT}platform.png`,
  platformBundleKey: 'platform',
  level1: `${HOSANARIO_LEVEL_ROOT}level-1.json`,
  level1BundleKey: 'hosanario.levels.level-1',
  musicSoundKey: 'hosanario.music',
};

/** One entry per playable level; drives both the chooser menu and the scene's level manager. */
export interface HosanarioLevelEntry {
  id: string;
  name: string;
  /** 1-based number handed to Hs2dLevelManager.loadLevel. */
  levelNumber: number;
  assetKey: string;
  fallbackUri: string;
}

export const HOSANARIO_LEVELS: HosanarioLevelEntry[] = [
  { id: 'level-1', name: 'Sunny Meadow', levelNumber: 1, assetKey: 'hosanario.levels.level-1', fallbackUri: `${HOSANARIO_LEVEL_ROOT}level-1.json` },
  { id: 'level-2', name: 'Cliffside Climb', levelNumber: 2, assetKey: 'hosanario.levels.level-2', fallbackUri: `${HOSANARIO_LEVEL_ROOT}level-2.json` },
  { id: 'level-3', name: 'Chasm Crossing', levelNumber: 3, assetKey: 'hosanario.levels.level-3', fallbackUri: `${HOSANARIO_LEVEL_ROOT}level-3.json` },
];

export interface HosanarioLevelMenuItem {
  id: string;
  text: string;
}

/** Title-menu entries (one per level) for the level chooser. */
export function getHosanarioLevelMenuItems(): HosanarioLevelMenuItem[] {
  const items: HosanarioLevelMenuItem[] = [];
  for (let i = 0; i < HOSANARIO_LEVELS.length; i++) {
    items.push({ id: HOSANARIO_LEVELS[i].id, text: HOSANARIO_LEVELS[i].name });
  }
  return items;
}

/** Resolves a chooser item id back to its 0-based level index; unknown ids fall back to the first level. */
export function getHosanarioLevelIndexForId(id: string | undefined): number {
  for (let i = 0; i < HOSANARIO_LEVELS.length; i++) {
    if (HOSANARIO_LEVELS[i].id === id) {
      return i;
    }
  }
  return 0;
}

export const HOSANARIO_AUDIO = {
  jump: `${HOSANARIO_AUDIO_ROOT}jump.wav`,
  land: `${HOSANARIO_AUDIO_ROOT}land.wav`,
  stomp: `${HOSANARIO_AUDIO_ROOT}stomp.wav`,
  death: `${HOSANARIO_AUDIO_ROOT}death.wav`,
  coin: `${HOSANARIO_AUDIO_ROOT}coin.wav`,
  win: `${HOSANARIO_AUDIO_ROOT}win.wav`,
  checkpoint: `${HOSANARIO_AUDIO_ROOT}checkpoint.wav`,
  lifeLost: `${HOSANARIO_AUDIO_ROOT}life-lost.wav`,
  gameOver: `${HOSANARIO_AUDIO_ROOT}game-over.wav`,
  music: `${HOSANARIO_AUDIO_ROOT}music.mp3`,
};
