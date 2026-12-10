export const HOSANAPTOR_ASSET_ROOT = 'pkg:/asset-bundles/hosanaptor/images/';
export const HOSANAPTOR_RUNTIME_ASSET_ROOT = `${HOSANAPTOR_ASSET_ROOT}runtime/`;
export const HOSANAPTOR_RUNTIME_SPRITE_ROOT = `${HOSANAPTOR_RUNTIME_ASSET_ROOT}sprites/`;
export const HOSANAPTOR_RUNTIME_BACKDROP_ROOT = `${HOSANAPTOR_RUNTIME_ASSET_ROOT}backdrops/`;
export const HOSANAPTOR_RUNTIME_FX_ROOT = `${HOSANAPTOR_RUNTIME_ASSET_ROOT}fx/`;
export const HOSANAPTOR_REMOTE_IMAGE_ROOT = 'https://hosanna-game-assets.vercel.app/games/hosanaptor/v1/images/';

// Parallax backdrop color theme per campaign stretch; selects the nebula overlay pair.
export type HosanaptorBackdropTheme = 'blue' | 'violet' | 'teal' | 'ember';

export function getHosanaptorBackdropTheme(level: number): HosanaptorBackdropTheme {
  if (level >= 9) return 'ember';
  if (level >= 7) return 'teal';
  if (level >= 4) return 'violet';
  return 'blue';
}


export const HOSANAPTOR_ASSETS = {
  // One background per level (1..10); the rig clamps to this list by level.
  backgrounds: [
    `${HOSANAPTOR_RUNTIME_ASSET_ROOT}background-1.jpg`,
    `${HOSANAPTOR_RUNTIME_ASSET_ROOT}background-2.jpg`,
    `${HOSANAPTOR_RUNTIME_ASSET_ROOT}background-3.jpg`,
    `${HOSANAPTOR_RUNTIME_ASSET_ROOT}background-4.jpg`,
    `${HOSANAPTOR_RUNTIME_ASSET_ROOT}background-5.jpg`,
    `${HOSANAPTOR_RUNTIME_ASSET_ROOT}background-6.jpg`,
    `${HOSANAPTOR_RUNTIME_ASSET_ROOT}background-7.jpg`,
    `${HOSANAPTOR_RUNTIME_ASSET_ROOT}background-8.jpg`,
    `${HOSANAPTOR_RUNTIME_ASSET_ROOT}background-9.jpg`,
    `${HOSANAPTOR_RUNTIME_ASSET_ROOT}background-10.jpg`,
  ],
  player: `${HOSANAPTOR_RUNTIME_SPRITE_ROOT}player.png`,
  playerShield: `${HOSANAPTOR_RUNTIME_SPRITE_ROOT}player-shield.png`,
  playerTurrets: `${HOSANAPTOR_RUNTIME_SPRITE_ROOT}player-turrets.png`,
  playerShieldTurrets: `${HOSANAPTOR_RUNTIME_SPRITE_ROOT}player-shield-turrets.png`,
  playerHeavyArmor: `${HOSANAPTOR_RUNTIME_SPRITE_ROOT}player-heavy-armor.png`,
  playerEngineUpgrade: `${HOSANAPTOR_RUNTIME_SPRITE_ROOT}player-engine-upgrade.png`,
  playerLaserArray: `${HOSANAPTOR_RUNTIME_SPRITE_ROOT}player-laser-array.png`,
  playerFullUpgrade: `${HOSANAPTOR_RUNTIME_SPRITE_ROOT}player-full-upgrade.png`,
  playerBankLeft: `${HOSANAPTOR_RUNTIME_SPRITE_ROOT}left-bank.png`,
  playerBankRight: `${HOSANAPTOR_RUNTIME_SPRITE_ROOT}right-bank.png`,
  wingmanDrone: `${HOSANAPTOR_RUNTIME_SPRITE_ROOT}wingman-drone.png`,
  enemies: {
    scout: `${HOSANAPTOR_RUNTIME_SPRITE_ROOT}enemy-scout.png`,
    fighter: `${HOSANAPTOR_RUNTIME_SPRITE_ROOT}enemy-fighter.png`,
    gunship: `${HOSANAPTOR_RUNTIME_SPRITE_ROOT}enemy-gunship.png`,
    elite: `${HOSANAPTOR_RUNTIME_SPRITE_ROOT}enemy-elite-fighter.png`,
    kamikaze: `${HOSANAPTOR_RUNTIME_SPRITE_ROOT}enemy-kamikaze.png`,
    mine: `${HOSANAPTOR_RUNTIME_SPRITE_ROOT}enemy-mine.png`,
    orb: `${HOSANAPTOR_RUNTIME_SPRITE_ROOT}enemy-orb.png`,
    splitter: `${HOSANAPTOR_RUNTIME_SPRITE_ROOT}enemy-splitter.png`,
    turret: `${HOSANAPTOR_RUNTIME_SPRITE_ROOT}ground-turret.png`,
    tank: `${HOSANAPTOR_RUNTIME_SPRITE_ROOT}ground-tank.png`,
    bunker: `${HOSANAPTOR_RUNTIME_SPRITE_ROOT}ground-bunker.png`,
    sam: `${HOSANAPTOR_RUNTIME_SPRITE_ROOT}ground-sam.png`,
    boss: `${HOSANAPTOR_RUNTIME_SPRITE_ROOT}boss-carrier.png`,
  },
  // Distinct boss art per guardian level (3/6/9) and the final boss (10) plus its
  // enraged low-HP variant.
  bosses: {
    carrier: `${HOSANAPTOR_RUNTIME_SPRITE_ROOT}boss-carrier.png`,
    warstation: `${HOSANAPTOR_RUNTIME_SPRITE_ROOT}boss-warstation.png`,
    dreadnought: `${HOSANAPTOR_RUNTIME_SPRITE_ROOT}boss-dreadnought.png`,
    mothership: `${HOSANAPTOR_RUNTIME_SPRITE_ROOT}boss-mothership.png`,
    mothershipEnraged: `${HOSANAPTOR_RUNTIME_SPRITE_ROOT}boss-mothership-enraged.png`,
  },
  playerShot: `${HOSANAPTOR_RUNTIME_SPRITE_ROOT}player-shot.png`,
  enemyShot: `${HOSANAPTOR_RUNTIME_SPRITE_ROOT}enemy-shot.png`,
  enemyShotHeavy: `${HOSANAPTOR_RUNTIME_SPRITE_ROOT}enemy-shot-heavy.png`,
  bossShot: `${HOSANAPTOR_RUNTIME_SPRITE_ROOT}boss-shot.png`,
  shieldFx: `${HOSANAPTOR_RUNTIME_SPRITE_ROOT}shield-fx.png`,
  missile: `${HOSANAPTOR_RUNTIME_SPRITE_ROOT}missile.png`,
  pickups: {
    power: `${HOSANAPTOR_RUNTIME_SPRITE_ROOT}pickup-power.png`,
    repair: `${HOSANAPTOR_RUNTIME_SPRITE_ROOT}pickup-repair.png`,
    nuke: `${HOSANAPTOR_RUNTIME_SPRITE_ROOT}bomb.png`,
    // Dedicated laser gun-package art (cyan energy cell), distinct from the power canister.
    laser: `${HOSANAPTOR_RUNTIME_SPRITE_ROOT}pickup-laser.png`,
    // Rocket gun-package (temporary rocket pods). Reuses the missile art at pickup size
    // so the drop reads as "rockets" until dedicated pickup-rocket art is generated.
    rocket: `${HOSANAPTOR_RUNTIME_SPRITE_ROOT}missile.png`,
    // Credit coin: a dedicated gold-coin sprite so it reads clearly as a collectible
    // token, visually distinct from the canister-shaped gun packages.
    coin: `${HOSANAPTOR_RUNTIME_SPRITE_ROOT}pickup-coin.png`,
  },
  menuIcons: {
    play: `${HOSANAPTOR_RUNTIME_SPRITE_ROOT}menu-play.png`,
    load: `${HOSANAPTOR_RUNTIME_SPRITE_ROOT}menu-load.png`,
    settings: `${HOSANAPTOR_RUNTIME_SPRITE_ROOT}menu-settings.png`,
    resume: `${HOSANAPTOR_RUNTIME_SPRITE_ROOT}menu-resume.png`,
    difficulty: `${HOSANAPTOR_RUNTIME_SPRITE_ROOT}menu-difficulty.png`,
    sfx: `${HOSANAPTOR_RUNTIME_SPRITE_ROOT}menu-sfx.png`,
    fxVolume: `${HOSANAPTOR_RUNTIME_SPRITE_ROOT}menu-fx-volume.png`,
    music: `${HOSANAPTOR_RUNTIME_SPRITE_ROOT}menu-music.png`,
    musicVolume: `${HOSANAPTOR_RUNTIME_SPRITE_ROOT}menu-music-volume.png`,
    back: `${HOSANAPTOR_RUNTIME_SPRITE_ROOT}menu-back.png`,
  },
  shopIcons: {
    fireRate: `${HOSANAPTOR_RUNTIME_SPRITE_ROOT}shop-fire-rate.png`,
    weapon: `${HOSANAPTOR_RUNTIME_SPRITE_ROOT}shop-weapon-array.png`,
    rocketPods: `${HOSANAPTOR_RUNTIME_SPRITE_ROOT}shop-rocket-pods.png`,
    wingman: `${HOSANAPTOR_RUNTIME_SPRITE_ROOT}shop-wingman-drone.png`,
    laser: `${HOSANAPTOR_RUNTIME_SPRITE_ROOT}shop-laser-beam.png`,
    hull: `${HOSANAPTOR_RUNTIME_SPRITE_ROOT}shop-hull-plating.png`,
    shield: `${HOSANAPTOR_RUNTIME_SPRITE_ROOT}shop-energy-shield.png`,
    engine: `${HOSANAPTOR_RUNTIME_SPRITE_ROOT}shop-engines.png`,
    nuke: `${HOSANAPTOR_RUNTIME_SPRITE_ROOT}shop-nuke-bay.png`,
    pierce: `${HOSANAPTOR_RUNTIME_SPRITE_ROOT}shop-piercing-rounds.png`,
    magnet: `${HOSANAPTOR_RUNTIME_SPRITE_ROOT}shop-coin-magnet.png`,
    revive: `${HOSANAPTOR_RUNTIME_SPRITE_ROOT}shop-phoenix-core.png`,
    launch: `${HOSANAPTOR_RUNTIME_SPRITE_ROOT}shop-launch.png`,
  },
  explosions: [
    `${HOSANAPTOR_RUNTIME_SPRITE_ROOT}explosion-1.png`,
    `${HOSANAPTOR_RUNTIME_SPRITE_ROOT}explosion-2.png`,
    `${HOSANAPTOR_RUNTIME_SPRITE_ROOT}explosion-3.png`,
    `${HOSANAPTOR_RUNTIME_SPRITE_ROOT}explosion-4.png`,
    `${HOSANAPTOR_RUNTIME_SPRITE_ROOT}explosion-5.png`,
  ],
  // Generated parallax art (scripts/generate-hosanaptor-backdrops.mjs). Two nebula
  // overlay variants per theme (stage A/B within a level) plus drifting set pieces.
  nebulae: {
    blue: [`${HOSANAPTOR_RUNTIME_BACKDROP_ROOT}nebula-blue-a.png`, `${HOSANAPTOR_RUNTIME_BACKDROP_ROOT}nebula-blue-b.png`],
    violet: [`${HOSANAPTOR_RUNTIME_BACKDROP_ROOT}nebula-violet-a.png`, `${HOSANAPTOR_RUNTIME_BACKDROP_ROOT}nebula-violet-b.png`],
    teal: [`${HOSANAPTOR_RUNTIME_BACKDROP_ROOT}nebula-teal-a.png`, `${HOSANAPTOR_RUNTIME_BACKDROP_ROOT}nebula-teal-b.png`],
    ember: [`${HOSANAPTOR_RUNTIME_BACKDROP_ROOT}nebula-ember-a.png`, `${HOSANAPTOR_RUNTIME_BACKDROP_ROOT}nebula-ember-b.png`],
  },
  // Soft horizontal cloud bands that ride on the background tile seam (one per theme).
  seamWisps: {
    blue: `${HOSANAPTOR_RUNTIME_BACKDROP_ROOT}seam-wisp-blue.png`,
    violet: `${HOSANAPTOR_RUNTIME_BACKDROP_ROOT}seam-wisp-violet.png`,
    teal: `${HOSANAPTOR_RUNTIME_BACKDROP_ROOT}seam-wisp-teal.png`,
    ember: `${HOSANAPTOR_RUNTIME_BACKDROP_ROOT}seam-wisp-ember.png`,
  },
  fx: {
    debrisSheet: `${HOSANAPTOR_RUNTIME_FX_ROOT}fx-debris-sheet.png`,
    telegraphGlow: `${HOSANAPTOR_RUNTIME_FX_ROOT}fx-telegraph-glow.png`,
    vignette: `${HOSANAPTOR_RUNTIME_FX_ROOT}fx-vignette.png`,
    // Four native-alpha raptor engine exhaust frames, drawn under the player ship.
    flames: [
      `${HOSANAPTOR_RUNTIME_FX_ROOT}fx-flame-v2-1.png`,
      `${HOSANAPTOR_RUNTIME_FX_ROOT}fx-flame-v2-2.png`,
      `${HOSANAPTOR_RUNTIME_FX_ROOT}fx-flame-v2-3.png`,
      `${HOSANAPTOR_RUNTIME_FX_ROOT}fx-flame-v2-4.png`,
    ],
    // Small 4-point glint shown where shots connect with an enemy.
    hitSpark: `${HOSANAPTOR_RUNTIME_FX_ROOT}fx-hit-spark.png`,
    // Solid (undimmed) rock art for collidable asteroid hazards.
    rocks: [`${HOSANAPTOR_RUNTIME_FX_ROOT}fx-rock-1.png`, `${HOSANAPTOR_RUNTIME_FX_ROOT}fx-rock-2.png`],
    // Large collidable hulks: two shaded boulders plus three planetoids.
    hulks: [
      `${HOSANAPTOR_RUNTIME_FX_ROOT}fx-hulk-1.png`,
      `${HOSANAPTOR_RUNTIME_FX_ROOT}fx-hulk-2.png`,
      `${HOSANAPTOR_RUNTIME_FX_ROOT}fx-hulk-3.png`,
      `${HOSANAPTOR_RUNTIME_FX_ROOT}fx-hulk-4.png`,
      `${HOSANAPTOR_RUNTIME_FX_ROOT}fx-hulk-5.png`,
    ],
  },
};

export type HosanaptorAssetGroup = 'boot' | 'level-2' | 'level-3' | 'levels-4-6' | 'levels-7-10';

export function getHosanaptorBossAssetUrisForLevel(level: number): string[] {
  if (level >= 10) {
    return [
      HOSANAPTOR_ASSETS.backgrounds[9],
      HOSANAPTOR_ASSETS.bosses.mothership,
      HOSANAPTOR_ASSETS.bosses.mothershipEnraged,
      HOSANAPTOR_ASSETS.bossShot,
    ];
  }
  if (level >= 9) {
    return [
      HOSANAPTOR_ASSETS.backgrounds[8],
      HOSANAPTOR_ASSETS.bosses.warstation,
      HOSANAPTOR_ASSETS.bossShot,
    ];
  }
  if (level >= 6) {
    return [
      HOSANAPTOR_ASSETS.backgrounds[5],
      HOSANAPTOR_ASSETS.bosses.dreadnought,
      HOSANAPTOR_ASSETS.bossShot,
    ];
  }
  return [
    HOSANAPTOR_ASSETS.backgrounds[2],
    HOSANAPTOR_ASSETS.bosses.carrier,
    HOSANAPTOR_ASSETS.bossShot,
  ];
}

function getCommonGameplayAssets(): string[] {
  return [
    HOSANAPTOR_ASSETS.player,
    HOSANAPTOR_ASSETS.playerShield,
    HOSANAPTOR_ASSETS.playerTurrets,
    HOSANAPTOR_ASSETS.playerShieldTurrets,
    HOSANAPTOR_ASSETS.playerHeavyArmor,
    HOSANAPTOR_ASSETS.playerEngineUpgrade,
    HOSANAPTOR_ASSETS.playerLaserArray,
    HOSANAPTOR_ASSETS.playerFullUpgrade,
    HOSANAPTOR_ASSETS.playerBankLeft,
    HOSANAPTOR_ASSETS.playerBankRight,
    HOSANAPTOR_ASSETS.wingmanDrone,
    HOSANAPTOR_ASSETS.playerShot,
    HOSANAPTOR_ASSETS.enemyShot,
    HOSANAPTOR_ASSETS.enemyShotHeavy,
    HOSANAPTOR_ASSETS.bossShot,
    HOSANAPTOR_ASSETS.missile,
    HOSANAPTOR_ASSETS.shieldFx,
    HOSANAPTOR_ASSETS.enemies.scout,
    HOSANAPTOR_ASSETS.enemies.fighter,
    ...Object.values(HOSANAPTOR_ASSETS.pickups),
    ...HOSANAPTOR_ASSETS.explosions,
  ];
}

export function getHosanaptorAssetGroupUris(group: HosanaptorAssetGroup): string[] {
  if (group === 'boot') {
    return [
      HOSANAPTOR_ASSETS.backgrounds[0],
      ...getCommonGameplayAssets(),
      ...Object.values(HOSANAPTOR_ASSETS.menuIcons),
      ...Object.values(HOSANAPTOR_ASSETS.shopIcons),
      ...HOSANAPTOR_ASSETS.nebulae.blue,
      HOSANAPTOR_ASSETS.seamWisps.blue,
      HOSANAPTOR_ASSETS.fx.telegraphGlow,
      HOSANAPTOR_ASSETS.fx.vignette,
      HOSANAPTOR_ASSETS.fx.debrisSheet,
      ...HOSANAPTOR_ASSETS.fx.flames,
      HOSANAPTOR_ASSETS.fx.hitSpark,
      ...HOSANAPTOR_ASSETS.fx.rocks,
      ...HOSANAPTOR_ASSETS.fx.hulks,
    ];
  }
  if (group === 'level-2') {
    return [
      HOSANAPTOR_ASSETS.backgrounds[1],
      HOSANAPTOR_ASSETS.enemies.gunship,
      HOSANAPTOR_ASSETS.enemies.turret,
      HOSANAPTOR_ASSETS.enemies.tank,
      HOSANAPTOR_ASSETS.enemies.bunker,
      HOSANAPTOR_ASSETS.enemies.sam,
    ];
  }
  if (group === 'level-3') {
    return [HOSANAPTOR_ASSETS.backgrounds[2], HOSANAPTOR_ASSETS.bosses.carrier, HOSANAPTOR_ASSETS.enemies.gunship];
  }
  if (group === 'levels-4-6') {
    return [
      HOSANAPTOR_ASSETS.backgrounds[3],
      HOSANAPTOR_ASSETS.backgrounds[4],
      HOSANAPTOR_ASSETS.backgrounds[5],
      HOSANAPTOR_ASSETS.enemies.kamikaze,
      HOSANAPTOR_ASSETS.enemies.orb,
      HOSANAPTOR_ASSETS.enemies.elite,
      HOSANAPTOR_ASSETS.enemies.splitter,
      HOSANAPTOR_ASSETS.bosses.dreadnought,
      ...HOSANAPTOR_ASSETS.nebulae.violet,
      HOSANAPTOR_ASSETS.seamWisps.violet,
    ];
  }
  return [
    HOSANAPTOR_ASSETS.backgrounds[6],
    HOSANAPTOR_ASSETS.backgrounds[7],
    HOSANAPTOR_ASSETS.backgrounds[8],
    HOSANAPTOR_ASSETS.backgrounds[9],
    HOSANAPTOR_ASSETS.enemies.mine,
    HOSANAPTOR_ASSETS.bosses.warstation,
    HOSANAPTOR_ASSETS.bosses.mothership,
    HOSANAPTOR_ASSETS.bosses.mothershipEnraged,
    ...HOSANAPTOR_ASSETS.nebulae.teal,
    ...HOSANAPTOR_ASSETS.nebulae.ember,
    HOSANAPTOR_ASSETS.seamWisps.teal,
    HOSANAPTOR_ASSETS.seamWisps.ember,
  ];
}

export function getHosanaptorAssetGroupsForLevel(level: number): HosanaptorAssetGroup[] {
  if (level <= 1) return ['boot'];
  if (level === 2) return ['level-2'];
  if (level === 3) return ['level-3'];
  if (level <= 6) return ['levels-4-6'];
  return ['levels-7-10'];
}

export const HOSANAPTOR_ASSET_URIS: string[] = [
  ...getHosanaptorAssetGroupUris('boot'),
  ...getHosanaptorAssetGroupUris('level-2'),
  ...getHosanaptorAssetGroupUris('level-3'),
  ...getHosanaptorAssetGroupUris('levels-4-6'),
  ...getHosanaptorAssetGroupUris('levels-7-10'),
];

export function getHosanaptorRemoteImageUrl(uri: string): string {
  if (uri.indexOf(HOSANAPTOR_ASSET_ROOT) !== 0) {
    return uri;
  }
  return HOSANAPTOR_REMOTE_IMAGE_ROOT + uri.substring(HOSANAPTOR_ASSET_ROOT.length);
}
