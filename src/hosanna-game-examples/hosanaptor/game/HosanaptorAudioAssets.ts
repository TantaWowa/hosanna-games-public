// Audio asset manifest for the Hosanaptor shoot-em-up rig.
//
// This is the single source of truth that maps every game event to a sound file and a
// base volume (0..100, the native Roku/Web audio scale). The runtime player lives in
// src/hosanna-game-examples/hosanaptor/HosanaptorGameAudio.ts; the game/controller only
// ever references the string ids below.
//
// IMPORTANT - asset files: the generated clips are expected under
//   pkg:/asset-bundles/hosanaptor/audio/sfx/<name>.wav    (short one-shot effects)
//   pkg:/asset-bundles/hosanaptor/audio/music/<name>.mp3  (logical background track ids)
// Roku standalone resolves music ids to hosted MP3 streams so music can use roAudioPlayer
// and mix with local roAudioResource SFX without bundling the large music files.
// If your generated filenames differ, edit ONLY this file - no other code references the
// raw paths. Keep short SFX packaged in asset-bundles/hosanaptor and keep large music
// tracks hosted remotely.
//
// Transpiler note (this compiles to BrightScript for Roku): keep everything here as plain
// string/number literals - no reserved identifiers, no null (use undefined), no NaN.

export const HOSANAPTOR_SFX_ROOT = 'pkg:/asset-bundles/hosanaptor/audio/sfx/';
export const HOSANAPTOR_MUSIC_ROOT = 'pkg:/asset-bundles/hosanaptor/audio/music/';
export const HOSANAPTOR_REMOTE_MUSIC_ROOT = 'https://hosanna-game-assets.vercel.app/games/hosanaptor/v1/audio/music/';

// Every discrete sound effect the game can emit. Add new ids here (and a matching entry
// in HOSANAPTOR_SFX) - the union keeps the game push-sites and the player in lockstep.
export type HosanaptorSfxId =
  // Player weapons
  | 'blasterFire'
  | 'spreadFire'
  | 'missileLaunch'
  | 'missileImpact'
  | 'laserStart'
  | 'laserLoop'
  // Enemies / boss
  | 'enemyHit'
  | 'enemyExplode'
  | 'bossHit'
  | 'bossExplode'
  | 'bossAlarm'
  | 'bossPhase'
  // Player defense / status
  | 'nukeBlast'
  | 'shieldAbsorb'
  | 'playerHit'
  | 'playerDeath'
  | 'lowHealth'
  // Pickups / scoring
  | 'coinPickup'
  | 'powerPickup'
  | 'repairPickup'
  | 'nukePickup'
  | 'laserPickup'
  | 'powerupExpire'
  | 'comboUp'
  // Menu / shop UI
  | 'menuMove'
  | 'menuConfirm'
  | 'menuBack'
  | 'shopBuy'
  | 'shopDenied'
  // Run flow
  | 'levelStart'
  | 'levelClear'
  | 'gameWin'
  | 'resultsSting';

// Background music tracks, keyed per campaign level so every stage can have its own
// identity as the player moves from orbit into the alien fleet.
export type HosanaptorMusicId =
  | 'menu'
  | 'shop'
  | 'level1'
  | 'level2'
  | 'level3'
  | 'level4'
  | 'level5'
  | 'level6'
  | 'level7'
  | 'level8'
  | 'level9'
  | 'boss';

export interface HosanaptorSfxEntry {
  uri: string;
  // Base playback volume on the native 0..100 scale, before the master/SFX multipliers.
  volume: number;
}

export interface HosanaptorMusicEntry {
  uri: string;
  volume: number;
  durationMs: number;
}

const sfx = (file: string, volume: number): HosanaptorSfxEntry => ({
  uri: `${HOSANAPTOR_SFX_ROOT}${file}`,
  volume,
});

const music = (file: string, volume: number, durationMs: number): HosanaptorMusicEntry => ({
  uri: `${HOSANAPTOR_MUSIC_ROOT}${file}`,
  volume,
  durationMs,
});

// Event -> file + base volume. Volumes are tuned so rapid-fire effects (blaster) sit low
// and rare punches (boss explode, nuke) sit loud; adjust freely.
export const HOSANAPTOR_SFX: Record<HosanaptorSfxId, HosanaptorSfxEntry> = {
  blasterFire: sfx('sfx_fire_blaster.wav', 50),
  spreadFire: sfx('sfx_fire_spread.wav', 50),
  missileLaunch: sfx('sfx_missile_launch.wav', 34),
  missileImpact: sfx('sfx_missile_impact.wav', 70),
  laserStart: sfx('sfx_laser_start.wav', 36),
  laserLoop: sfx('sfx_laser_loop.wav', 30),

  enemyHit: sfx('sfx_enemy_hit.wav', 65),
  enemyExplode: sfx('sfx_enemy_explode.wav', 68),
  bossHit: sfx('sfx_boss_hit.wav', 34),
  bossExplode: sfx('sfx_boss_explode.wav', 60),
  bossAlarm: sfx('sfx_boss_alarm.wav', 50),
  bossPhase: sfx('sfx_boss_phase.wav', 48),

  nukeBlast: sfx('sfx_nuke_blast.wav', 80),
  shieldAbsorb: sfx('sfx_shield_absorb.wav', 40),
  playerHit: sfx('sfx_player_hit.wav', 46),
  playerDeath: sfx('sfx_player_death.wav', 58),
  lowHealth: sfx('sfx_low_health.wav', 70),

  coinPickup: sfx('sfx_coin.wav', 75),
  powerPickup: sfx('sfx_pickup_power.wav', 40),
  repairPickup: sfx('sfx_pickup_repair.wav', 40),
  nukePickup: sfx('sfx_pickup_nuke.wav', 42),
  laserPickup: sfx('sfx_pickup_laser.wav', 42),
  powerupExpire: sfx('sfx_powerup_expire.wav', 34),
  comboUp: sfx('sfx_combo_up.wav', 32),

  menuMove: sfx('sfx_menu_move.wav', 80),
  menuConfirm: sfx('sfx_menu_confirm.wav', 40),
  menuBack: sfx('sfx_menu_back.wav', 36),
  shopBuy: sfx('sfx_shop_buy.wav', 44),
  shopDenied: sfx('sfx_shop_denied.wav', 65),

  levelStart: sfx('sfx_level_start.wav', 50),
  levelClear: sfx('sfx_level_clear.wav', 52),
  gameWin: sfx('sfx_game_win.wav', 60),
  resultsSting: sfx('sfx_results_sting.wav', 48),
};

// Menu/campaign phase -> looping track.
export const HOSANAPTOR_MUSIC: Record<HosanaptorMusicId, HosanaptorMusicEntry> = {
  menu: music('mus_menu_orbit_loop.mp3', 68, 150016),
  shop: music('mus_shop_hangar_upgrade_loop.mp3', 68, 245013),
  level1: music('levels/level-01-adventure.m4a', 76, 180000),
  level2: music('levels/level-02-suspense.m4a', 76, 180000),
  level3: music('levels/level-03-heavy-metal.m4a', 78, 180000),
  level4: music('levels/level-04-adrenaline.m4a', 78, 180000),
  level5: music('levels/level-05-alien-core.m4a', 76, 180000),
  level6: music('levels/level-06-industrial-siege.m4a', 80, 180000),
  level7: music('levels/level-07-dark-space.m4a', 76, 180000),
  level8: music('levels/level-08-alien-escalation.m4a', 78, 180000),
  level9: music('levels/level-09-battlefront.m4a', 80, 180000),
  boss: music('levels/level-10-final-boss.m4a', 84, 180000),
};

// All ids, handy for preloading and for tests that assert every entry is wired.
export const HOSANAPTOR_SFX_IDS: HosanaptorSfxId[] = Object.keys(HOSANAPTOR_SFX) as HosanaptorSfxId[];
export const HOSANAPTOR_MUSIC_IDS: HosanaptorMusicId[] = Object.keys(HOSANAPTOR_MUSIC) as HosanaptorMusicId[];

export function getHosanaptorRemoteMusicUrl(id: HosanaptorMusicId): string {
  const uri = HOSANAPTOR_MUSIC[id].uri;
  if (uri.indexOf(HOSANAPTOR_MUSIC_ROOT) !== 0) {
    return uri;
  }
  return HOSANAPTOR_REMOTE_MUSIC_ROOT + uri.substring(HOSANAPTOR_MUSIC_ROOT.length);
}
