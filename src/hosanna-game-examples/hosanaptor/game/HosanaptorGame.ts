import type { HosanaptorSfxId } from './HosanaptorAudioAssets';

export type HosanaptorEnemyKind =
  | 'scout'
  | 'fighter'
  | 'gunship'
  | 'elite'
  | 'kamikaze'
  | 'mine'
  | 'orb'
  | 'splitter'
  | 'turret'
  | 'tank'
  | 'bunker'
  | 'sam'
  // Passive drifting rock from the asteroid-field set piece; rams, never shoots.
  | 'asteroid'
  // Indestructible meteor from the METEOR SHOWER set piece: rains fast on a diagonal,
  // rams the player on contact, never shoots, and CANNOT be shot down — pure dodge.
  | 'meteor'
  // Large drifting obstacle (planet / planetoid / derelict): slow, indestructible,
  // rams on contact, never shoots. "Planets" are terrain you fly around, not targets.
  | 'hulk'
  // Destructible weapon pod riding on a boss; killing both pods softens the boss.
  | 'bossTurret'
  | 'miniboss'
  | 'boss';
// Visual style of an enemy projectile so the renderer can pick the right shot sprite.
export type HosanaptorShotStyle = 'normal' | 'heavy' | 'boss';
export type HosanaptorBossKind = 'carrier' | 'dreadnought' | 'warstation' | 'mothership';
export type HosanaptorPickupKind = 'power' | 'repair' | 'nuke' | 'laser' | 'rocket' | 'coin';
export type HosanaptorPlayerFrame = 'center' | 'left' | 'right';
export type HosanaptorGameState = 'menu' | 'playing' | 'levelClear' | 'shop' | 'won' | 'dead' | 'paused' | 'results';
// How a run ended, shown on the results screen.
export type HosanaptorRunOutcome = 'won' | 'dead';
export type HosanaptorDifficulty = 'easy' | 'medium' | 'hard';
export type HosanaptorUpgradeId =
  | 'fireRate'
  | 'weapon'
  | 'rocketPods'
  | 'wingman'
  | 'laser'
  | 'hull'
  | 'shield'
  | 'engine'
  | 'nuke'
  | 'pierce'
  | 'magnet'
  | 'revive';
// The stat upgrades whose tier is stored directly. 'weapon' (permanent spread guns),
// 'laser', 'pierce' and 'revive' are tracked separately so pickups and the shop share one
// source of truth.
type HosanaptorStatUpgradeId = 'fireRate' | 'hull' | 'shield' | 'engine' | 'nuke' | 'magnet' | 'rocketPods' | 'wingman';

export interface HosanaptorInputState {
  left: boolean;
  right: boolean;
  up: boolean;
  down: boolean;
  fire: boolean;
  // True while the player is holding the fire button to build a charged shot; the shot
  // releases (if fully charged) on the frame this flips back to false.
  chargePressed?: boolean;
  movementScale?: number;
  touchTargetX?: number;
  touchTargetY?: number;
}

export interface HosanaptorRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface HosanaptorPlayerLoadoutSnapshot {
  fireRate: number;
  weapon: number;
  rocketPods: number;
  wingman: number;
  laser: number;
  hull: number;
  shield: number;
  engine: number;
  nuke: number;
  pierce: number;
  magnet: number;
  revive: number;
}

export interface HosanaptorPlayerSnapshot extends HosanaptorRect {
  hp: number;
  maxHp: number;
  frame: HosanaptorPlayerFrame;
  loadout: HosanaptorPlayerLoadoutSnapshot;
  // Effective weapon level used for firing/rendering: the higher of the permanent
  // (shop) tier and any temporary pickup boost currently active.
  weaponLevel: number;
  // Milliseconds remaining on a temporary weapon boost from a pickup (0 when the level
  // is permanent or no boost is active). Drives the HUD countdown.
  weaponTimerMs: number;
  // Whether the laser beam is currently firing (shop duty-cycle beam or temporary pickup).
  laser: boolean;
  // Milliseconds remaining on the currently-firing beam (pickup countdown, or time left
  // in the shop laser's ON window). 0 when the beam is not firing.
  laserTimerMs: number;
  // Milliseconds until the shop-laser duty-cycle beam re-fires. 0 when firing, when the
  // laser upgrade is not owned, or while a temporary pickup laser is active.
  laserCooldownMs: number;
  // Milliseconds until the next rocket salvo. 0 when ready or when no rocket pods are
  // online (shop tier or temporary pickup). Drives the HUD cooldown ring.
  rocketCooldownMs: number;
  // The full length of the current rocket cooldown window (what rocketCooldownMs counts
  // down from), so the HUD can show a fraction without duplicating the fire formula.
  rocketCooldownMaxMs: number;
  // Milliseconds remaining on a temporary rocket-pod pickup (0 when pods are permanent
  // or no pickup is active).
  rocketTimerMs: number;
  nukes: number;
  invulnerableMs: number;
  // Energy-shield charges that absorb a hit each before the hull takes damage.
  shield: number;
  maxShield: number;
  // Escort Raptor health. Zero means the bought wingman is destroyed for this level.
  wingmanHp: number;
  wingmanMaxHp: number;
  // Charged-shot build-up (0 idle .. 1 fully charged); drives the HUD charge meter.
  chargeRatio?: number;
}

// The continuous laser beam fired straight up from the player while the laser is active.
export interface HosanaptorBeamSnapshot {
  x: number;
  topY: number;
  bottomY: number;
  width: number;
}

export interface HosanaptorEnemySnapshot extends HosanaptorRect {
  id: number;
  kind: HosanaptorEnemyKind;
  bossKind?: HosanaptorBossKind;
  hp: number;
  maxHp: number;
  // Milliseconds remaining on the white "just got hit" flash; 0 when not flashing.
  hitFlashMs: number;
  // Boss escalation phase (0 = fresh, 1 = below ~2/3 hull, 2 = enraged below ~1/3).
  // Always 0 for non-boss enemies; drives denser attack patterns and enrage art.
  bossPhase: number;
  // Milliseconds left in the pre-fire wind-up for an on-screen shooter (0/absent when
  // idle). Drives the renderer's telegraph glow so incoming fire reads as fair.
  telegraphMs?: number;
  // Milliseconds left in the spawn warp-in. While > 0 the enemy neither fires nor
  // collides; the renderer scales/flashes it in.
  spawnWarpMs?: number;
  // Boss only: milliseconds left in the phase-transition pause. The boss holds fire
  // while > 0 so each escalation is telegraphed instead of instantly punishing.
  bossTelegraphMs?: number;
  // bossTurret pods only: the boss enemy id this pod rides on.
  parentId?: number;
}

// Scripted flight behaviors layered on individual enemies by the wave spawners.
export type HosanaptorEnemyMovementPattern = 'loop' | 'strafe' | 'retreat' | 'split';

export interface HosanaptorProjectileSnapshot extends HosanaptorRect {
  id: number;
  kind: 'player' | 'enemy' | 'missile';
  // Only set on enemy shots; selects the shot sprite ('normal' when omitted).
  style?: HosanaptorShotStyle;
  // Player shots only: a released charge blast (oversized, piercing) so the renderer
  // can draw it as a bolt of energy rather than a cannon round.
  charged?: boolean;
}

export interface HosanaptorPickupSnapshot extends HosanaptorRect {
  id: number;
  kind: HosanaptorPickupKind;
}

export interface HosanaptorExplosionSnapshot extends HosanaptorRect {
  id: number;
  frame: number;
}

// Short-lived sparks for game-feel juice: a muzzle flash at the player's guns when
// firing, a fading trail behind each rocket, and impact traces when enemies take
// damage. Driven entirely by the snapshot so the renderer just maps them to pooled
// posters.
export type HosanaptorSparkKind = 'muzzle' | 'trail' | 'impact';

export interface HosanaptorSparkSnapshot extends HosanaptorRect {
  id: number;
  kind: HosanaptorSparkKind;
  // 1 at spawn, decaying to 0 at end of life; drives the renderer fade/shrink.
  life: number;
}

export interface HosanaptorShopItemSnapshot {
  id: HosanaptorUpgradeId;
  label: string;
  description: string;
  tier: number;
  maxTier: number;
  cost: number;
  maxed: boolean;
  affordable: boolean;
}

export interface HosanaptorShopSnapshot {
  credits: number;
  selection: number;
  launchIndex: number;
  nextLevel: number;
  items: HosanaptorShopItemSnapshot[];
}

export type HosanaptorMenuPage = 'main' | 'settings';
// Audio settings are handled by the controller because playback is platform-owned.
export type HosanaptorMenuAction =
  | 'playFresh'
  | 'loadGame'
  | 'openSettings'
  | 'setDifficulty'
  | 'toggleSfx'
  | 'adjustSfxVolume'
  | 'toggleMusic'
  | 'adjustMusicVolume'
  | 'back';

export interface HosanaptorMenuOption {
  // Difficulty carried by the difficulty setting row; undefined on non-difficulty rows.
  id: HosanaptorDifficulty | undefined;
  label: string;
  description: string;
  action: HosanaptorMenuAction;
  enabled: boolean;
}

export interface HosanaptorMenuSnapshot {
  page: HosanaptorMenuPage;
  selection: number;
  options: HosanaptorMenuOption[];
}

// Bump when the serialized save shape changes so stale checkpoints are ignored on load.
export const HOSANAPTOR_SAVE_VERSION = 2;

// A serializable mid-run checkpoint. Everything needed to resume a run from the start
// of a level with the player's durable progression intact. Plain JSON fields only so it
// round-trips cleanly through the device registry on web and Roku.
export interface HosanaptorSaveState {
  version: number;
  difficulty: HosanaptorDifficulty;
  // The level to resume at (start of an as-yet-unplayed level).
  level: number;
  score: number;
  credits: number;
  nukes: number;
  // Permanent spread/missile tier bought in the shop (1..3).
  baseWeaponLevel: number;
  hasLaserUpgrade: boolean;
  hasPierceUpgrade: boolean;
  hasReviveUpgrade: boolean;
  // Tiered stat upgrades, mirrored from the game's internal upgrades record.
  upgrades: {
    fireRate: number;
    hull: number;
    shield: number;
    engine: number;
    nuke: number;
    magnet: number;
    rocketPods: number;
    wingman: number;
  };
}

// Per-run tally accumulated during a playthrough and frozen into the results screen.
export interface HosanaptorRunStats {
  kills: number;
  shotsFired: number;
  shotsHit: number;
  coinsCollected: number;
  coinsSpawned: number;
  nukesUsed: number;
  // Total hull HP lost over the run (shield absorbs do not count).
  damageTaken: number;
}

// Summary shown on the results screen after a run ends (win or loss).
export interface HosanaptorResultsSnapshot {
  outcome: HosanaptorRunOutcome;
  level: number;
  difficulty: HosanaptorDifficulty;
  score: number;
  timeMs: number;
  stats: HosanaptorRunStats;
  // shotsHit / shotsFired as a 0..1 fraction (0 when nothing was fired).
  accuracy: number;
  highScore: number;
  bestLevel: number;
  isNewHighScore: boolean;
}

// Level-start splash data, live while the intro countdown gates the first waves.
export interface HosanaptorLevelIntroSnapshot {
  level: number;
  sectorName: string;
  remainingMs: number;
  totalMs: number;
}

// Per-level results shown during the level-clear beat before the shop opens.
export interface HosanaptorLevelTallySnapshot {
  level: number;
  kills: number;
  creditsEarned: number;
  bestCombo: number;
  durationMs: number;
}

export interface HosanaptorSnapshot {
  level: number;
  state: HosanaptorGameState;
  score: number;
  credits: number;
  // Current kill-streak count and the score multiplier it grants (1x when no combo).
  combo: number;
  multiplier: number;
  shop: HosanaptorShopSnapshot | undefined;
  menu: HosanaptorMenuSnapshot | undefined;
  // Populated only on the results screen (state === 'results').
  results: HosanaptorResultsSnapshot | undefined;
  // Level completion fraction (0..1): time toward the level/boss-arrival deadline,
  // pinned at 1 once the boss has spawned. Drives the vertical progress bar.
  levelProgress: number;
  elapsedMs: number;
  levelElapsedMs: number;
  scrollY: number;
  bossHp: number;
  bossMaxHp: number;
  player: HosanaptorPlayerSnapshot;
  // The escort wingman drone's rect while it is alive; undefined when not owned or
  // destroyed. Drives the renderer's drone sprite.
  wingman: HosanaptorRect | undefined;
  beam: HosanaptorBeamSnapshot | undefined;
  enemies: HosanaptorEnemySnapshot[];
  playerProjectiles: HosanaptorProjectileSnapshot[];
  enemyProjectiles: HosanaptorProjectileSnapshot[];
  pickups: HosanaptorPickupSnapshot[];
  explosions: HosanaptorExplosionSnapshot[];
  sparks: HosanaptorSparkSnapshot[];
  // Milliseconds of screen-shake remaining; the renderer derives a decaying random
  // offset on the gameplay layer from this. 0 = steady.
  shakeMs: number;
  // Milliseconds the simulation is frozen for a "hit-stop" punch on big impacts.
  hitStopMs: number;
  // Reduced-motion accessibility setting: when true the renderer must not apply
  // screen-shake. Toggled from the start menu (Play key) and persists across runs.
  reduceMotion: boolean;
  // Spend-credits-to-continue offer, live only during the death outro: whether the
  // player can currently afford a continue, and what it costs.
  canContinue: boolean;
  continueCost: number;
  message: string;
  toastMessage: string;
  // Sound effects emitted during this tick; the controller drains + clears each frame.
  sfxEvents: HosanaptorSfxId[];
  // Level-start splash; defined only while the intro countdown holds the first waves.
  intro?: HosanaptorLevelIntroSnapshot;
  // Per-level tally; defined during the levelClear beat (and into the shop).
  clearTally?: HosanaptorLevelTallySnapshot;
  // Set-piece warning banner text (e.g. "ASTEROID FIELD AHEAD"); undefined when quiet.
  eventWarning?: string;
}

interface Enemy extends HosanaptorEnemySnapshot {
  vx: number;
  vy: number;
  phase: number;
  fireMs: number;
  // Optional scripted flight behavior assigned by the wave spawners, with a small
  // stage counter for multi-step patterns (strafe passes, retreat legs, split trigger).
  pattern?: HosanaptorEnemyMovementPattern;
  patternStage?: number;
  // bossTurret pods only: rigid offset from the parent boss's top-left corner.
  parentOffsetX?: number;
  parentOffsetY?: number;
}

interface Projectile extends HosanaptorProjectileSnapshot {
  vx: number;
  vy: number;
  damage: number;
  // Used by piercing missiles: cooldown before this projectile can damage again,
  // so one missile carves through several enemies without nuking a single target.
  hitCooldownMs: number;
  // Missiles only: accumulates time toward dropping the next trail spark behind them.
  trailMs?: number;
  // Player cannon shots with the Piercing Rounds upgrade: how many extra enemies this
  // shot can punch through before it is consumed (0/undefined = stops on first hit).
  pierceLeft?: number;
}

interface Spark extends HosanaptorSparkSnapshot {
  ageMs: number;
  lifeMs: number;
}

interface Pickup extends HosanaptorPickupSnapshot {
  vy: number;
  // Coins drift horizontally and carry the credit value awarded when collected.
  vx?: number;
  value?: number;
}

interface Explosion extends HosanaptorExplosionSnapshot {
  ageMs: number;
}

const PLAYER_W = 96;
const PLAYER_H = 112;
// Movement is velocity based: the ship accelerates toward a target velocity and
// coasts to a stop, giving weight/inertia instead of the old flat per-frame step.
const PLAYER_MAX_SPEED_X = 0.82;
const PLAYER_MAX_SPEED_Y = 0.9;
// Directional input starts in a precision band, then ramps toward full speed while
// held. This makes Roku D-pad taps move only a few pixels without making long dodges
// sluggish in dense waves. Vertical response is a little sharper because vertical
// dodges need to clear bullets quickly, while horizontal movement mostly positions.
const PLAYER_INPUT_RAMP_MS_X = 115;
const PLAYER_INPUT_RAMP_MS_Y = 90;
const PLAYER_INITIAL_SPEED_SCALE_X = 0.32;
const PLAYER_INITIAL_SPEED_SCALE_Y = 0.38;
const PLAYER_EDGE_BRAKE_ZONE = 46;
const PLAYER_EDGE_BRAKE_MIN = 0.18;
// Keeps the painted hull, exhaust plume, and maximum camera shake inside the
// visible playfield. Spawn and movement must share this inset so pressing Down
// cannot move the ship below its initial safe position.
const PLAYER_BOTTOM_SAFE_INSET = 54;
// Time constant (ms) for the exponential approach to the target velocity. Lower =
// snappier/more responsive, higher = floatier. Ramp-up is intentionally softer so
// short D-pad taps make small dodge corrections instead of jumping a full ship width.
const PLAYER_ACCEL_TAU = 92;
// Release braking is stronger than acceleration: the ship remains smooth while held,
// but stops quickly enough for precise bullet dodging.
const PLAYER_DECEL_TAU = 34;
// Velocity (px/ms) above which the ship visibly banks left/right.
const BANK_VELOCITY_THRESHOLD = 0.075;
const PLAYER_FIRE_MS = 104;
const PLAYER_BANK_HOLD_MS = 140;
const PLAYER_MAX_NUKES = 3;
const PLAYER_SHOT_SPEED = 1.55;
// Rockets fly straight up like fast bullets (no homing) and pierce/splash on contact.
const MISSILE_SPEED = 1.45;
// 1700/950 floor (was 1850/1050): salvos land ~10-13% more often per tier — rockets
// felt sparse next to the cannon stream.
const ROCKET_POD_BASE_MS = 1700;
const ROCKET_POD_TIER_MS = 360;
const ROCKET_POD_FIRE_RATE_MS = 55;
const WINGMAN_FIRE_MS = 260;
const WINGMAN_FIRE_RATE_MS = 12;
// Brief post-hit grace so the drone (3-5 HP, no shield) survives sustained fire long
// enough to matter — without it a level-1 bullet stream deleted it in seconds.
const WINGMAN_HIT_COOLDOWN_MS = 1100;
// Free-flight escort: the drone springs toward a waypoint anchored to the player and
// hops to the next every couple of seconds, so it flies around the ship instead of
// riding the wing like a bolted-on cannon. Offsets are player-relative (world px,
// from the player's top-center).
const WINGMAN_WAYPOINTS: Array<[number, number]> = [
  [-160, 30], [150, 5], [-95, -130], [130, -150], [-210, -50], [70, 120], [-70, 140], [200, -20],
];
const WINGMAN_WAYPOINT_MS = 1700;
// Spring/damping/speed tuning for the drone flight (per-ms units, BRS-cheap math).
const WINGMAN_SPRING = 0.000025;
const WINGMAN_DAMP = 0.005;
const WINGMAN_MAX_SPEED = 0.5;
// How long an enemy flashes white after taking a hit (also exported for the renderer).
export const HOSANAPTOR_HIT_FLASH_MS = 90;
// A piercing missile can damage again only after this cooldown, so it rips through a
// column instead of dumping all its DPS into the first enemy it overlaps.
const MISSILE_PIERCE_COOLDOWN_MS = 110;
// Radius (px) of the missile's splash damage around a direct hit.
const MISSILE_SPLASH_RADIUS = 120;
const NUKE_DROP_SPEED = 0.18;
const NUKE_BOSS_DAMAGE_RATIO = 0.2;
const TOAST_MS = 2400;

// Collision hitbox tuning. Shots/pickups keep the forgiving 18% inset; ship-vs-ship
// rams use a tighter inset and obstacles a wider ellipse so visible overlap registers
// (bug: "ship overlaps big asteroids/enemies but takes no damage").
const HITBOX_INSET_RATIO = 0.18;
const RAM_HITBOX_INSET_RATIO = 0.12;
// Obstacle (asteroid/meteor/hulk) ellipse radii as a fraction of the sprite rect. The
// painted rocks fill ~85-90% of their rect, so ~0.40/0.38 tracks the visible edge.
const OBSTACLE_ELLIPSE_RX_RATIO = 0.4;
const OBSTACLE_ELLIPSE_RY_RATIO = 0.38;

// Game-feel juice tuning (Phase 1). Shake is a duration the renderer turns into a
// decaying random offset; hit-stop briefly freezes the whole sim for impact weight.
const SHAKE_SMALL_MS = 70;
const SHAKE_MEDIUM_MS = 150;
const SHAKE_PLAYER_HIT_MS = 220;
const SHAKE_NUKE_MS = 520;
const SHAKE_BOSS_DEATH_MS = 680;
// Cap so a flurry of kills can't pile shake into an unreadable, never-ending quake.
const SHAKE_MAX_MS = 720;
const HITSTOP_NUKE_MS = 90;
const HITSTOP_BOSS_DEATH_MS = 160;
const HITSTOP_PLAYER_DEATH_MS = 220;
// Spark juice: a muzzle flash per shot and a trail that puffs behind rockets. The
// trail cadence is deliberately coarse so a piercing-rocket barrage does not flood the
// snapshot (and the renderer poster pool) with churn every frame.
const MUZZLE_LIFE_MS = 80;
const TRAIL_LIFE_MS = 150;
const TRAIL_INTERVAL_MS = 70;
const IMPACT_LIFE_MS = 115;
// Hard cap on live sparks so the array (and the renderer's poster pool) stay bounded
// even during a maxed-fire-rate rocket barrage; oldest sparks are dropped first.
const SPARK_MAX_ACTIVE = 24;

// Adaptive density-governor band (see updateDensityGovernor). All in delivered-frame ms.
// SLOW: frames over this are "over budget" → tighten the cap. FAST: comfortably under
// the 16.6ms vsync target → relax. IGNORE: above this is a one-shot fast-forward (tests /
// level skips), not a slowdown — left untouched so the governor never fires in tests.
// Target a true 60fps: shed when the smoothed frame creeps past ~17.3ms (just over the
// 16.6ms vsync target), relax only once it sits at/under ~16.6ms. The narrow live band
// (16.6..17.3) parks the cap right at the 60fps line instead of settling at ~54fps.
const GOVERNOR_SLOW_MS = 17.3;
const GOVERNOR_FAST_MS = 16.6;
// Above this, the frame is a one-shot huge hitch (texture decode / load), not a sustained
// slowdown — ignored so it can't yank the cap. THIS WAS 40, which broke the governor on the
// scene-rebuild: its heavier (pooled/layered) render makes a genuinely dense scene deliver
// ~60-80ms frames, ALL of which were >40 and silently skipped — so the governor never shed
// and enemy density ran away (measured E≈21 vs the 13 floor → 12fps death-spiral). The old
// immediate-mode render kept dense frames under 40ms, so its governor still worked. Raised
// to 120 so real 60-80ms dense frames ARE governed again; the EMA (0.2) still damps any
// single >120ms load hitch. (Unit ticks at 50ms are now also governed, but the cap only
// gates WAVE spawns and the sim suite stays green.)
const GOVERNOR_IGNORE_MS = 120;
const GOVERNOR_MIN_CAP = 13; // floor: still a busy screen, never starves the action.
// (Measured on device: wave spawns gate at this cap but in-flight enemies persist, so the
//  effective live-enemy count sits a little above it — 13 reads as a full screen at L5.
//  Tried 8 to lift dense-L5 fps; no fps gain — the wall is the per-frame engine pipeline,
//  not enemy count — so reverted to keep the fuller waves.)
const GOVERNOR_MAX_CAP = 99; // fully uncapped when healthy (default behaviour)
const GOVERNOR_STEP_DOWN = 3; // shed slots quickly when slow
const GOVERNOR_STEP_UP = 1; // restore gently so it doesn't oscillate
const DEFAULT_MAX_PLAYER_PROJECTILES = 99;
const DEFAULT_MAX_ENEMY_PROJECTILES = 99;
const DEFAULT_MAX_PICKUPS = 99;

// Enemy readability (fairness) tuning: every shooter glows for a wind-up before each
// shot, fresh spawns warp in briefly (non-collidable, holding fire), and bosses pause
// their guns for a beat whenever they escalate to a new phase.
const ENEMY_TELEGRAPH_MS = 450;
const ENEMY_SPAWN_WARP_MS = 350;
const BOSS_PHASE_TELEGRAPH_MS = 700;

// Level-start intro: the splash holds the first waves (levelElapsedMs is frozen) so
// every level opens with a readable "LEVEL N — SECTOR" beat instead of instant combat.
const LEVEL_INTRO_MS = 2400;
const HOSANAPTOR_SECTOR_NAMES = [
  'OUTER RIM',
  'ASTEROID DRIFT',
  'CARRIER BLOCKADE',
  'VIOLET EXPANSE',
  'DERELICT FIELDS',
  'DREADNOUGHT LINE',
  'TEAL NEBULA',
  'FORWARD BASTION',
  'WARSTATION REACH',
  'MOTHERSHIP CORE',
];

// Charged shot: keep holding fire (OK) to build a piercing blast that releases when
// the button lifts. The threshold is far above the double-tap nuke window so the two
// OK gestures never collide.
const CHARGE_FULL_MS = 950;
const CHARGE_SHOT_DAMAGE = 6;
const CHARGE_SHOT_SPEED = 1.15;

// Set-piece events: two scripted moments per non-boss level (from level 2 on), each
// announced by a warning banner before it hits.
const EVENT_WARNING_MS = 1500;
const EVENT_SCHEDULE_FRACTIONS = [0.25, 0.55];
// METEOR SHOWER is a timed survival PHASE, not a one-shot volley. While it runs the
// normal enemy waves (and ambient asteroids/hulks/mini-boss) are suppressed — the only
// hazard is the rain of indestructible meteors, so the whole phase is pure dodging.
// Meteors spawn in staggered bursts on the burst cadence for the full phase duration.
const METEOR_SHOWER_MS = 5500;
const METEOR_BURST_MS = 360;
// Meteors per staggered burst, and their fall/drift speed band (fast diagonal rain).
const METEOR_BURST_COUNT = 3;
const DEFAULT_MAX_CONCURRENT_METEORS = 12;
const METEOR_FALL_SPEED = 0.66;
type HosanaptorEventKind = 'asteroidField' | 'meteorShower' | 'coinTrain' | 'ambush';
const EVENT_ORDER: HosanaptorEventKind[] = ['asteroidField', 'coinTrain', 'meteorShower', 'ambush'];
const EVENT_WARNING_TEXT: Record<HosanaptorEventKind, string> = {
  asteroidField: 'ASTEROID FIELD AHEAD',
  meteorShower: 'METEOR SHOWER INCOMING',
  coinTrain: 'SUPPLY CONVOY SIGHTED',
  ambush: 'AMBUSH DETECTED',
};

// Boss turret pods: destroying both exposes the hull (the boss takes bonus damage).
const BOSS_POD_DAMAGE_BONUS = 1.25;

// Combo scoring (Phase 2): each kill bumps the streak and refreshes its window; the
// streak decays to nothing if no kill lands within COMBO_WINDOW_MS, and any player hit
// breaks it instantly. The multiplier steps up every COMBO_STEP kills, capped.
const COMBO_WINDOW_MS = 2600;
const COMBO_STEP = 5;
const COMBO_MAX_MULTIPLIER = 5;
// Boss enrage thresholds as a fraction of max hull.
const BOSS_PHASE2_RATIO = 0.66;
const BOSS_PHASE3_RATIO = 0.33;

// How long the death / victory outro plays (drama + final explosions) before the
// results screen slides in. OK skips the wait.
const RESULTS_DEAD_PAUSE_MS = 1300;
const RESULTS_WIN_PAUSE_MS = 1900;
// Spend-credits-to-continue: after death, if the player can afford it, the run can be
// resumed once instead of ending. The offer is held for this long before the outro
// proceeds to the results screen on its own.
const CONTINUE_COST = 300;
const CONTINUE_MAX = 1;
const CONTINUE_OFFER_MS = 6000;
const CONTINUE_HP_RATIO = 0.6;
// The campaign is ten levels. Bosses guard levels 3, 6 and 9, and the final boss
// ends the run on level 10.
export const HOSANAPTOR_FINAL_LEVEL = 10;
export const HOSANAPTOR_BOSS_LEVELS = [3, 6, 9, 10] as const;
export type HosanaptorBossLevel = typeof HOSANAPTOR_BOSS_LEVELS[number];
// Wave time before a normal level clears (~5 minutes of action per level).
export const HOSANAPTOR_LEVEL_DURATION_MS = 180000;
// Wave time before the boss arrives on a boss level (~3.5 minutes of waves first).
export const HOSANAPTOR_BOSS_START_MS = 210000;
const LEVEL_CLEAR_PAUSE_MS = 1450;
const SCROLL_BASE_SPEED = 0.08;
const SCROLL_LEVEL_SPEED = 0.018;
const BASE_MAX_HP = 16;
// Pickups grant a temporary loadout: the boost lasts this long, then the weapon reverts
// to whatever permanent tier the player has bought in the shop.
const TEMP_WEAPON_MS = 10000;
// Laser pickups are stronger, so they only last half as long as a weapon boost.
const TEMP_LASER_MS = 5000;
// Rocket gun-package pickups run temporary rocket pods (tier 1, or the owned shop tier
// if higher) for this long, then the pods go quiet again unless bought in the shop.
const TEMP_ROCKET_MS = 12000;
// The shop-bought laser is not a permanent always-on beam: it runs an automatic duty
// cycle of UPGRADE_LASER_ON_MS firing followed by UPGRADE_LASER_COOLDOWN_MS idle, then
// repeats. (The temporary pickup laser above is a separate 5s one-shot, unchanged.)
const UPGRADE_LASER_ON_MS = 5000;
const UPGRADE_LASER_COOLDOWN_MS = 20000;
// The HUD cooldown ring divides player.laserCooldownMs by this window to get a fraction.
export const HOSANAPTOR_LASER_COOLDOWN_WINDOW_MS = UPGRADE_LASER_COOLDOWN_MS;
// Laser beam tuning: a thin vertical column that ticks damage into every enemy it covers.
const BEAM_HALF_WIDTH = 18;
const BEAM_TICK_MS = 70;
const BEAM_DAMAGE = 1;

// Credits are a separate currency from score: score is the high-score brag number,
// credits are spent in the between-level shop. Kills award both.
const CREDIT_FOR_BOSS = 600;
const CREDIT_FOR_MINIBOSS = 220;
const CREDIT_FOR_GUNSHIP = 45;
const CREDIT_FOR_FIGHTER = 26;
const CREDIT_FOR_GRUNT = 14;
const CREDIT_FOR_PICKUP = 40;
const CREDIT_LEVEL_1_MUL = 0.45;
const CREDIT_LEVEL_2_MUL = 0.7;
// Coins drop from destroyed enemies and must be flown over to bank their credits. They
// fall slowly and get vacuumed toward the ship once it is within magnet range.
const COIN_SIZE = 25;
const COIN_FALL_SPEED = 0.2;
const COIN_MAGNET_RADIUS = 320;
// Each Coin Magnet tier widens the vacuum radius by this much.
const COIN_MAGNET_PER_TIER = 150;
const COIN_MAGNET_SPEED = 1.25;
const COIN_BOSS_COUNT = 12;
const COIN_MINIBOSS_COUNT = 6;

// Mid-run mini-boss: a high-HP elite that warps in partway through each non-boss level
// (from level 2 on) as a skill check before the level's regular waves resume.
const MINIBOSS_SPAWN_FRACTION = 0.5;
const MINIBOSS_MIN_LEVEL = 3;
// Extra enemies a piercing cannon shot can punch through before it is consumed.
const PIERCE_PASS_THROUGH = 2;
// Hull restored when the one-per-run Phoenix Core revive fires (fraction of max HP).
const REVIVE_HP_RATIO = 0.5;

interface HosanaptorDifficultyConfig {
  // Multiplies enemy HP (>1 = tankier).
  hpMul: number;
  // Multiplies the spawn-wave interval (>1 = sparser, <1 = denser).
  waveIntervalMul: number;
  // Multiplies enemy descent speed.
  speedMul: number;
  // Multiplies the enemy fire interval (>1 = fires less often).
  fireRateMul: number;
  // Nukes the player starts each run with on this difficulty.
  startNukes: number;
  // Multiplies all credit income (kill coins + pickup credits). <1 tightens the shop economy
  // so upgrades take longer to afford on the harder tiers, where easy stays generous.
  creditMul: number;
  // Shield hit capacity by purchased tier. Index 0 is tier 1.
  shieldHitsByTier: number[];
  // Escort Raptor hit capacity when the Wingman Drone upgrade is owned.
  wingmanHp: number;
}

const HOSANAPTOR_DIFFICULTY_CONFIG: Record<HosanaptorDifficulty, HosanaptorDifficultyConfig> = {
  easy: { hpMul: 0.7, waveIntervalMul: 1.3, speedMul: 0.85, fireRateMul: 1.5, startNukes: 1, creditMul: 1.0, shieldHitsByTier: [16, 24, 32], wingmanHp: 5 },
  medium: { hpMul: 1.0, waveIntervalMul: 1.0, speedMul: 1.0, fireRateMul: 1.0, startNukes: 0, creditMul: 0.6, shieldHitsByTier: [12, 18, 24], wingmanHp: 4 },
  hard: { hpMul: 1.35, waveIntervalMul: 0.8, speedMul: 1.15, fireRateMul: 0.7, startNukes: 0, creditMul: 0.45, shieldHitsByTier: [8, 13, 18], wingmanHp: 3 },
};

const HOSANAPTOR_DIFFICULTY_ORDER: HosanaptorDifficulty[] = ['easy', 'medium', 'hard'];
const HOSANAPTOR_DIFFICULTY_LABELS: Record<HosanaptorDifficulty, string> = {
  easy: 'Easy',
  medium: 'Medium',
  hard: 'Hard',
};

interface HosanaptorUpgradeDef {
  id: HosanaptorUpgradeId;
  label: string;
  description: string;
  maxTier: number;
  // costs[t] is the price to buy the (t+1)-th tier, i.e. to go from tier t -> t+1.
  costs: number[];
}

// Tiered upgrades, bought level-by-level. Order here is the shop display order.
export const HOSANAPTOR_SHOP_ITEMS: HosanaptorUpgradeDef[] = [
  { id: 'fireRate', label: 'Fire Rate', description: 'Faster cannon cadence', maxTier: 4, costs: [150, 250, 400, 600] },
  { id: 'weapon', label: 'Weapon Array', description: 'Spread guns and heavier bullets', maxTier: 2, costs: [350, 650] },
  { id: 'rocketPods', label: 'Rocket Pods', description: 'Timed permanent rockets', maxTier: 2, costs: [700, 1050] },
  { id: 'wingman', label: 'Wingman Drone', description: 'One small escort Raptor fires bullets', maxTier: 1, costs: [1600] },
  { id: 'laser', label: 'Laser Beam', description: 'Auto beam: 5s on, 20s cooldown', maxTier: 1, costs: [800] },
  { id: 'hull', label: 'Hull Plating', description: '+4 max hull & full repair', maxTier: 5, costs: [120, 200, 300, 420, 560] },
  { id: 'shield', label: 'Energy Shield', description: 'Absorbs many hits, refills each level', maxTier: 3, costs: [250, 450, 700] },
  { id: 'engine', label: 'Engines', description: 'Faster + snappier flight', maxTier: 3, costs: [180, 300, 460] },
  { id: 'nuke', label: 'Nuke Bay', description: 'Start each level with +1 nuke', maxTier: 3, costs: [200, 320, 500] },
  { id: 'pierce', label: 'Piercing Rounds', description: 'Cannon shots punch through foes', maxTier: 1, costs: [750] },
  { id: 'magnet', label: 'Coin Magnet', description: 'Wider coin pickup range', maxTier: 3, costs: [150, 260, 400] },
  { id: 'revive', label: 'Phoenix Core', description: 'Revive once per run on death', maxTier: 1, costs: [900] },
];

export function isHosanaptorBossLevel(level: number): boolean {
  for (const bossLevel of HOSANAPTOR_BOSS_LEVELS) {
    if (bossLevel === level) {
      return true;
    }
  }
  return false;
}

// An intermediate boss guards levels 3, 6 and 9. The final boss (level 10) is excluded
// because winning it ends the run rather than advancing — HARD mode checkpoints only on
// these intermediate bosses.
export function isHosanaptorIntermediateBossLevel(level: number): boolean {
  return isHosanaptorBossLevel(level) && level < HOSANAPTOR_FINAL_LEVEL;
}

export function getHosanaptorBossKindForLevel(level: number): HosanaptorBossKind {
  if (level >= 10) return 'mothership';
  if (level >= 9) return 'warstation';
  if (level >= 6) return 'dreadnought';
  return 'carrier';
}

export class HosanaptorGame {
  private width = 1920;
  private height = 1080;
  private level = 1;
  private score = 0;
  private credits = 0;
  private shopSelection = 0;
  private difficulty: HosanaptorDifficulty = 'medium';
  private menuPage: HosanaptorMenuPage = 'main';
  private menuSelection = 0;
  private upgrades: Record<HosanaptorStatUpgradeId, number> = {
    fireRate: 0,
    hull: 0,
    shield: 0,
    engine: 0,
    nuke: 0,
    magnet: 0,
    rocketPods: 0,
    wingman: 0,
  };
  // Build-defining shop upgrades tracked as flags (each maxTier 1).
  private hasPierceUpgrade = false;
  private hasReviveUpgrade = false;
  // Phoenix Core fires once per run; this guards a second revive on the same run.
  private reviveUsed = false;
  // One mid-run mini-boss per non-boss level; gates re-spawning within the level.
  private miniBossSpawned = false;
  private elapsedMs = 0;
  private levelElapsedMs = 0;
  private clearPauseMs = 0;
  // Level-start intro countdown; while > 0 the level clock is frozen and waves wait.
  private levelIntroMs = 0;
  // Charged-shot hold time; releases as a piercing blast when fully charged.
  private chargeMs = 0;
  // Per-level tally counters feeding the level-clear results beat.
  private levelKills = 0;
  private levelCreditsEarned = 0;
  private levelBestCombo = 0;
  private levelClearTally: HosanaptorLevelTallySnapshot | undefined = undefined;
  // Set-piece event scheduling: next slot, active warning countdown, and what's coming.
  private eventCursor = 0;
  private eventWarningMs = 0;
  private pendingEventKind: HosanaptorEventKind | undefined = undefined;
  // Meteor-shower phase: countdown of the active survival window, and the stagger timer
  // between meteor bursts. While meteorShowerMs > 0 normal waves are suppressed.
  private meteorShowerMs = 0;
  private meteorBurstMs = 0;
  // Monotonic counter so successive meteor bursts vary their lane/drift seed.
  private meteorSeed = 0;
  private state: HosanaptorGameState = 'menu';
  private nextId = 1;
  private spawnCursor = 0;
  private nukeDropCursor = 0;
  private bossSpawned = false;
  // Whether the current boss came with destructible weapon pods (drives the exposed-
  // hull damage bonus once both pods are gone). Bosses injected directly by tests
  // never set this, so they keep vanilla damage.
  private bossPodsSpawned = false;
  private fireCooldownMs = 0;
  private rocketCooldownMs = 0;
  // What the current rocket cooldown counts down from (feeds the HUD ring fraction).
  private rocketCooldownMaxMs = ROCKET_POD_BASE_MS;
  // Temporary rocket-pod pickup: pods fire while > 0 even without the shop upgrade.
  private tempRocketMs = 0;
  private wingmanFireCooldownMs = 0;
  // Post-hit grace window for the escort drone (see WINGMAN_HIT_COOLDOWN_MS).
  private wingmanHitCooldownMs = 0;
  // Free-flight escort drone state (world coords + velocity + waypoint cursor).
  private wingmanX = 0;
  private wingmanY = 0;
  private wingmanVx = 0;
  private wingmanVy = 0;
  private wingmanWaypointIx = 0;
  private wingmanWaypointMs = 0;
  // Permanent spread-gun tier bought in the shop (1..3).
  private baseWeaponLevel = 1;
  // Temporary pickup boost: tempWeaponLevel applies while tempWeaponMs > 0, then expires.
  private tempWeaponLevel = 0;
  private tempWeaponMs = 0;
  // Laser: bought in the shop (automatic duty cycle), or a temporary timer from a pickup.
  private hasLaserUpgrade = false;
  private laserMs = 0;
  // Accumulator for the shop laser's ON/COOLDOWN duty cycle (only advances while owned).
  private laserCycleMs = 0;
  // Accumulator that paces the beam's damage ticks.
  private beamTickMs = 0;
  private playerVx = 0;
  private playerVy = 0;
  private playerInputHoldMsX = 0;
  private playerInputHoldMsY = 0;
  private playerInputDx = 0;
  private playerInputDy = 0;
  private bankFrame: HosanaptorPlayerFrame = 'center';
  private bankHoldMs = 0;
  private toastMs = 0;
  private toastMessage = '';
  // Sound effects queued during the current tick; drained by the controller each frame.
  private sfxEvents: HosanaptorSfxId[] = [];
  // Tracks the laser-active state across ticks so the laser-start cue fires only on the
  // false -> true transition (not every frame the beam is live).
  private prevLaser = false;
  private player: HosanaptorPlayerSnapshot = this.createPlayer();
  private enemies: Enemy[] = [];
  private playerProjectiles: Projectile[] = [];
  private enemyProjectiles: Projectile[] = [];
  private pickups: Pickup[] = [];
  private explosions: Explosion[] = [];
  private sparks: Spark[] = [];
  private shakeMs = 0;
  private hitStopMs = 0;
  private combo = 0;
  private comboTimerMs = 0;
  // Per-run tally surfaced on the results screen.
  private stats: HosanaptorRunStats = this.createStats();
  // Outro pause before the results screen; outcome + new-record flag for that screen.
  private endPauseMs = 0;
  private runOutcome: HosanaptorRunOutcome = 'dead';
  private isNewHighScore = false;
  // Persisted records, seeded by the rig from platform storage and updated each run.
  private highScore = 0;
  private bestLevel = 0;
  // Set when the persisted records change so the rig knows to write them to storage.
  private recordsDirty = false;
  // The current resume checkpoint (undefined when there is no saved run), seeded by the
  // rig from storage and rewritten/cleared as the run progresses.
  private saveState: HosanaptorSaveState | undefined = undefined;
  // Set when the checkpoint is written or cleared so the rig persists it exactly once.
  private saveDirty = false;
  // Dev-launched levels should return to the developer loadout screen after completion
  // instead of flowing through the normal shop/results loop.
  private devRunActive = false;
  private devRunCompleted = false;
  // 0 means normal campaign timing; non-zero is a dev-only override in minutes.
  private devLevelDurationMinutes = 0;
  // Reduced-motion accessibility setting; persists across runs (not cleared by reset).
  private reduceMotion = false;
  // Spend-credits-to-continue: how many continues have been used this run, and the
  // remaining window (ms) during the death outro to accept the offer.
  private continuesUsed = 0;
  private continueOfferMs = 0;

  reset(): void {
    const width = this.width;
    const height = this.height;
    this.level = 1;
    this.score = 0;
    this.credits = 0;
    this.shopSelection = 0;
    this.upgrades = { fireRate: 0, hull: 0, shield: 0, engine: 0, nuke: 0, magnet: 0, rocketPods: 0, wingman: 0 };
    this.hasPierceUpgrade = false;
    this.hasReviveUpgrade = false;
    this.reviveUsed = false;
    this.elapsedMs = 0;
    this.levelElapsedMs = 0;
    this.clearPauseMs = 0;
    this.state = 'playing';
    this.beginLevelRuntime(true);
    this.nextId = 1;
    this.spawnCursor = 0;
    this.nukeDropCursor = 0;
    this.bossSpawned = false;
    this.bossPodsSpawned = false;
    this.miniBossSpawned = false;
    this.fireCooldownMs = 0;
    this.rocketCooldownMs = 0;
    this.rocketCooldownMaxMs = ROCKET_POD_BASE_MS;
    this.tempRocketMs = 0;
    this.wingmanFireCooldownMs = 0;
    this.wingmanHitCooldownMs = 0;
    this.baseWeaponLevel = 1;
    this.tempWeaponLevel = 0;
    this.tempWeaponMs = 0;
    this.hasLaserUpgrade = false;
    this.laserMs = 0;
    this.laserCycleMs = 0;
    this.beamTickMs = 0;
    this.prevLaser = false;
    this.resetPlayerMovementState();
    this.bankFrame = 'center';
    this.bankHoldMs = 0;
    this.toastMs = 0;
    this.toastMessage = '';
    this.enemies = [];
    this.playerProjectiles = [];
    this.enemyProjectiles = [];
    this.pickups = [];
    this.explosions = [];
    this.sparks = [];
    this.shakeMs = 0;
    this.hitStopMs = 0;
    this.combo = 0;
    this.comboTimerMs = 0;
    this.stats = this.createStats();
    this.endPauseMs = 0;
    this.continuesUsed = 0;
    this.continueOfferMs = 0;
    this.isNewHighScore = false;
    this.devRunActive = false;
    this.devRunCompleted = false;
    this.resetDensityGovernor();
    this.width = width;
    this.height = height;
    this.player = this.createPlayer();
    // Easy mode hands the player a nuke to start; other difficulties start with none.
    this.player.nukes = this.difficultyConfig().startNukes;
    this.setToast('PLAY TO PAUSE');
  }

  setViewportSize(width: number, height: number): void {
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
  }

  getState(): HosanaptorGameState {
    return this.state;
  }

  getDevUpgradeTier(id: HosanaptorUpgradeId): number {
    return this.getUpgradeTier(id);
  }

  setDevUpgradeTier(id: HosanaptorUpgradeId, tier: number): void {
    const def = HOSANAPTOR_SHOP_ITEMS.find(item => item.id === id);
    if (!def) {
      return;
    }
    const clampedTier = Math.max(0, Math.min(def.maxTier, Math.floor(tier)));
    if (id === 'weapon') {
      this.baseWeaponLevel = clampedTier + 1;
    } else if (id === 'laser') {
      this.hasLaserUpgrade = clampedTier > 0;
      this.laserCycleMs = 0;
      this.laserMs = 0;
      this.beamTickMs = 0;
    } else if (id === 'pierce') {
      this.hasPierceUpgrade = clampedTier > 0;
    } else if (id === 'revive') {
      this.hasReviveUpgrade = clampedTier > 0;
      if (this.hasReviveUpgrade) {
        this.reviveUsed = false;
      }
    } else {
      this.upgrades[id as HosanaptorStatUpgradeId] = clampedTier;
    }
    this.applyDurableUpgradeStats(true);
    this.setToast(`${def.label.toUpperCase()} ${clampedTier}/${def.maxTier}`);
  }

  startDevLevel(level: number): void {
    this.resetDevRunAtLevel(level, false);
  }

  startDevBoss(level: HosanaptorBossLevel): void {
    this.resetDevRunAtLevel(level, true);
  }

  startDevMeteorShower(): void {
    this.resetDevRunAtLevel(2, false);
    this.spawnMeteorShower();
  }

  private resetDevRunAtLevel(level: number, spawnBossImmediately: boolean): void {
    const clampedLevel = Math.max(1, Math.min(HOSANAPTOR_FINAL_LEVEL, Math.floor(level)));
    this.devRunActive = true;
    this.devRunCompleted = false;
    this.level = clampedLevel;
    this.state = 'playing';
    this.beginLevelRuntime(false);
    this.levelElapsedMs = spawnBossImmediately ? HOSANAPTOR_BOSS_START_MS : 0;
    this.clearPauseMs = 0;
    this.endPauseMs = 0;
    this.continueOfferMs = 0;
    this.shopSelection = 0;
    this.bossSpawned = false;
    this.bossPodsSpawned = false;
    this.miniBossSpawned = false;
    this.spawnCursor = 0;
    this.nukeDropCursor = 0;
    this.fireCooldownMs = 0;
    this.rocketCooldownMs = 0;
    this.rocketCooldownMaxMs = ROCKET_POD_BASE_MS;
    this.tempRocketMs = 0;
    this.wingmanFireCooldownMs = 0;
    this.wingmanHitCooldownMs = 0;
    this.tempWeaponLevel = 0;
    this.tempWeaponMs = 0;
    this.laserMs = 0;
    this.laserCycleMs = 0;
    this.beamTickMs = 0;
    this.prevLaser = false;
    this.enemies = [];
    this.playerProjectiles = [];
    this.enemyProjectiles = [];
    this.pickups = [];
    this.explosions = [];
    this.sparks = [];
    this.shakeMs = 0;
    this.hitStopMs = 0;
    this.combo = 0;
    this.comboTimerMs = 0;
    this.resetDensityGovernor();
    this.player = this.createPlayer();
    this.applyDurableUpgradeStats(true);
    this.player.hp = this.player.maxHp;
    this.player.shield = this.player.maxShield;
    this.player.nukes = Math.max(this.player.nukes, this.upgrades.nuke, spawnBossImmediately ? 1 : 0);
    if (spawnBossImmediately) {
      this.spawnBoss();
      // Manual scan, boss levels only: find() invokes a closure per element in
    // transpiled code, and non-boss levels can never contain a boss.
    let boss: HosanaptorEnemySnapshot | undefined = undefined;
    if (this.bossSpawned) {
      for (const enemy of this.enemies) {
        if (enemy.kind === 'boss') {
          boss = enemy;
          break;
        }
      }
    }
      if (boss) {
        boss.y = clampedLevel >= HOSANAPTOR_FINAL_LEVEL ? 26 : 48;
      }
    }
    this.setToast(spawnBossImmediately
      ? clampedLevel >= HOSANAPTOR_FINAL_LEVEL ? 'DEV: FINAL BOSS' : `DEV: LEVEL ${clampedLevel} BOSS`
      : `DEV: LEVEL ${clampedLevel}`);
  }

  takeDevRunCompleted(): boolean {
    if (!this.devRunCompleted) {
      return false;
    }
    this.devRunCompleted = false;
    return true;
  }

  setDevLevelDurationMinutes(minutes: number): void {
    this.devLevelDurationMinutes = minutes === 2 || minutes === 3 || minutes === 5 ? minutes : 0;
    this.setToast(this.devLevelDurationMinutes > 0
      ? `DEV: ${this.devLevelDurationMinutes} MIN LEVELS`
      : 'DEV: NORMAL LEVEL TIME');
  }

  getDevLevelDurationMinutes(): number {
    return this.devLevelDurationMinutes;
  }

  private createStats(): HosanaptorRunStats {
    return { kills: 0, shotsFired: 0, shotsHit: 0, coinsCollected: 0, coinsSpawned: 0, nukesUsed: 0, damageTaken: 0 };
  }

  // Seed the persisted high-score / best-level from platform storage (called by the
  // rig on mount). Kept out of the game's own logic so the game stays platform-free.
  setPersistedRecords(highScore: number, bestLevel: number): void {
    this.highScore = Math.max(0, Math.floor(highScore));
    this.bestLevel = Math.max(0, Math.floor(bestLevel));
  }

  getPersistedHighScore(): number {
    return this.highScore;
  }

  getPersistedBestLevel(): number {
    return this.bestLevel;
  }

  // The rig polls this each frame; returns (and clears) true once after the records
  // change so it can write them back to storage exactly once.
  takePersistDirty(): boolean {
    if (this.recordsDirty) {
      this.recordsDirty = false;
      return true;
    }
    return false;
  }

  // Seed the resume checkpoint from platform storage (called by the rig on mount). A
  // malformed or stale-version save is discarded so the menu falls back to a fresh run.
  setPersistedSave(save: HosanaptorSaveState | undefined): void {
    if (!this.isValidSave(save)) {
      this.saveState = undefined;
      if (this.state === 'menu') {
        this.menuPage = 'main';
        this.menuSelection = 0;
      }
      return;
    }
    this.saveState = save;
    // When a save is present on the start screen, default the cursor to Load Game so a
    // resume checkpoint is not accidentally cleared by Play.
    if (this.state === 'menu') {
      this.menuPage = 'main';
      this.menuSelection = 1;
    }
  }

  // The current checkpoint the rig should persist (undefined clears stored save).
  getSaveState(): HosanaptorSaveState | undefined {
    return this.saveState;
  }

  hasSave(): boolean {
    return this.saveState !== undefined;
  }

  // Returns (and clears) true once after the checkpoint is written or cleared so the rig
  // persists it exactly once (mirrors takePersistDirty for records).
  takeSavePersistDirty(): boolean {
    if (this.saveDirty) {
      this.saveDirty = false;
      return true;
    }
    return false;
  }

  private isValidSave(save: HosanaptorSaveState | undefined): save is HosanaptorSaveState {
    if (!save || typeof save !== 'object') {
      return false;
    }
    if (save.version !== HOSANAPTOR_SAVE_VERSION) {
      return false;
    }
    if (save.difficulty !== 'easy' && save.difficulty !== 'medium' && save.difficulty !== 'hard') {
      return false;
    }
    if (typeof save.level !== 'number' || save.level < 1 || save.level > HOSANAPTOR_FINAL_LEVEL) {
      return false;
    }
    if (!save.upgrades || typeof save.upgrades !== 'object') {
      return false;
    }
    return true;
  }

  // Capture the current durable progression as a checkpoint to resume at the start of
  // the current level. Called after advanceLevel has stepped to the next level.
  private writeCheckpoint(): void {
    this.saveState = {
      version: HOSANAPTOR_SAVE_VERSION,
      difficulty: this.difficulty,
      level: this.level,
      score: this.score,
      credits: this.credits,
      nukes: this.player.nukes,
      baseWeaponLevel: this.baseWeaponLevel,
      hasLaserUpgrade: this.hasLaserUpgrade,
      hasPierceUpgrade: this.hasPierceUpgrade,
      hasReviveUpgrade: this.hasReviveUpgrade,
      upgrades: {
        fireRate: this.upgrades.fireRate,
        hull: this.upgrades.hull,
        shield: this.upgrades.shield,
        engine: this.upgrades.engine,
        nuke: this.upgrades.nuke,
        magnet: this.upgrades.magnet,
        rocketPods: this.upgrades.rocketPods,
        wingman: this.upgrades.wingman,
      },
    };
    this.saveDirty = true;
  }

  // Difficulty-specific checkpoint cadence. EASY/MEDIUM checkpoint on every level
  // completion; HARD checkpoints only after clearing an intermediate boss (3, 6, 9).
  private maybeWriteCheckpoint(clearedLevel: number): void {
    if (this.difficulty === 'hard' && !isHosanaptorIntermediateBossLevel(clearedLevel)) {
      return;
    }
    this.writeCheckpoint();
  }

  private clearSave(): void {
    if (this.saveState === undefined) {
      return;
    }
    this.saveState = undefined;
    this.saveDirty = true;
  }

  // Resume the saved run from its checkpoint. Restores durable progression and rebuilds
  // a fresh level-start state. Returns false when there is no valid save to resume.
  resumeFromSave(): boolean {
    const save = this.saveState;
    if (!save) {
      return false;
    }
    const width = this.width;
    const height = this.height;
    // Durable progression restored from the checkpoint.
    this.difficulty = save.difficulty;
    this.level = save.level;
    this.score = save.score;
    this.credits = save.credits;
    this.baseWeaponLevel = save.baseWeaponLevel;
    this.hasLaserUpgrade = save.hasLaserUpgrade;
    this.hasPierceUpgrade = save.hasPierceUpgrade;
    this.hasReviveUpgrade = save.hasReviveUpgrade;
    this.upgrades = {
      fireRate: save.upgrades.fireRate,
      hull: save.upgrades.hull,
      shield: save.upgrades.shield,
      engine: save.upgrades.engine,
      nuke: save.upgrades.nuke,
      magnet: save.upgrades.magnet,
      rocketPods: save.upgrades.rocketPods,
      wingman: save.upgrades.wingman,
    };
    // Transient per-run state reset for a clean level start. The Phoenix Core revive and
    // paid-continue allowances reset to full at the checkpoint (the run effectively
    // restarts the level), and temporary pickups never carry across levels.
    this.reviveUsed = false;
    this.continuesUsed = 0;
    this.continueOfferMs = 0;
    this.shopSelection = 0;
    this.elapsedMs = 0;
    this.levelElapsedMs = 0;
    this.clearPauseMs = 0;
    this.nextId = 1;
    this.spawnCursor = 0;
    this.nukeDropCursor = 0;
    this.bossSpawned = false;
    this.bossPodsSpawned = false;
    this.miniBossSpawned = false;
    this.fireCooldownMs = 0;
    this.rocketCooldownMs = 0;
    this.wingmanFireCooldownMs = 0;
    this.tempWeaponLevel = 0;
    this.tempWeaponMs = 0;
    this.laserMs = 0;
    this.laserCycleMs = 0;
    this.beamTickMs = 0;
    this.prevLaser = false;
    this.resetPlayerMovementState();
    this.bankFrame = 'center';
    this.bankHoldMs = 0;
    this.toastMs = 0;
    this.toastMessage = '';
    this.enemies = [];
    this.playerProjectiles = [];
    this.enemyProjectiles = [];
    this.pickups = [];
    this.explosions = [];
    this.sparks = [];
    this.shakeMs = 0;
    this.hitStopMs = 0;
    this.combo = 0;
    this.comboTimerMs = 0;
    this.stats = this.createStats();
    this.endPauseMs = 0;
    this.isNewHighScore = false;
    this.devRunActive = false;
    this.devRunCompleted = false;
    this.resetDensityGovernor();
    this.width = width;
    this.height = height;
    // Rebuild the player from the restored upgrades (hull/shield derive their max from
    // the purchased tiers, and the starting nuke count is the saved level-start count).
    this.player = this.createPlayer();
    this.player.maxHp = BASE_MAX_HP + this.upgrades.hull * 4;
    this.player.hp = this.player.maxHp;
    this.player.maxShield = this.getMaxShield();
    this.player.shield = this.player.maxShield;
    this.refillWingman();
    this.player.nukes = Math.max(save.nukes, this.upgrades.nuke);
    this.state = 'playing';
    this.beginLevelRuntime(true);
    this.setToast('PLAY TO PAUSE');
    return true;
  }

  // End-of-flow screens and abandoned active runs return to the main menu without
  // changing records or checkpoint. Pause Quit uses this while the sim is still
  // playing; leaving it in playing made the next menu scene render without a menu
  // snapshot, so subsequent Play/DEV launches appeared to hang on asset loading.
  returnToMenu(): void {
    if (
      this.state === 'playing' ||
      this.state === 'paused' ||
      this.state === 'results' ||
      this.state === 'shop' ||
      this.state === 'levelClear' ||
      this.state === 'dead' ||
      this.state === 'won'
    ) {
      this.state = 'menu';
      this.menuPage = 'main';
      this.menuSelection = this.saveState !== undefined ? 1 : 0;
      this.clearPauseMs = 0;
      this.endPauseMs = 0;
      this.continueOfferMs = 0;
      this.devRunActive = false;
      this.devRunCompleted = false;
      this.enemies = [];
      this.playerProjectiles = [];
      this.enemyProjectiles = [];
      this.pickups = [];
      this.explosions = [];
      this.sparks = [];
      this.shakeMs = 0;
      this.hitStopMs = 0;
      this.toastMs = 0;
      this.toastMessage = '';
    }
  }

  // OK during the death / victory outro skips straight to the results screen.
  skipToResults(): void {
    if (this.state === 'dead' || this.state === 'won') {
      this.enterResults();
    }
  }

  // Reduced-motion toggle, available on the start menu. Persists across runs.
  toggleReducedMotion(): void {
    if (this.state !== 'menu') {
      return;
    }
    this.reduceMotion = !this.reduceMotion;
  }

  isReducedMotion(): boolean {
    return this.reduceMotion;
  }

  // True while the death outro is offering a paid continue the player can afford.
  canContinue(): boolean {
    return this.state === 'dead' && this.continuesUsed < CONTINUE_MAX && this.credits >= CONTINUE_COST;
  }

  // Spend credits to revive mid-run instead of ending the run. Returns true if accepted.
  useContinue(): boolean {
    if (!this.canContinue()) {
      return false;
    }
    this.credits -= CONTINUE_COST;
    this.continuesUsed += 1;
    this.continueOfferMs = 0;
    this.endPauseMs = 0;
    this.state = 'playing';
    this.player.hp = Math.max(1, Math.round(this.player.maxHp * CONTINUE_HP_RATIO));
    this.player.shield = this.player.maxShield;
    this.player.invulnerableMs = 2600;
    this.enemyProjectiles = [];
    this.addShake(SHAKE_MEDIUM_MS);
    this.setToast('CONTINUE - BACK IN THE FIGHT');
    return true;
  }

  private difficultyConfig(): HosanaptorDifficultyConfig {
    return HOSANAPTOR_DIFFICULTY_CONFIG[this.difficulty];
  }

  private getMaxShield(): number {
    if (this.upgrades.shield <= 0) {
      return 0;
    }
    const shieldHits = this.difficultyConfig().shieldHitsByTier;
    return shieldHits[this.upgrades.shield - 1] ?? shieldHits[shieldHits.length - 1] ?? 0;
  }

  private getMaxWingmanHp(): number {
    return this.upgrades.wingman > 0 ? this.difficultyConfig().wingmanHp : 0;
  }

  private refillWingman(): void {
    this.player.wingmanMaxHp = this.getMaxWingmanHp();
    this.player.wingmanHp = this.player.wingmanMaxHp;
    if (this.player.wingmanHp > 0) {
      this.resetWingmanPosition();
    }
  }

  // Move the menu cursor within the active start-menu page or paused settings overlay.
  moveMenuCursor(delta: number): void {
    if (this.state !== 'menu' && this.state !== 'paused') {
      return;
    }
    const count = this.menuOptionList().length;
    this.menuSelection = (this.menuSelection + delta + count) % count;
  }

  // OK on the start menu or paused settings overlay: Play/Load are menu-only, while
  // Settings rows can be used while paused without restarting the run.
  confirmMenuSelection(): boolean {
    if (this.state !== 'menu' && this.state !== 'paused') {
      return false;
    }
    const options = this.menuOptionList();
    const option = options[this.menuSelection];
    if (!option || !option.enabled) {
      return false;
    }
    if (option.action === 'playFresh') {
      if (this.state !== 'menu') {
        return false;
      }
      this.reset();
      this.clearSave();
      return true;
    }
    if (option.action === 'loadGame') {
      if (this.state !== 'menu' && this.state !== 'paused') {
        return false;
      }
      this.resumeFromSave();
      return true;
    }
    if (
      option.action === 'toggleSfx' ||
      option.action === 'adjustSfxVolume' ||
      option.action === 'toggleMusic' ||
      option.action === 'adjustMusicVolume'
    ) {
      return true;
    }
    if (option.action === 'openSettings') {
      if (this.state !== 'menu' && this.state !== 'paused') {
        return false;
      }
      this.menuPage = 'settings';
      this.menuSelection = 0;
      return true;
    }
    if (option.action === 'setDifficulty') {
      if (this.state !== 'menu') {
        return false;
      }
      this.cycleDifficulty();
      return true;
    }
    if (option.action === 'back') {
      return this.backMenuPage();
    }
    return false;
  }

  backMenuPage(): boolean {
    if (this.state === 'paused' && this.menuPage === 'settings') {
      this.menuPage = 'main';
      this.menuSelection = 2;
      return true;
    }
    if (this.state === 'paused' && this.menuPage === 'main') {
      this.state = 'playing';
      this.menuSelection = 0;
      return true;
    }
    if (this.state !== 'menu' || this.menuPage !== 'settings') {
      return false;
    }
    this.menuPage = 'main';
    this.menuSelection = 2;
    return true;
  }

  private cycleDifficulty(): void {
    const index = HOSANAPTOR_DIFFICULTY_ORDER.indexOf(this.difficulty);
    const nextIndex = (index + 1) % HOSANAPTOR_DIFFICULTY_ORDER.length;
    this.difficulty = HOSANAPTOR_DIFFICULTY_ORDER[nextIndex];
    this.applyDurableUpgradeStats(false);
  }

  private menuOptionList(): HosanaptorMenuOption[] {
    if (this.menuPage === 'settings') {
      const options: HosanaptorMenuOption[] = [];
      if (this.state === 'menu') {
        options.push(
        {
          id: this.difficulty,
          action: 'setDifficulty',
          label: `Difficulty: ${HOSANAPTOR_DIFFICULTY_LABELS[this.difficulty]}`,
          description: 'OK cycles Easy, Medium, Hard',
          enabled: true,
        },
        );
      }
      options.push(
        {
          id: undefined,
          action: 'toggleSfx',
          label: 'Sound FX',
          description: 'Toggle weapon, hit, pickup and menu feedback sounds',
          enabled: true,
        },
        {
          id: undefined,
          action: 'adjustSfxVolume',
          label: 'FX Volume',
          description: 'Left/Right tune sound effect volume',
          enabled: true,
        },
        {
          id: undefined,
          action: 'toggleMusic',
          label: 'Music',
          description: 'Toggle background music separately from sound effects',
          enabled: true,
        },
        {
          id: undefined,
          action: 'adjustMusicVolume',
          label: 'Music Volume',
          description: 'Left/Right tune gameplay music volume',
          enabled: true,
        },
        {
          id: undefined,
          action: 'back',
          label: 'Back',
          description: this.state === 'paused' ? 'Return to the pause menu' : 'Return to the main menu',
          enabled: true,
        },
      );
      return options;
    }
    const save = this.saveState;
    if (this.state === 'paused') {
      return [
        {
          id: undefined,
          action: 'back',
          label: 'Resume Game',
          description: 'Return to gameplay',
          enabled: true,
        },
        {
          id: undefined,
          action: 'loadGame',
          label: 'Load Game',
          description: save ? `Start Level ${save.level} (${save.difficulty.toUpperCase()})` : 'No autosave found',
          enabled: save !== undefined,
        },
        {
          id: undefined,
          action: 'openSettings',
          label: 'Settings',
          description: 'Sound effects and music',
          enabled: true,
        },
      ];
    }
    return [
      {
        id: undefined,
        action: 'playFresh',
        label: 'Play',
        description: `Start a new ${HOSANAPTOR_DIFFICULTY_LABELS[this.difficulty]} run`,
        enabled: true,
      },
      {
        id: undefined,
        action: 'loadGame',
        label: 'Load Game',
        description: save ? `Start Level ${save.level} (${save.difficulty.toUpperCase()})` : 'No autosave found',
        enabled: save !== undefined,
      },
      {
        id: undefined,
        action: 'openSettings',
        label: 'Settings',
        description: 'Difficulty, sound effects and music',
        enabled: true,
      },
    ];
  }

  private getMenuSnapshot(): HosanaptorMenuSnapshot | undefined {
    if (this.state !== 'menu' && this.state !== 'paused') {
      return undefined;
    }
    return { page: this.menuPage, selection: this.menuSelection, options: this.menuOptionList() };
  }

  // Begin the death / victory outro before the results screen.
  private beginEndSequence(outcome: HosanaptorRunOutcome): void {
    this.state = outcome;
    this.runOutcome = outcome;
    this.endPauseMs = outcome === 'won' ? RESULTS_WIN_PAUSE_MS : RESULTS_DEAD_PAUSE_MS;
    // On death, open the spend-credits continue window before the outro proceeds.
    this.continueOfferMs = outcome === 'dead' ? CONTINUE_OFFER_MS : 0;
    // A full clear (final boss down) consumes the checkpoint so Load Game disappears.
    // Death keeps the checkpoint so the player can resume from it.
    if (outcome === 'won' && !this.devRunActive) {
      this.clearSave();
    }
  }

  // Freeze the final figures and update the persisted records (flagging the rig to save).
  private enterResults(): void {
    if (this.devRunActive) {
      this.completeDevRunToMenu();
      return;
    }
    this.sfxEvents.push('resultsSting');
    this.state = 'results';
    this.isNewHighScore = this.score > this.highScore;
    if (this.isNewHighScore) {
      this.highScore = this.score;
    }
    if (this.level > this.bestLevel) {
      this.bestLevel = this.level;
    }
    this.recordsDirty = true;
  }

  private getResultsSnapshot(): HosanaptorResultsSnapshot | undefined {
    if (this.state !== 'results') {
      return undefined;
    }
    const accuracy = this.stats.shotsFired > 0 ? this.stats.shotsHit / this.stats.shotsFired : 0;
    return {
      outcome: this.runOutcome,
      level: this.level,
      difficulty: this.difficulty,
      score: this.score,
      timeMs: this.elapsedMs,
      stats: { ...this.stats },
      accuracy,
      highScore: this.highScore,
      bestLevel: this.bestLevel,
      isNewHighScore: this.isNewHighScore,
    };
  }

  // 0..1 progress toward the level deadline; pinned at 1 once the boss is on the field.
  private getLevelProgress(): number {
    if (this.bossSpawned) {
      return 1;
    }
    const denom = this.getLevelActiveDurationMs();
    if (denom <= 0) {
      return 0;
    }
    return this.clamp(this.levelElapsedMs / denom, 0, 1);
  }

  togglePaused(): void {
    if (this.state === 'paused') {
      this.state = 'playing';
      this.menuPage = 'main';
      this.menuSelection = 0;
    } else if (this.state === 'playing') {
      this.state = 'paused';
      this.menuPage = 'main';
      this.menuSelection = 0;
    }
  }

  tick(deltaMs: number, input: HosanaptorInputState, width = 1920, height = 1080): HosanaptorSnapshot {
    this.width = width;
    this.height = height;
    const dt = Math.min(deltaMs, 50);
    // Drain point: every simulation push below happens later in this same tick, and
    // UI/input cues are played controller-side, so clearing here is safe.
    this.sfxEvents = [];

    // Screen-shake winds down on real time in every state so it never sticks (e.g.
    // a shake fired on death keeps decaying while the dead overlay is up).
    this.shakeMs = Math.max(0, this.shakeMs - dt);

    // The start menu, shop and results screen freeze the action until the player acts.
    if (
      this.state === 'menu' ||
      this.state === 'paused' ||
      this.state === 'results' ||
      this.state === 'shop'
    ) {
      return this.getSnapshot();
    }

    if (this.state === 'levelClear') {
      this.clearPauseMs -= dt;
      this.elapsedMs += dt;
      this.updateExplosions(dt);
      this.updateSparks(dt);
      if (this.clearPauseMs <= 0) {
        this.enterShop();
      }
      return this.getSnapshot();
    }

    // Death / victory outro: keep the explosions and sparks playing for a beat, then
    // slide into the results screen.
    if (this.state === 'dead' || this.state === 'won') {
      this.elapsedMs += dt;
      this.updateExplosions(dt);
      this.updateSparks(dt);
      // While a paid continue is on offer and affordable, hold the outro so the player
      // has time to decide; once the window lapses, fall back to the normal countdown.
      if (this.canContinue() && this.continueOfferMs > 0) {
        this.continueOfferMs = Math.max(0, this.continueOfferMs - dt);
        return this.getSnapshot();
      }
      this.endPauseMs -= dt;
      if (this.endPauseMs <= 0) {
        this.enterResults();
      }
      return this.getSnapshot();
    }

    // Big-impact hit-stop: freeze movement, spawns, collisions and timers for a few
    // frames so heavy hits land with weight. Destroyed entities are still purged (a
    // nuke's victims are already dead and invisible) so the game state stays correct.
    if (this.hitStopMs > 0) {
      this.hitStopMs = Math.max(0, this.hitStopMs - dt);
      this.cleanup();
      return this.getSnapshot();
    }

    this.elapsedMs += dt;
    // The level-start intro freezes the level clock so the splash gates the first
    // waves instead of letting them pile up behind it.
    if (this.levelIntroMs > 0) {
      this.levelIntroMs = Math.max(0, this.levelIntroMs - dt);
    } else {
      this.levelElapsedMs += dt;
    }
    this.fireCooldownMs = Math.max(0, this.fireCooldownMs - dt);
    this.rocketCooldownMs = Math.max(0, this.rocketCooldownMs - dt);
    this.wingmanFireCooldownMs = Math.max(0, this.wingmanFireCooldownMs - dt);
    this.wingmanHitCooldownMs = Math.max(0, this.wingmanHitCooldownMs - dt);
    this.updateToast(dt);
    this.updateCombo(dt);
    this.player.invulnerableMs = Math.max(0, this.player.invulnerableMs - dt);
    this.updateWeaponState(dt);

    this.movePlayer(input, dt);
    this.updateWingman(dt);
    if (this.meteorShowerMs <= 0 && (input.fire || this.levelElapsedMs < 2600)) {
      this.firePlayerWeapon();
    }
    if (this.meteorShowerMs <= 0) {
      this.updateChargeShot(input, dt);
    } else {
      this.chargeMs = 0;
      this.player.chargeRatio = 0;
    }

    // Adaptive density governor: react to the REAL delivered frame interval (deltaMs,
    // not the anti-tunnelling-clamped dt) before this frame's spawns are paced. Default
    // is uncapped; only sustained over-budget device frames tighten it.
    this.updateDensityGovernor(deltaMs);

    this.updateScheduledEvents(dt);
    const meteorShowerActive = this.updateMeteorShower(dt);
    if (!meteorShowerActive) {
      this.spawnWaves();
    }
    this.spawnScheduledPickups();
    this.updateEnemies(dt);
    this.updateProjectiles(dt);
    this.updatePickups(dt);
    this.updateExplosions(dt);
    this.updateSparks(dt);
    this.updateBeam(dt);
    this.resolveCollisions();
    if (meteorShowerActive) {
      this.clearFieldForMeteorShower();
    }
    this.cleanup();
    this.checkLevelProgress();

    return this.fillReusedSnapshot();
  }




  // The per-frame snapshot for the PLAYING path of tick(). Building the ~30-key
  // snapshot object fresh costs ~1.7ms/frame in interpreted BrightScript; this reuses
  // one object and re-assigns its fields in place. The public getSnapshot() stays
  // fresh-allocating (tests and rare controller paths rely on distinct objects).
  // Field list MUST mirror getSnapshot below.
  private reusedSnapshot: HosanaptorSnapshot | undefined;

  private fillReusedSnapshot(): HosanaptorSnapshot {
    const target = this.reusedSnapshot;
    if (target === undefined) {
      this.reusedSnapshot = this.getSnapshot();
      return this.reusedSnapshot;
    }
    // Manual scan, boss levels only: find() invokes a closure per element in
    // transpiled code, and non-boss levels can never contain a boss.
    let boss: HosanaptorEnemySnapshot | undefined = undefined;
    if (this.bossSpawned) {
      for (const enemy of this.enemies) {
        if (enemy.kind === 'boss') {
          boss = enemy;
          break;
        }
      }
    }
    let eventWarning: string | undefined = undefined;
    if (this.eventWarningMs > 0 && this.pendingEventKind !== undefined) {
      eventWarning = EVENT_WARNING_TEXT[this.pendingEventKind];
    }
    let intro: HosanaptorLevelIntroSnapshot | undefined = undefined;
    if (this.state === 'playing' && this.levelIntroMs > 0) {
      intro = {
        level: this.level,
        sectorName: HOSANAPTOR_SECTOR_NAMES[this.level - 1] ?? 'DEEP SPACE',
        remainingMs: this.levelIntroMs,
        totalMs: LEVEL_INTRO_MS,
      };
    }
    target.level = this.level;
    target.state = this.state;
    target.score = this.score;
    target.credits = this.credits;
    target.combo = this.combo;
    target.multiplier = this.getMultiplier();
    target.shop = this.getShopSnapshot();
    target.menu = this.getMenuSnapshot();
    target.results = this.getResultsSnapshot();
    target.levelProgress = this.getLevelProgress();
    target.elapsedMs = this.elapsedMs;
    target.levelElapsedMs = this.levelElapsedMs;
    target.scrollY = (this.elapsedMs * this.getScrollSpeed()) % this.height;
    target.bossHp = boss?.hp ?? 0;
    target.bossMaxHp = boss?.maxHp ?? 0;
    target.player = this.refreshPlayerLoadout();
    target.wingman = this.getWingmanRect();
    target.beam = this.getBeamSnapshot();
    target.enemies = this.enemies;
    target.playerProjectiles = this.playerProjectiles;
    target.enemyProjectiles = this.enemyProjectiles;
    target.pickups = this.pickups;
    target.explosions = this.explosions;
    target.sparks = this.sparks;
    target.shakeMs = this.shakeMs;
    target.hitStopMs = this.hitStopMs;
    target.reduceMotion = this.reduceMotion;
    target.canContinue = this.canContinue();
    target.continueCost = CONTINUE_COST;
    target.message = this.getMessage();
    target.toastMessage = this.toastMessage;
    target.sfxEvents = this.sfxEvents;
    target.intro = intro;
    target.clearTally = this.state === 'levelClear' || this.state === 'shop' ? this.levelClearTally : undefined;
    target.eventWarning = eventWarning;
    return target;
  }

  getSnapshot(): HosanaptorSnapshot {
    // Manual scan, boss levels only: find() invokes a closure per element in
    // transpiled code, and non-boss levels can never contain a boss.
    let boss: HosanaptorEnemySnapshot | undefined = undefined;
    if (this.bossSpawned) {
      for (const enemy of this.enemies) {
        if (enemy.kind === 'boss') {
          boss = enemy;
          break;
        }
      }
    }
    // Computed up front with explicit guards: a ternary whose branch indexes a record
    // with a possibly-undefined key crashes on Roku (transpiled ternaries evaluate both
    // branches eagerly, so EVENT_WARNING_TEXT[invalid] would throw a Type Mismatch).
    let eventWarning: string | undefined = undefined;
    if (this.eventWarningMs > 0 && this.pendingEventKind !== undefined) {
      eventWarning = EVENT_WARNING_TEXT[this.pendingEventKind];
    }
    let intro: HosanaptorLevelIntroSnapshot | undefined = undefined;
    if (this.state === 'playing' && this.levelIntroMs > 0) {
      intro = {
        level: this.level,
        sectorName: HOSANAPTOR_SECTOR_NAMES[this.level - 1] ?? 'DEEP SPACE',
        remainingMs: this.levelIntroMs,
        totalMs: LEVEL_INTRO_MS,
      };
    }
    return {
      level: this.level,
      state: this.state,
      score: this.score,
      credits: this.credits,
      combo: this.combo,
      multiplier: this.getMultiplier(),
      shop: this.getShopSnapshot(),
      menu: this.getMenuSnapshot(),
      results: this.getResultsSnapshot(),
      levelProgress: this.getLevelProgress(),
      elapsedMs: this.elapsedMs,
      levelElapsedMs: this.levelElapsedMs,
      scrollY: (this.elapsedMs * this.getScrollSpeed()) % this.height,
      bossHp: boss?.hp ?? 0,
      bossMaxHp: boss?.maxHp ?? 0,
      // Live reference, same contract as the entity arrays below. The loadout is
      // refreshed in place (it only changes on shop purchases, but it is small).
      player: this.refreshPlayerLoadout(),
      wingman: this.getWingmanRect(),
      beam: this.getBeamSnapshot(),
      // Entity arrays are LIVE references, not copies. Deep-copying every entity each
      // frame (`.map(e => ({...e}))`) dominated the Roku frame budget — dozens of AA
      // allocations per tick plus GC. Contract: a snapshot is valid until the next
      // tick(); consumers must read values out, never hold or mutate the entities.
      enemies: this.enemies,
      playerProjectiles: this.playerProjectiles,
      enemyProjectiles: this.enemyProjectiles,
      pickups: this.pickups,
      explosions: this.explosions,
      sparks: this.sparks,
      shakeMs: this.shakeMs,
      hitStopMs: this.hitStopMs,
      reduceMotion: this.reduceMotion,
      canContinue: this.canContinue(),
      continueCost: CONTINUE_COST,
      message: this.getMessage(),
      toastMessage: this.toastMessage,
      // Live reference: tick() REASSIGNS this.sfxEvents to a fresh array at its drain
      // point (never truncates in place), so the consumer's view stays intact.
      sfxEvents: this.sfxEvents,
      intro,
      clearTally: this.state === 'levelClear' || this.state === 'shop' ? this.levelClearTally : undefined,
      eventWarning,
    };
  }

  private refreshPlayerLoadout(): HosanaptorPlayerSnapshot {
    // In-place field refresh: allocating a fresh 12-key loadout object every tick
    // showed up in the device frame profile.
    const loadout = this.player.loadout;
    if (loadout === undefined) {
      this.player.loadout = this.getPlayerLoadoutSnapshot();
      return this.player;
    }
    loadout.fireRate = this.upgrades.fireRate;
    loadout.weapon = this.baseWeaponLevel - 1;
    loadout.rocketPods = this.upgrades.rocketPods;
    loadout.wingman = this.upgrades.wingman;
    loadout.laser = this.hasLaserUpgrade ? 1 : 0;
    loadout.hull = this.upgrades.hull;
    loadout.shield = this.upgrades.shield;
    loadout.engine = this.upgrades.engine;
    loadout.nuke = this.upgrades.nuke;
    loadout.pierce = this.hasPierceUpgrade ? 1 : 0;
    loadout.magnet = this.upgrades.magnet;
    loadout.revive = this.hasReviveUpgrade ? 1 : 0;
    return this.player;
  }

  private createPlayer(): HosanaptorPlayerSnapshot {
    return {
      x: this.width / 2 - PLAYER_W / 2,
      y: this.height - PLAYER_H - PLAYER_BOTTOM_SAFE_INSET,
      width: PLAYER_W,
      height: PLAYER_H,
      hp: BASE_MAX_HP,
      maxHp: BASE_MAX_HP,
      frame: 'center',
      loadout: this.getPlayerLoadoutSnapshot(),
      weaponLevel: 1,
      weaponTimerMs: 0,
      laser: false,
      laserTimerMs: 0,
      laserCooldownMs: 0,
      rocketCooldownMs: 0,
      rocketCooldownMaxMs: ROCKET_POD_BASE_MS,
      rocketTimerMs: 0,
      nukes: 0,
      invulnerableMs: 3000,
      shield: 0,
      maxShield: 0,
      wingmanHp: 0,
      wingmanMaxHp: 0,
    };
  }

  private resetPlayerMovementState(): void {
    this.playerVx = 0;
    this.playerVy = 0;
    this.playerInputHoldMsX = 0;
    this.playerInputHoldMsY = 0;
    this.playerInputDx = 0;
    this.playerInputDy = 0;
  }

  private allocateId(): number {
    const id = this.nextId;
    this.nextId += 1;
    return id;
  }

  // Fresh-level runtime: intro splash countdown, per-level tally counters, event
  // schedule, and any half-built charge. Called at every level start (dev jumps skip
  // the intro so iteration stays fast).
  private beginLevelRuntime(withIntro: boolean): void {
    this.levelIntroMs = withIntro ? LEVEL_INTRO_MS : 0;
    this.levelKills = 0;
    this.levelCreditsEarned = 0;
    this.levelBestCombo = 0;
    this.levelClearTally = undefined;
    this.eventCursor = 0;
    this.eventWarningMs = 0;
    this.pendingEventKind = undefined;
    this.meteorShowerMs = 0;
    this.meteorBurstMs = 0;
    this.meteorSeed = 0;
    this.chargeMs = 0;
  }

  private movePlayer(input: HosanaptorInputState, dt: number): void {
    if (typeof input.touchTargetX === 'number' && typeof input.touchTargetY === 'number') {
      this.resetPlayerInputCurve();
      this.movePlayerTowardTouchTarget(input.touchTargetX, input.touchTargetY, dt);
      return;
    }

    let dx = 0;
    let dy = 0;
    if (input.left) dx -= 1;
    if (input.right) dx += 1;
    if (input.up) dy -= 1;
    if (input.down) dy += 1;

    // Build the target velocity from input, normalising diagonals before per-axis
    // tuning so the ship is not faster or slower on the diagonal.
    const inputLength = Math.sqrt(dx * dx + dy * dy);
    const nx = inputLength > 1 ? dx / inputLength : dx;
    const ny = inputLength > 1 ? dy / inputLength : dy;
    if (dx === 0 && dy === 0) {
      this.resetPlayerInputCurve();
    } else {
      this.updatePlayerInputCurve(dx, dy, dt);
    }
    const rampScaleX = dx === 0 ? 1 : this.getAxisRampScale(this.playerInputHoldMsX, PLAYER_INPUT_RAMP_MS_X, PLAYER_INITIAL_SPEED_SCALE_X);
    const rampScaleY = dy === 0 ? 1 : this.getAxisRampScale(this.playerInputHoldMsY, PLAYER_INPUT_RAMP_MS_Y, PLAYER_INITIAL_SPEED_SCALE_Y);
    const maxSpeedX = this.getMaxSpeedX();
    const maxSpeedY = this.getMaxSpeedY();
    const movementScale = typeof input.movementScale === 'number' ? this.clamp(input.movementScale, 0, 1) : 1;
    let targetVx = nx * maxSpeedX * movementScale * rampScaleX;
    let targetVy = ny * maxSpeedY * movementScale * rampScaleY;

    const minX = 12;
    const maxX = this.width - this.player.width - 12;
    const minY = this.height * 0.42;
    const maxY = this.height - this.player.height - PLAYER_BOTTOM_SAFE_INSET;

    if (dx < 0) {
      targetVx *= this.getEdgeBrakeScale(this.player.x - minX);
    } else if (dx > 0) {
      targetVx *= this.getEdgeBrakeScale(maxX - this.player.x);
    }
    if (dy < 0) {
      targetVy *= this.getEdgeBrakeScale(this.player.y - minY);
    } else if (dy > 0) {
      targetVy *= this.getEdgeBrakeScale(maxY - this.player.y);
    }

    const movingTowardEdgeX = (dx < 0 && this.player.x <= minX + 1) || (dx > 0 && this.player.x >= maxX - 1);
    const movingTowardEdgeY = (dy < 0 && this.player.y <= minY + 1) || (dy > 0 && this.player.y >= maxY - 1);
    if (movingTowardEdgeX) {
      targetVx = 0;
      if ((dx < 0 && this.playerVx < 0) || (dx > 0 && this.playerVx > 0)) this.playerVx = 0;
    }
    if (movingTowardEdgeY) {
      targetVy = 0;
      if ((dy < 0 && this.playerVy < 0) || (dy > 0 && this.playerVy > 0)) this.playerVy = 0;
    }

    // Exponential smoothing toward the target velocity. With no input the target is
    // zero, so the ship eases to a stop (inertia) instead of halting instantly.
    // Engines also sharpen thrust response: each tier shortens the acceleration time
    // constant (92 -> 62ms at tier 3), which is what actually makes SIDE movement feel
    // upgraded — short lateral bursts never reach top speed, they live in the accel.
    const approachTau = dx === 0 && dy === 0 ? PLAYER_DECEL_TAU : PLAYER_ACCEL_TAU - this.upgrades.engine * 10;
    const approach = 1 - Math.exp(-dt / approachTau);
    this.playerVx += (targetVx - this.playerVx) * approach;
    this.playerVy += (targetVy - this.playerVy) * approach;

    // Kill tiny residual drift once the stick is centred so the ship settles cleanly.
    if (dx === 0 && Math.abs(this.playerVx) < 0.0015) this.playerVx = 0;
    if (dy === 0 && Math.abs(this.playerVy) < 0.0015) this.playerVy = 0;

    const nextX = this.player.x + this.playerVx * dt;
    const nextY = this.player.y + this.playerVy * dt;
    const clampedX = this.clamp(nextX, minX, maxX);
    const clampedY = this.clamp(nextY, minY, maxY);

    // Bleed off velocity when we hit a wall so the ship does not "stick" pushing into it.
    if (clampedX !== nextX) this.playerVx = 0;
    if (clampedY !== nextY) this.playerVy = 0;
    this.player.x = clampedX;
    this.player.y = clampedY;

    this.updateBankFrame(dt);
  }

  private resetPlayerInputCurve(): void {
    this.playerInputHoldMsX = 0;
    this.playerInputHoldMsY = 0;
    this.playerInputDx = 0;
    this.playerInputDy = 0;
  }

  private updatePlayerInputCurve(dx: number, dy: number, dt: number): void {
    if (dx === 0) {
      this.playerInputHoldMsX = 0;
      this.playerInputDx = 0;
    } else if (dx !== this.playerInputDx) {
      this.playerInputHoldMsX = 0;
      this.playerInputDx = dx;
    } else {
      this.playerInputHoldMsX = Math.min(PLAYER_INPUT_RAMP_MS_X, this.playerInputHoldMsX + dt);
    }

    if (dy === 0) {
      this.playerInputHoldMsY = 0;
      this.playerInputDy = 0;
    } else if (dy !== this.playerInputDy) {
      this.playerInputHoldMsY = 0;
      this.playerInputDy = dy;
    } else {
      this.playerInputHoldMsY = Math.min(PLAYER_INPUT_RAMP_MS_Y, this.playerInputHoldMsY + dt);
    }
  }

  private getAxisRampScale(heldMs: number, rampMs: number, initialScale: number): number {
    const ramp = this.clamp(heldMs / rampMs, 0, 1);
    return initialScale + (1 - initialScale) * ramp;
  }

  private getEdgeBrakeScale(distanceToEdge: number): number {
    if (distanceToEdge >= PLAYER_EDGE_BRAKE_ZONE) {
      return 1;
    }
    return PLAYER_EDGE_BRAKE_MIN + (1 - PLAYER_EDGE_BRAKE_MIN) * this.clamp(distanceToEdge / PLAYER_EDGE_BRAKE_ZONE, 0, 1);
  }

  private movePlayerTowardTouchTarget(targetCenterX: number, targetCenterY: number, dt: number): void {
    const minX = 12;
    const maxX = this.width - this.player.width - 12;
    const minY = this.height * 0.42;
    const maxY = this.height - this.player.height - PLAYER_BOTTOM_SAFE_INSET;
    const minCenterX = minX + this.player.width / 2;
    const maxCenterX = maxX + this.player.width / 2;
    const minCenterY = minY + this.player.height / 2;
    const maxCenterY = maxY + this.player.height / 2;
    const targetX = this.clamp(targetCenterX, minCenterX, maxCenterX) - this.player.width / 2;
    const targetY = this.clamp(targetCenterY, minCenterY, maxCenterY) - this.player.height / 2;
    const oldX = this.player.x;
    const oldY = this.player.y;
    const follow = 1 - Math.exp(-dt / 34);
    this.player.x += (targetX - this.player.x) * follow;
    this.player.y += (targetY - this.player.y) * follow;
    this.player.x = this.clamp(this.player.x, minX, maxX);
    this.player.y = this.clamp(this.player.y, minY, maxY);
    this.playerVx = dt > 0 ? (this.player.x - oldX) / dt : 0;
    this.playerVy = dt > 0 ? (this.player.y - oldY) / dt : 0;
    this.updateBankFrame(dt);
  }

  private updateBankFrame(dt: number): void {
    if (this.playerVx < -BANK_VELOCITY_THRESHOLD) {
      this.bankFrame = 'left';
      this.bankHoldMs = PLAYER_BANK_HOLD_MS;
    } else if (this.playerVx > BANK_VELOCITY_THRESHOLD) {
      this.bankFrame = 'right';
      this.bankHoldMs = PLAYER_BANK_HOLD_MS;
    } else {
      this.bankHoldMs = Math.max(0, this.bankHoldMs - dt);
      if (this.bankHoldMs <= 0) {
        this.bankFrame = 'center';
      }
    }
    this.player.frame = this.bankFrame;
  }

  private firePlayerWeapon(): void {
    const level = this.player.weaponLevel;
    const cx = this.player.x + this.player.width / 2;
    const y = this.player.y - 24;

    if (this.fireCooldownMs <= 0) {
      this.fireCannonVolley(level, cx, y);
    }

    const rocketTier = this.getEffectiveRocketTier();
    if (rocketTier > 0 && this.rocketCooldownMs <= 0) {
      this.sfxEvents.push('missileLaunch');
      this.rocketCooldownMs = Math.max(
        950,
        ROCKET_POD_BASE_MS - rocketTier * ROCKET_POD_TIER_MS - this.upgrades.fireRate * ROCKET_POD_FIRE_RATE_MS,
      );
      this.rocketCooldownMaxMs = this.rocketCooldownMs;
      if (rocketTier >= 2) {
        this.addPlayerProjectile(cx - 30, y + 24, 0, -MISSILE_SPEED, 'missile', 3);
        this.addPlayerProjectile(cx + 8, y + 24, 0, -MISSILE_SPEED, 'missile', 3);
      } else {
        this.addPlayerProjectile(cx - 11, y + 18, 0, -MISSILE_SPEED, 'missile', 3);
      }
    }

    if (this.isWingmanActive() && this.wingmanFireCooldownMs <= 0) {
      this.wingmanFireCooldownMs = Math.max(170, WINGMAN_FIRE_MS - this.upgrades.fireRate * WINGMAN_FIRE_RATE_MS);
      this.sfxEvents.push('blasterFire');
      for (const wingman of this.getWingmanMuzzles()) {
        this.addPlayerProjectile(wingman.x - 7, wingman.y, 0, -PLAYER_SHOT_SPEED * 0.92, 'player', 1);
      }
    }
  }

  private getWingmanMuzzles(): Array<{ x: number; y: number }> {
    const rect = this.getWingmanRect();
    if (!rect) {
      return [];
    }
    return [{ x: rect.x + rect.width / 2, y: rect.y + rect.height * 0.18 }];
  }

  private fireCannonVolley(level: number, cx: number, y: number): void {
    const volleySize = level >= 3 ? 5 : level >= 2 ? 3 : 1;
    if (this.playerProjectiles.length + volleySize > this.maxPlayerProjectiles) {
      return;
    }
    this.sfxEvents.push(level >= 2 ? 'spreadFire' : 'blasterFire');
    // Higher weapon tiers + the Fire Rate upgrade both tighten cadence, floored so it
    // stays readable.
    this.fireCooldownMs = Math.max(58, PLAYER_FIRE_MS - (level - 1) * 9 - this.upgrades.fireRate * 11);
    // Muzzle flash at the cannon mouth so each shot pops; size grows with weapon tier.
    const muzzleSize = 44 + (level - 1) * 10;
    this.spawnSpark('muzzle', cx - muzzleSize / 2, y - muzzleSize / 2, muzzleSize, muzzleSize, MUZZLE_LIFE_MS);
    // Center cannon — always present, hits harder once the side guns come online.
    this.addPlayerProjectile(cx - 8, y, 0, -PLAYER_SHOT_SPEED, 'player', level >= 2 ? 2 : 1);
    if (level >= 2) {
      // Twin angled side guns for a wider sweep.
      this.addPlayerProjectile(cx - 36, y + 14, -0.16, -PLAYER_SHOT_SPEED * 0.94, 'player', 1);
      this.addPlayerProjectile(cx + 20, y + 14, 0.16, -PLAYER_SHOT_SPEED * 0.94, 'player', 1);
    }
    if (level >= 3) {
      // Top weapon-array tier improves bullet pressure without turning every shot into
      // a rocket volley; rockets are now the separate Rocket Pods upgrade below.
      this.addPlayerProjectile(cx - 54, y + 28, -0.08, -PLAYER_SHOT_SPEED * 0.98, 'player', 1);
      this.addPlayerProjectile(cx + 38, y + 28, 0.08, -PLAYER_SHOT_SPEED * 0.98, 'player', 1);
    }
  }

  // Rocket pods fire at the shop tier, or tier 1 while a temporary rocket pickup is
  // live (the pickup never downgrades an owned higher tier).
  private getEffectiveRocketTier(): number {
    if (this.tempRocketMs > 0) {
      return Math.max(1, this.upgrades.rocketPods);
    }
    return this.upgrades.rocketPods;
  }

  private isWingmanActive(): boolean {
    return this.upgrades.wingman > 0 && this.player.wingmanHp > 0;
  }

  private getWingmanRect(): HosanaptorRect | undefined {
    if (!this.isWingmanActive()) {
      return undefined;
    }
    const wingW = Math.max(36, this.player.width * 0.46);
    const wingH = wingW * (this.player.height / this.player.width);
    return {
      x: this.wingmanX,
      y: this.wingmanY,
      width: wingW,
      height: wingH,
    };
  }

  // Park a fresh/revived drone on the player's left wing with no velocity; free
  // flight takes over from there.
  private resetWingmanPosition(): void {
    const wingW = Math.max(36, this.player.width * 0.46);
    const wingH = wingW * (this.player.height / this.player.width);
    this.wingmanX = this.player.x - wingW * 0.82;
    this.wingmanY = this.player.y + this.player.height * 0.52 - wingH / 2;
    this.wingmanVx = 0;
    this.wingmanVy = 0;
    this.wingmanWaypointIx = 0;
    this.wingmanWaypointMs = WINGMAN_WAYPOINT_MS;
  }

  // Free-flight escort: spring toward the active player-relative waypoint, hop to the
  // next on a timer, clamp to the playfield. Runs only while the drone is alive.
  private updateWingman(dt: number): void {
    if (!this.isWingmanActive()) {
      return;
    }
    this.wingmanWaypointMs -= dt;
    if (this.wingmanWaypointMs <= 0) {
      this.wingmanWaypointIx = (this.wingmanWaypointIx + 1) % WINGMAN_WAYPOINTS.length;
      // Slight deterministic per-stop variation so the orbit never turns metronomic.
      this.wingmanWaypointMs = WINGMAN_WAYPOINT_MS + ((this.wingmanWaypointIx * 217) % 600);
    }
    const wingW = Math.max(36, this.player.width * 0.46);
    const wingH = wingW * (this.player.height / this.player.width);
    const wp = WINGMAN_WAYPOINTS[this.wingmanWaypointIx];
    const targetX = this.player.x + this.player.width * 0.5 + wp[0] - wingW * 0.5;
    const targetY = this.player.y + wp[1];
    this.wingmanVx += (targetX - this.wingmanX) * WINGMAN_SPRING * dt;
    this.wingmanVy += (targetY - this.wingmanY) * WINGMAN_SPRING * dt;
    const damp = 1 - Math.min(0.5, WINGMAN_DAMP * dt);
    this.wingmanVx *= damp;
    this.wingmanVy *= damp;
    if (this.wingmanVx > WINGMAN_MAX_SPEED) this.wingmanVx = WINGMAN_MAX_SPEED;
    if (this.wingmanVx < -WINGMAN_MAX_SPEED) this.wingmanVx = -WINGMAN_MAX_SPEED;
    if (this.wingmanVy > WINGMAN_MAX_SPEED) this.wingmanVy = WINGMAN_MAX_SPEED;
    if (this.wingmanVy < -WINGMAN_MAX_SPEED) this.wingmanVy = -WINGMAN_MAX_SPEED;
    this.wingmanX += this.wingmanVx * dt;
    this.wingmanY += this.wingmanVy * dt;
    if (this.wingmanX < 6) this.wingmanX = 6;
    if (this.wingmanX > this.width - wingW - 6) this.wingmanX = this.width - wingW - 6;
    if (this.wingmanY < 40) this.wingmanY = 40;
    if (this.wingmanY > this.height - wingH - 30) this.wingmanY = this.height - wingH - 30;
  }

  private damageWingman(amount: number): void {
    if (!this.isWingmanActive()) {
      return;
    }
    // Post-hit grace: ignore further hits while the drone is still reeling.
    if (this.wingmanHitCooldownMs > 0) {
      return;
    }
    this.wingmanHitCooldownMs = WINGMAN_HIT_COOLDOWN_MS;
    const rect = this.getWingmanRect();
    this.player.wingmanHp = Math.max(0, this.player.wingmanHp - amount);
    this.sfxEvents.push(this.player.wingmanHp > 0 ? 'playerHit' : 'enemyExplode');
    if (rect) {
      this.addExplosion(rect.x - 12, rect.y - 12, rect.width + 28, rect.height + 28);
    }
    if (this.player.wingmanHp <= 0) {
      this.wingmanFireCooldownMs = 0;
      this.setToast('WINGMAN DESTROYED');
    }
  }

  // Decrement temporary pickup timers and recompute the effective weapon/laser state the
  // rest of the game (and the renderer) reads from the player snapshot.
  private updateWeaponState(dt: number): void {
    if (this.tempWeaponMs > 0) {
      this.tempWeaponMs = Math.max(0, this.tempWeaponMs - dt);
      if (this.tempWeaponMs === 0) {
        this.tempWeaponLevel = 0;
        this.sfxEvents.push('powerupExpire');
      }
    }
    if (this.laserMs > 0) {
      this.laserMs = Math.max(0, this.laserMs - dt);
      // A temporary laser pickup running out gets the same expiry cue.
      if (this.laserMs === 0 && !this.hasLaserUpgrade) {
        this.sfxEvents.push('powerupExpire');
      }
    }
    if (this.tempRocketMs > 0) {
      this.tempRocketMs = Math.max(0, this.tempRocketMs - dt);
      // Pods going quiet gets the same expiry cue unless the shop tier keeps them alive.
      if (this.tempRocketMs === 0 && this.upgrades.rocketPods <= 0) {
        this.sfxEvents.push('powerupExpire');
      }
    }
    // The shop laser runs an automatic ON/COOLDOWN duty cycle; only advance it while the
    // upgrade is owned so the accumulator stays meaningful.
    let upgradeActive = false;
    if (this.hasLaserUpgrade) {
      this.laserCycleMs = (this.laserCycleMs + dt) % (UPGRADE_LASER_ON_MS + UPGRADE_LASER_COOLDOWN_MS);
      upgradeActive = this.laserCycleMs < UPGRADE_LASER_ON_MS;
    }
    const pickupActive = this.laserMs > 0;
    const boosted = this.tempWeaponMs > 0;
    this.player.weaponLevel = boosted ? Math.max(this.baseWeaponLevel, this.tempWeaponLevel) : this.baseWeaponLevel;
    this.player.weaponTimerMs = boosted && this.tempWeaponLevel > this.baseWeaponLevel ? this.tempWeaponMs : 0;
    this.player.laser = pickupActive || upgradeActive;
    // While firing, count down the active beam: the pickup's own timer, or the time left
    // in the shop laser's ON window.
    this.player.laserTimerMs = pickupActive ? this.laserMs : upgradeActive ? UPGRADE_LASER_ON_MS - this.laserCycleMs : 0;
    // Time until the shop beam re-fires; 0 while firing, not owned, or a pickup is active.
    this.player.laserCooldownMs =
      this.hasLaserUpgrade && !upgradeActive && !pickupActive ? UPGRADE_LASER_ON_MS + UPGRADE_LASER_COOLDOWN_MS - this.laserCycleMs : 0;
    // Rocket-pod status for the HUD cooldown ring: only meaningful while pods are online.
    this.player.rocketCooldownMs = this.getEffectiveRocketTier() > 0 ? this.rocketCooldownMs : 0;
    this.player.rocketCooldownMaxMs = this.rocketCooldownMaxMs;
    this.player.rocketTimerMs = this.tempRocketMs;
    // Fire the laser-start cue once when the beam comes online (pickup or each cycle).
    if (this.player.laser && !this.prevLaser) {
      this.sfxEvents.push('laserStart');
    }
    this.prevLaser = this.player.laser;
  }

  // The laser beam ticks fixed damage into every enemy whose body overlaps the thin
  // vertical column above the ship.
  private updateBeam(dt: number): void {
    if (!this.player.laser) {
      this.beamTickMs = 0;
      return;
    }
    this.beamTickMs += dt;
    if (this.beamTickMs < BEAM_TICK_MS) {
      return;
    }
    const ticks = Math.floor(this.beamTickMs / BEAM_TICK_MS);
    this.beamTickMs -= ticks * BEAM_TICK_MS;
    // Throttled to the beam-tick cadence (a loop hum), not once per frame.
    this.sfxEvents.push('laserLoop');
    const beamX = this.player.x + this.player.width / 2;
    const left = beamX - BEAM_HALF_WIDTH;
    const right = beamX + BEAM_HALF_WIDTH;
    const playerTop = this.player.y + this.player.height * 0.4;
    for (const enemy of this.enemies) {
      if (enemy.hp <= 0) {
        continue;
      }
      if (enemy.x < right && enemy.x + enemy.width > left && enemy.y < playerTop) {
        this.damageEnemy(enemy, BEAM_DAMAGE * ticks);
      }
    }
  }

  private getBeamSnapshot(): HosanaptorBeamSnapshot | undefined {
    if (!this.player.laser) {
      return undefined;
    }
    return {
      x: this.player.x + this.player.width / 2,
      topY: 0,
      bottomY: this.player.y + 12,
      width: BEAM_HALF_WIDTH * 2,
    };
  }

  // Hold-to-charge blast: charging while the fire button is held, released as a single
  // oversized piercing bolt when the button lifts at full charge. The hold threshold
  // sits far above the double-tap nuke window, so the gestures never collide.
  private updateChargeShot(input: HosanaptorInputState, dt: number): void {
    if (input.chargePressed) {
      this.chargeMs += dt;
    } else {
      if (this.chargeMs >= CHARGE_FULL_MS) {
        this.fireChargedShot();
      }
      this.chargeMs = 0;
    }
    this.player.chargeRatio = Math.min(1, this.chargeMs / CHARGE_FULL_MS);
  }

  private fireChargedShot(): void {
    if (this.playerProjectiles.length >= this.maxPlayerProjectiles) {
      return;
    }
    const cx = this.player.x + this.player.width / 2;
    const y = this.player.y - 30;
    this.sfxEvents.push('laserStart');
    this.stats.shotsFired += 1;
    const id = this.allocateId();
    this.playerProjectiles.push({
      id,
      kind: 'player',
      charged: true,
      x: cx - 22,
      y,
      width: 44,
      height: 84,
      vx: 0,
      vy: -CHARGE_SHOT_SPEED,
      damage: CHARGE_SHOT_DAMAGE,
      hitCooldownMs: 0,
      // A charge blast carves through everything in its column.
      pierceLeft: 99,
    });
    this.spawnSpark('muzzle', cx - 44, y - 44, 88, 88, MUZZLE_LIFE_MS);
    this.addShake(SHAKE_SMALL_MS);
  }

  private addPlayerProjectile(x: number, y: number, vx: number, vy: number, kind: Projectile['kind'], damage: number): void {
    if (this.playerProjectiles.length >= this.maxPlayerProjectiles) {
      return;
    }
    this.stats.shotsFired += 1;
    const id = this.allocateId();
    this.playerProjectiles.push({
      id,
      kind,
      x,
      y,
      width: kind === 'missile' ? 22 : 16,
      height: kind === 'missile' ? 48 : 34,
      vx,
      vy,
      damage,
      hitCooldownMs: 0,
      trailMs: 0,
      // Only non-missile cannon shots pierce; missiles already carve via splash.
      pierceLeft: kind === 'player' && this.hasPierceUpgrade ? PIERCE_PASS_THROUGH : 0,
    });
  }

  private spawnWaves(): void {
    // During a meteor shower the field belongs to the meteors alone: suppress ALL
    // normal spawning (waves, ambient asteroids/hulks, the mid-run mini-boss) so the
    // player only has to dodge the rain. Enemies already on screen finish naturally.
    if (this.meteorShowerMs > 0) {
      return;
    }
    if (this.isBossLevel()) {
      if (this.bossSpawned) {
        return;
      }
      if (this.levelElapsedMs >= this.getLevelActiveDurationMs()) {
        this.spawnBoss();
        return;
      }
    } else if (this.levelElapsedMs > this.getLevelActiveDurationMs()) {
      return;
    } else {
      // Mid-run skill check: warp in a single high-HP mini-boss partway through.
      this.maybeSpawnMiniBoss();
    }

    const waveMs = this.getWaveIntervalMs();
    const targetCursor = Math.floor(this.levelElapsedMs / waveMs);
    while (this.spawnCursor < targetCursor) {
      // Device performance cap: when too many enemies are alive, hold the next wave
      // until the field thins out — total wave content is unchanged, just paced.
      // Default is uncapped (web); the Roku controller sets a cap at startup.
      if (this.enemies.length >= this.maxConcurrentEnemies) {
        return;
      }
      this.spawnWave(this.spawnCursor);
      this.spawnCursor++;
    }
  }

  // Maximum simultaneously-alive enemies before wave spawns defer. 99 = effectively
  // uncapped; constrained devices (Roku Express-class) set a measured frame budget.
  private maxConcurrentEnemies = 99;
  private configuredMaxConcurrentEnemies = GOVERNOR_MAX_CAP;
  private maxPlayerProjectiles = DEFAULT_MAX_PLAYER_PROJECTILES;
  private maxEnemyProjectiles = DEFAULT_MAX_ENEMY_PROJECTILES;
  private maxPickups = DEFAULT_MAX_PICKUPS;
  private maxConcurrentMeteors = DEFAULT_MAX_CONCURRENT_METEORS;

  setMaxConcurrentEnemies(limit: number): void {
    const cap = Math.max(4, Math.floor(limit));
    this.configuredMaxConcurrentEnemies = cap;
    this.maxConcurrentEnemies = cap;
    this.governorCap = cap;
    // An explicit cap pins the governor: the caller owns the budget from here on.
    this.governorPinned = true;
  }

  setPerformanceBudget(enemyLimit: number, playerProjectileLimit: number, enemyProjectileLimit: number): void {
    this.setMaxConcurrentEnemies(enemyLimit);
    this.maxPlayerProjectiles = Math.max(4, Math.floor(playerProjectileLimit));
    this.maxEnemyProjectiles = Math.max(4, Math.floor(enemyProjectileLimit));
    this.maxPickups = Math.max(8, Math.floor(enemyLimit) * 2);
    this.maxConcurrentMeteors = Math.max(2, Math.floor(this.maxConcurrentEnemies / 3));
  }

  // --- Adaptive density governor -------------------------------------------------
  // The original Hosanaptor's "density governor": when the real delivered frame time
  // creeps over the vsync budget, tighten the concurrent-enemy cap so wave spawns
  // defer (total wave CONTENT is unchanged — only paced); restore it as soon as frames
  // recover. This is the legitimate behaviour-reasonable lever for closing the last gap
  // to 60fps on dense scenes after the tick itself is already flat and allocation-free.
  //
  // Engaging on REAL device frame time only: tick()'s deltaMs is the actual delivered
  // frame interval. We only react inside a realistic-but-slow band (GOVERNOR_SLOW_MS..
  // GOVERNOR_IGNORE_MS); a healthy 16ms frame loosens the cap back toward uncapped, and
  // a one-shot fast-forward dt (tests / level skips, e.g. 250ms) falls ABOVE the band
  // and is ignored entirely — so the governor never engages in unit tests or on a
  // healthy web frame, keeping default behaviour (uncapped) and all sim tests intact.
  private governorFrameMs = 16; // smoothed delivered frame time (ms)
  private governorCap = 99; // current adaptive ceiling (rides toward 99 when healthy)
  private governorPinned = false; // a manual setMaxConcurrentEnemies() disables adapting

  private updateDensityGovernor(deltaMs: number): void {
    if (this.governorPinned) {
      return;
    }
    // Ignore one-shot huge frames (fast-forward / level skips): not a slowdown signal.
    if (deltaMs > GOVERNOR_IGNORE_MS) {
      return;
    }
    // EMA so a single jittery frame doesn't yank the cap; ~0.2 reacts over ~5 frames —
    // fast enough to shorten the over-budget dip when a burst of waves stacks up, slow
    // enough not to chase a single jittery frame.
    this.governorFrameMs += (deltaMs - this.governorFrameMs) * 0.2;
    if (this.governorFrameMs > GOVERNOR_SLOW_MS) {
      // Over budget: shed concurrent slots (down to the floor) to thin the field. Shed
      // harder the further over budget we are, so a heavy burst is reined in within a
      // few frames instead of bleeding a long sub-60 dip while the cap creeps down.
      const overBudget = this.governorFrameMs - GOVERNOR_SLOW_MS;
      const shed = GOVERNOR_STEP_DOWN + Math.floor(overBudget);
      this.governorCap = Math.max(GOVERNOR_MIN_CAP, this.governorCap - shed);
    } else if (this.governorFrameMs < GOVERNOR_FAST_MS) {
      // Comfortably under budget: relax back toward fully uncapped.
      this.governorCap = Math.min(GOVERNOR_MAX_CAP, this.governorCap + GOVERNOR_STEP_UP);
    }
    this.maxConcurrentEnemies = Math.floor(this.governorCap);
  }

  private resetDensityGovernor(): void {
    this.maxConcurrentEnemies = this.configuredMaxConcurrentEnemies;
    this.governorFrameMs = 16;
    this.governorCap = this.configuredMaxConcurrentEnemies;
    this.governorPinned = this.configuredMaxConcurrentEnemies < GOVERNOR_MAX_CAP;
  }

  private isBossLevel(): boolean {
    return isHosanaptorBossLevel(this.level);
  }

  private isFinalBoss(): boolean {
    return this.level >= HOSANAPTOR_FINAL_LEVEL;
  }

  private getCampaignProgress(): number {
    return Math.max(0, Math.min(1, (this.level - 1) / (HOSANAPTOR_FINAL_LEVEL - 1)));
  }

  // Smooth 1..6 campaign pressure across all ten levels. This preserves the old late-game
  // ceiling while making level 2 only a small step above level 1.
  private getDifficulty(): number {
    return 1 + this.getCampaignProgress() * 5;
  }

  private getWaveIntervalMs(): number {
    // Spawn cadence keeps tightening across all ten levels, floored so it stays fair,
    // then scaled by difficulty (easy = sparser waves, hard = denser).
    const base = 2050 - this.getCampaignProgress() * 1150;
    return Math.max(600, base * this.difficultyConfig().waveIntervalMul);
  }

  private getLevelActiveDurationMs(): number {
    if (this.devRunActive && this.devLevelDurationMinutes > 0) {
      return this.devLevelDurationMinutes * 60000;
    }
    return this.isBossLevel() ? HOSANAPTOR_BOSS_START_MS : HOSANAPTOR_LEVEL_DURATION_MS;
  }

  // Scripted set-piece events: two per non-boss level (from level 2 on), each preceded
  // by a warning banner so the spike in pressure is announced, never cheap.
  private updateScheduledEvents(dt: number): void {
    if (this.eventWarningMs > 0) {
      this.eventWarningMs = Math.max(0, this.eventWarningMs - dt);
      if (this.eventWarningMs <= 0 && this.pendingEventKind !== undefined) {
        this.executeEvent(this.pendingEventKind);
        this.pendingEventKind = undefined;
      }
      return;
    }
    if (this.isBossLevel() || this.level < 2 || this.eventCursor >= EVENT_SCHEDULE_FRACTIONS.length) {
      return;
    }
    const eventAt = this.getLevelActiveDurationMs() * EVENT_SCHEDULE_FRACTIONS[this.eventCursor];
    if (this.levelElapsedMs >= eventAt - EVENT_WARNING_MS) {
      this.pendingEventKind = EVENT_ORDER[(this.level + this.eventCursor) % EVENT_ORDER.length];
      this.eventWarningMs = EVENT_WARNING_MS;
      this.eventCursor++;
      this.sfxEvents.push('bossAlarm');
    }
  }

  private executeEvent(kind: HosanaptorEventKind): void {
    if (kind === 'asteroidField') {
      this.spawnAsteroidField();
      return;
    }
    if (kind === 'meteorShower') {
      this.spawnMeteorShower();
      return;
    }
    if (kind === 'coinTrain') {
      this.spawnCoinTrain();
      return;
    }
    this.spawnAmbush();
  }

  // A drifting belt of destructible rocks; no guns, pure navigation pressure.
  private spawnAsteroidField(): void {
    for (let i = 0; i < 8; i++) {
      const x = ((i * 157 + this.level * 83) % Math.max(1, this.width - 120)) + 20;
      this.spawnEnemy('asteroid', x, -110 - i * 90, ((i % 3) - 1) * 0.02, 0.2 + (i % 4) * 0.03, undefined, this.level < 5);
    }
  }

  // METEOR SHOWER: a timed survival PHASE. Entering it suppresses the normal enemy
  // waves (see spawnWaves) for the whole window — the only hazard is a rain of fast,
  // INDESTRUCTIBLE meteors raining in staggered bursts across the field. The player
  // can only dodge; shots pass straight through. The first burst lands immediately so
  // the banner is followed at once by rocks.
  private spawnMeteorShower(): void {
    this.addShake(SHAKE_SMALL_MS);
    this.meteorShowerMs = METEOR_SHOWER_MS;
    this.meteorBurstMs = 0;
    // A meteor shower must be a CLEAN dodge phase: clear any normal enemies already on
    // the field (and their bolts) so the only hazard is the rain. A boss never overlaps
    // a meteor shower (events only run on non-boss levels), so nothing protected is hit.
    // The cleared slots also free the entity cap so the first burst can rain immediately.
    this.clearFieldForMeteorShower();
    this.spawnMeteorBurst();
  }

  // Sweep the field clear for the meteor shower: drop every non-meteor enemy and all
  // enemy fire. In-place compaction (no array allocation) keeps only meteors.
  private clearFieldForMeteorShower(): void {
    const enemies = this.enemies;
    let write = 0;
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      if (e.kind === 'meteor') {
        e.telegraphMs = 0;
        enemies[write] = e;
        write++;
      }
    }
    enemies.length = write;
    this.enemyProjectiles.length = 0;
    this.playerProjectiles.length = 0;
  }

  // Advance the meteor-shower phase. Returns true for the whole frame when a shower was
  // active at frame start, so normal waves stay suppressed until the next tick.
  private updateMeteorShower(dt: number): boolean {
    if (this.meteorShowerMs <= 0) {
      return false;
    }
    this.clearFieldForMeteorShower();
    this.meteorShowerMs = Math.max(0, this.meteorShowerMs - dt);
    this.meteorBurstMs -= dt;
    if (this.meteorBurstMs <= 0 && this.meteorShowerMs > 0) {
      this.meteorBurstMs += METEOR_BURST_MS;
      this.spawnMeteorBurst();
    }
    return true;
  }

  // One staggered burst of meteors raining in from above on fast diagonals. Lanes and
  // drift are seeded off a monotonic counter so successive bursts spread across the
  // field instead of stacking. Respects the device entity cap so a dense phase can't
  // blow the frame budget.
  private spawnMeteorBurst(): void {
    const seed = this.meteorSeed;
    this.meteorSeed = seed + 1;
    for (let i = 0; i < METEOR_BURST_COUNT; i++) {
      if (this.countActiveMeteors() >= this.maxConcurrentMeteors) {
        return;
      }
      const x = ((seed * 211 + i * 367 + this.level * 67) % Math.max(1, this.width - 80)) + 30;
      const dir = (seed + i) % 2 === 0 ? 1 : -1;
      const vx = dir * (0.08 + (i % 3) * 0.05);
      const vy = METEOR_FALL_SPEED + ((seed + i) % 3) * 0.07;
      this.spawnEnemy('meteor', x, -80 - i * 70, vx, vy);
    }
  }

  private countActiveMeteors(): number {
    let count = 0;
    for (let i = 0; i < this.enemies.length; i++) {
      const enemy = this.enemies[i];
      if (enemy.kind === 'meteor' && enemy.hp > 0) {
        count++;
      }
    }
    return count;
  }

  // A bonus convoy: a vertical train of coins down one lane.
  private spawnCoinTrain(): void {
    const lane = this.width * (0.3 + ((this.level + this.eventCursor) % 3) * 0.2);
    for (let i = 0; i < 8; i++) {
      if (this.pickups.length >= this.maxPickups) {
        return;
      }
      this.spawnCoin(lane - COIN_SIZE / 2, -50 - i * 64, 15, 0);
    }
  }

  // Fighters strafing in from both flanks at mid-screen (warp-in flagged like any
  // spawn, and announced by the warning banner before that).
  private spawnAmbush(): void {
    for (let i = 0; i < 2; i++) {
      this.spawnEnemy('fighter', -90 - i * 120, this.height * 0.3 + i * 90, 0.3, 0.02, 'strafe');
      this.spawnEnemy('fighter', this.width + 30 + i * 120, this.height * 0.34 + i * 90, -0.3, 0.02, 'strafe');
    }
  }

  private spawnScheduledPickups(): void {
    const dropCount = this.getNukeDropCount();
    while (this.nukeDropCursor < dropCount && this.levelElapsedMs >= this.getNukeDropTime(this.nukeDropCursor, dropCount)) {
      if (this.pickups.length >= this.maxPickups) {
        return;
      }
      this.spawnPickup('nuke', this.getNukeDropX(this.nukeDropCursor), -64, 54, 54, NUKE_DROP_SPEED);
      this.nukeDropCursor++;
    }
  }

  private getNukeDropCount(): number {
    // Spread more nuke drops across the longer (~5 min) levels; boss levels stay lean.
    return this.isBossLevel() ? 2 : 4;
  }

  private getNukeDropTime(index: number, dropCount: number): number {
    return Math.floor(this.getLevelActiveDurationMs() * ((index + 1) / (dropCount + 1)));
  }

  private getNukeDropX(index: number): number {
    const lanes = [0.24, 0.5, 0.76];
    const lane = lanes[(index + this.level - 1) % lanes.length];
    return this.width * lane - 27;
  }

  private spawnWave(index: number): void {
    // The sector art is full of floating rock — make some of it physical: a slow
    // destructible asteroid drifts through combat every few waves from level 2 on.
    this.maybeSpawnAmbientAsteroid(index);
    // From level 4 on, sprinkle the specialist enemies on top of the base wave.
    if (this.level >= 4) {
      this.spawnSpecials(index);
    }
    const difficulty = this.getDifficulty();
    const laneCount = this.level === 1 ? 4 : 5;
    const laneWidth = this.width / (laneCount + 1);
    const pattern = (index + this.level) % 6;
    const baseY = -120;
    if (this.level === 1) {
      const lane = (index % laneCount) + 1;
      const kind: HosanaptorEnemyKind = index % 4 === 3 ? 'fighter' : 'scout';
      this.spawnEnemy(kind, laneWidth * lane - 38, baseY, Math.sin(index) * 0.04, 0.17 + difficulty * 0.02);
      if (index > 2 && index % 3 === 0) {
        const mirrorLane = laneCount + 1 - lane;
        this.spawnEnemy('scout', laneWidth * mirrorLane - 35, baseY - 72, -Math.sin(index) * 0.04, 0.18 + difficulty * 0.02);
      }
      return;
    }
    if (pattern === 0) {
      // Sine-swoop: a staggered line of scouts that weaves across as it descends.
      this.spawnSineSwoop(baseY, laneCount, laneWidth, difficulty);
      return;
    }
    if (pattern === 1) {
      const fromLeft = index % 2 === 0;
      for (let i = 0; i < 3; i++) {
        this.spawnEnemy('fighter', fromLeft ? -80 - i * 90 : this.width + i * 90, baseY - i * 80, fromLeft ? 0.22 : -0.22, 0.22);
      }
      return;
    }
    if (pattern === 2) {
      this.spawnEnemy('gunship', this.width * 0.24, baseY - 80, 0.04, 0.15 + difficulty * 0.02);
      this.spawnEnemy('gunship', this.width * 0.7, baseY - 180, -0.04, 0.15 + difficulty * 0.02);
      this.spawnGroundColumn(index);
      return;
    }
    if (pattern === 4) {
      // V-wing: a chevron of fighters with a scout point, dropping in formation.
      this.spawnVWing(baseY, difficulty);
      return;
    }
    if (pattern === 5) {
      // Pincer: two converging columns that close in from both edges.
      this.spawnPincer(baseY, difficulty);
      return;
    }
    for (let i = 1; i <= laneCount; i++) {
      this.spawnEnemy(i % 2 === 0 ? 'fighter' : 'scout', laneWidth * i - 40, baseY - i * 42, Math.sin(i) * 0.06, 0.18 + difficulty * 0.03);
    }
    this.spawnGroundColumn(index);
  }

  // Ambient hazards: a lone drifting asteroid every few waves, and every several waves
  // a big derelict hulk (station/wreck/planetoid) — slow, tanky, physical. Both are
  // deterministic (index/level derived) and sparse so they read as terrain, not waves.
  private maybeSpawnAmbientAsteroid(index: number): void {
    if (this.level < 2) {
      return;
    }
    // Ambient set pieces respect the device entity cap too — they are full physical
    // enemies and were bypassing the wave-spawn budget.
    if (this.enemies.length >= this.maxConcurrentEnemies) {
      return;
    }
    if (index % 3 === 1) {
      const x = ((index * 263 + this.level * 131) % Math.max(1, this.width - 140)) + 20;
      const vx = (((index + this.level) % 3) - 1) * 0.03;
      this.spawnEnemy('asteroid', x, -130, vx, 0.16 + (index % 4) * 0.02);
    }
    if (index % 5 === 2) {
      const x = ((index * 487 + this.level * 211) % Math.max(1, this.width - 260)) + 30;
      const vx = (((index + this.level) % 3) - 1) * 0.015;
      this.spawnEnemy('hulk', x, -240, vx, 0.09 + (index % 3) * 0.015);
      // Per-variant hitboxes matching the renderer's art pick (fx.hulks[id % 5]):
      // 0/1 = shaded boulders, 2 = rocky planetoid, 3 = ringed gas planet, 4 = ice.
      const hulk = this.enemies[this.enemies.length - 1];
      const variant = hulk.id % 5;
      if (variant === 2 || variant === 4) {
        hulk.width = 170;
        hulk.height = 170;
      } else if (variant === 3) {
        hulk.width = 230;
        hulk.height = 185;
      }
    }
  }

  // Scripted formations layered on top of the base waves for visual variety.
  private spawnSineSwoop(baseY: number, laneCount: number, laneWidth: number, difficulty: number): void {
    const vy = 0.2 + difficulty * 0.035;
    for (let i = 1; i <= laneCount; i++) {
      const dir = i % 2 === 0 ? 1 : -1;
      this.spawnEnemy('scout', laneWidth * i - 35, baseY - i * 44, dir * 0.16, vy);
    }
  }

  private spawnVWing(baseY: number, difficulty: number): void {
    const cx = this.width / 2;
    const vy = 0.22 + difficulty * 0.02;
    const offsets = [-2, -1, 0, 1, 2];
    for (const offset of offsets) {
      const kind: HosanaptorEnemyKind = offset === 0 ? 'fighter' : 'scout';
      this.spawnEnemy(kind, cx + offset * 150 - 40, baseY - Math.abs(offset) * 72, offset * 0.04, vy);
    }
  }

  private spawnPincer(baseY: number, difficulty: number): void {
    const vy = 0.2 + difficulty * 0.02;
    for (let i = 0; i < 3; i++) {
      this.spawnEnemy('fighter', -70 - i * 80, baseY - i * 50, 0.26, vy);
      this.spawnEnemy('fighter', this.width + i * 80, baseY - i * 50, -0.26, vy);
    }
  }

  // Specialist enemies layered onto later levels for variety: kamikaze divers, an orb
  // turret with floating mines, an elite escort guarding a splitter, plus scripted
  // loop/split squadrons and horizontal strafing runs.
  private spawnSpecials(index: number): void {
    const variant = (index + this.level) % 5;
    if (variant === 0) {
      this.spawnEnemy('kamikaze', this.width * 0.3, -140, 0, 0.5);
      this.spawnEnemy('kamikaze', this.width * 0.7 - 72, -210, 0, 0.5);
    } else if (variant === 1 && this.level >= 5) {
      this.spawnEnemy('orb', this.width * 0.5 - 40, -160, 0.05, 0.12);
      if (this.level >= 7) {
        this.spawnEnemy('mine', this.width * 0.2, -120, 0, this.getScrollSpeed() + 0.06);
      }
    } else if (variant === 2 && this.level >= 6) {
      // The elite presses in, backs off, then returns faster while its splitter drifts in.
      this.spawnEnemy('elite', this.width * 0.4, -150, 0.06, 0.2, 'retreat');
      this.spawnEnemy('splitter', this.width * 0.62, -220, -0.05, 0.2);
    } else if (variant === 3) {
      if (index % 2 === 0) {
        this.spawnLoopSquad(index);
      } else {
        this.spawnSplitChevron();
      }
    } else if (variant === 4 && this.level >= 5) {
      this.spawnStrafeRun(index);
    }
  }

  // A trio of scouts that swirl through loop-the-loops as they cross the field.
  private spawnLoopSquad(index: number): void {
    const fromLeft = index % 4 < 2;
    for (let i = 0; i < 3; i++) {
      this.spawnEnemy(
        'scout',
        fromLeft ? -90 - i * 110 : this.width + 20 + i * 110,
        -90 - i * 60,
        fromLeft ? 0.16 : -0.16,
        0.14,
        'loop',
      );
    }
  }

  // A chevron that descends in formation, then breaks into two outward arcs at the
  // trigger line.
  private spawnSplitChevron(): void {
    const cx = this.width / 2;
    const offsets = [-1.5, -0.5, 0.5, 1.5];
    for (const offset of offsets) {
      this.spawnEnemy('scout', cx + offset * 130 - 35, -100 - Math.abs(offset) * 56, offset * 0.02, 0.24, 'split');
    }
  }

  // Fighters that cross the upper field horizontally, dropping a line lower on each
  // re-entry pass.
  private spawnStrafeRun(index: number): void {
    const fromLeft = index % 2 === 0;
    for (let i = 0; i < 2; i++) {
      this.spawnEnemy(
        'fighter',
        fromLeft ? -110 - i * 150 : this.width + 30 + i * 150,
        80 + i * 76,
        fromLeft ? 0.34 : -0.34,
        0.015,
        'strafe',
      );
    }
  }

  private spawnGroundColumn(index: number): void {
    const groundKinds: HosanaptorEnemyKind[] = ['turret', 'tank', 'bunker', 'sam'];
    const xChoices = [this.width * 0.12, this.width * 0.24, this.width * 0.72, this.width * 0.84];
    const count = this.level < 4 ? 1 : this.level < 7 ? 2 : 3;
    for (let i = 0; i < count; i++) {
      const kind = groundKinds[(index + i + this.level) % groundKinds.length];
      const x = xChoices[(index + i * 2) % xChoices.length] + ((index % 3) - 1) * 38;
      this.spawnEnemy(kind, x, -180 - i * 120, 0, this.getScrollSpeed());
    }
  }

  private spawnEnemy(kind: HosanaptorEnemyKind, x: number, y: number, vx: number, vy: number, pattern?: HosanaptorEnemyMovementPattern, forceSpawn?: boolean): void {
    if (forceSpawn !== true && this.enemies.length >= this.maxConcurrentEnemies) {
      return;
    }
    const size = this.getEnemySize(kind);
    const hp = this.getEnemyHp(kind);
    const cfg = this.difficultyConfig();
    const id = this.allocateId();
    this.enemies.push({
      id,
      kind,
      x,
      y,
      width: size[0],
      height: size[1],
      hp,
      maxHp: hp,
      hitFlashMs: 0,
      bossPhase: 0,
      telegraphMs: 0,
      spawnWarpMs: ENEMY_SPAWN_WARP_MS,
      vx,
      // Difficulty scales how fast enemies descend.
      vy: vy * cfg.speedMul,
      phase: id * 0.37,
      fireMs: (1500 + ((id * 137) % 1500)) * cfg.fireRateMul,
      pattern,
      patternStage: 0,
    });
  }

  private getEnemySize(kind: HosanaptorEnemyKind): [number, number] {
    if (kind === 'gunship') return [132, 86];
    if (kind === 'fighter') return [112, 100];
    if (kind === 'elite') return [122, 110];
    if (kind === 'kamikaze') return [90, 90];
    if (kind === 'mine') return [78, 78];
    if (kind === 'orb') return [94, 94];
    if (kind === 'splitter') return [116, 96];
    if (kind === 'turret') return [76, 76];
    if (kind === 'tank') return [102, 90];
    if (kind === 'bunker') return [136, 94];
    if (kind === 'sam') return [92, 106];
    if (kind === 'asteroid') return [86, 76];
    if (kind === 'meteor') return [78, 70];
    if (kind === 'hulk') return [200, 144];
    if (kind === 'bossTurret') return [64, 56];
    return [94, 78];
  }

  private getEnemyHp(kind: HosanaptorEnemyKind): number {
    const difficulty = this.getDifficulty();
    const base = this.getEnemyBaseHp(kind, difficulty);
    // The chosen difficulty scales how tanky enemies are.
    return Math.max(1, Math.round(base * this.difficultyConfig().hpMul));
  }

  private getEnemyBaseHp(kind: HosanaptorEnemyKind, difficulty: number): number {
    if (kind === 'gunship') return 6 + difficulty;
    if (kind === 'elite') return 9 + difficulty;
    if (kind === 'orb') return 7 + difficulty;
    if (kind === 'splitter') return 6 + difficulty;
    if (kind === 'mine') return 4 + Math.floor(difficulty / 2);
    if (kind === 'kamikaze') return 2 + Math.floor(difficulty / 2);
    if (kind === 'fighter') return 3 + difficulty;
    if (kind === 'turret') return 4 + difficulty;
    if (kind === 'tank') return 5 + difficulty;
    if (kind === 'bunker') return 8 + difficulty;
    if (kind === 'sam') return 6 + difficulty;
    if (kind === 'asteroid') return 3 + Math.floor(difficulty / 2);
    // Meteors are indestructible (HP is never consumed); kept on the data path for
    // consistency. A nominal value so nothing divides by zero.
    if (kind === 'meteor') return 1;
    if (kind === 'hulk') return 14 + difficulty * 2;
    if (kind === 'bossTurret') return 10 + difficulty * 2;
    return 2 + Math.floor(difficulty / 2);
  }

  private spawnBoss(): void {
    this.bossSpawned = true;
    const bossKind = getHosanaptorBossKindForLevel(this.level);
    const hp = this.getBossHp();
    const id = this.allocateId();
    this.enemies.push({
      id,
      kind: 'boss',
      bossKind,
      x: this.width / 2 - 150,
      y: -230,
      width: 300,
      height: 210,
      hp,
      maxHp: hp,
      hitFlashMs: 0,
      bossPhase: 0,
      vx: 0,
      vy: 0.12,
      phase: id * 0.013,
      fireMs: this.getBossBaseFireMs(bossKind) * 0.55,
    });
    // Destructible weapon pods riding the boss wings; clearing both exposes the hull.
    this.bossPodsSpawned = true;
    this.spawnBossPod(id, -30, 110);
    this.spawnBossPod(id, 300 - 34, 110);
    this.sfxEvents.push('bossAlarm');
  }

  private spawnBossPod(parentId: number, offsetX: number, offsetY: number): void {
    const hp = Math.max(1, Math.round((10 + this.getDifficulty() * 2) * this.difficultyConfig().hpMul));
    const podId = this.allocateId();
    this.enemies.push({
      id: podId,
      kind: 'bossTurret',
      parentId,
      x: this.width / 2,
      y: -230,
      width: 64,
      height: 56,
      hp,
      maxHp: hp,
      hitFlashMs: 0,
      bossPhase: 0,
      telegraphMs: 0,
      spawnWarpMs: ENEMY_SPAWN_WARP_MS,
      vx: 0,
      vy: 0,
      phase: 0,
      fireMs: 1600 + ((podId * 137) % 800),
      parentOffsetX: offsetX,
      parentOffsetY: offsetY,
    });
  }

  private hasLiveBossPods(): boolean {
    for (const enemy of this.enemies) {
      if (enemy.kind === 'bossTurret' && enemy.hp > 0) {
        return true;
      }
    }
    return false;
  }

  private getBossHp(): number {
    const base = this.level >= HOSANAPTOR_FINAL_LEVEL
      ? 1400
      : this.level === 9
        ? 980
        : this.level === 6
          ? 720
          : 450;
    return Math.max(1, Math.round(base * this.difficultyConfig().hpMul));
  }

  // Warp in the level's single mini-boss once the run is halfway through, on non-boss
  // levels from MINIBOSS_MIN_LEVEL on. Kept deterministic (time + level gated) so it is
  // unit-testable and never stacks more than one.
  private maybeSpawnMiniBoss(): void {
    if (this.miniBossSpawned || this.level < MINIBOSS_MIN_LEVEL || this.isBossLevel()) {
      return;
    }
    if (this.levelElapsedMs >= this.getLevelActiveDurationMs() * MINIBOSS_SPAWN_FRACTION) {
      this.spawnMiniBoss();
    }
  }

  private spawnMiniBoss(): void {
    if (this.enemies.length >= this.maxConcurrentEnemies) {
      return;
    }
    this.miniBossSpawned = true;
    const hp = this.getMiniBossHp();
    const id = this.allocateId();
    this.enemies.push({
      id,
      kind: 'miniboss',
      x: this.width / 2 - 75,
      y: -180,
      width: 150,
      height: 120,
      hp,
      maxHp: hp,
      hitFlashMs: 0,
      bossPhase: 0,
      vx: 0.16,
      vy: 0.16,
      phase: 0,
      fireMs: 900,
    });
    this.addShake(SHAKE_SMALL_MS);
    this.setToast('WARNING - MINI-BOSS');
  }

  private getMiniBossHp(): number {
    const difficulty = this.getDifficulty();
    const base = 30 + difficulty * 5 + this.level * 2;
    return Math.max(1, Math.round(base * this.difficultyConfig().hpMul));
  }

  private getBossKind(enemy: Enemy): HosanaptorBossKind {
    return enemy.bossKind ?? getHosanaptorBossKindForLevel(this.level);
  }

  private getBossBaseFireMs(kind: HosanaptorBossKind): number {
    if (kind === 'mothership') return 470;
    if (kind === 'warstation') return 560;
    if (kind === 'dreadnought') return 740;
    return 660;
  }

  private getBossHoldY(kind: HosanaptorBossKind, phase: number): number {
    if (kind === 'mothership') return 54 + phase * 10;
    if (kind === 'warstation') return 78 + phase * 10;
    if (kind === 'dreadnought') return 92 + phase * 9;
    return 72 + phase * 8;
  }

  private getBossEdgePadding(kind: HosanaptorBossKind): number {
    return kind === 'mothership' ? 54 : kind === 'dreadnought' ? 82 : 96;
  }

  private updateBossMovement(enemy: Enemy, dt: number): void {
    const kind = this.getBossKind(enemy);
    const phase = enemy.bossPhase ?? 0;
    const holdY = this.getBossHoldY(kind, phase);
    const speedMul = 1 + phase * 0.22;
    const minX = this.getBossEdgePadding(kind);
    const maxX = Math.max(minX, this.width - enemy.width - minX);

    enemy.phase += dt * (kind === 'mothership' ? 0.0034 : kind === 'warstation' ? 0.0042 : kind === 'dreadnought' ? 0.0028 : 0.0036);
    if (enemy.y < holdY - 8) {
      enemy.x += Math.sin(enemy.phase * (kind === 'dreadnought' ? 0.8 : 1.1)) * 0.1 * speedMul * dt;
      enemy.y = Math.min(holdY, enemy.y + enemy.vy * dt);
    } else if (kind === 'carrier') {
      enemy.x += (Math.sin(enemy.phase) * 0.24 + Math.sin(enemy.phase * 0.43) * 0.06) * speedMul * dt;
      enemy.y = holdY + Math.sin(enemy.phase * 0.71) * (10 + phase * 5);
    } else if (kind === 'dreadnought') {
      const lurch = Math.sin(enemy.phase * 1.16);
      const drift = lurch > 0.48 ? 0.17 : lurch < -0.48 ? -0.17 : Math.sin(enemy.phase * 0.52) * 0.08;
      enemy.x += drift * speedMul * dt;
      enemy.y = holdY + Math.sin(enemy.phase * 0.63) * (14 + phase * 6);
    } else if (kind === 'warstation') {
      enemy.x += (Math.sin(enemy.phase * 1.1) * 0.18 + Math.sin(enemy.phase * 2.7) * 0.08 + Math.sin(enemy.phase * 0.31) * 0.11) * speedMul * dt;
      enemy.y = holdY + Math.sin(enemy.phase * 0.95) * (20 + phase * 7) + Math.sin(enemy.phase * 2.1) * 6;
    } else {
      enemy.x += (Math.sin(enemy.phase * 0.52) * 0.2 + Math.sin(enemy.phase * 1.34) * 0.16) * speedMul * dt;
      enemy.y = holdY + Math.sin(enemy.phase * 0.74) * (24 + phase * 10) + Math.sin(enemy.phase * 1.88) * 8;
    }

    enemy.x = this.clamp(enemy.x, minX, maxX);
    enemy.y = this.clamp(enemy.y, 20, Math.min(this.height * 0.36, holdY + 64));
  }

  private getBossFireInterval(enemy: Enemy): number {
    const phase = enemy.bossPhase ?? 0;
    const kind = this.getBossKind(enemy);
    const phaseMul = phase >= 2 ? 0.54 : phase >= 1 ? 0.72 : 1;
    return this.getBossBaseFireMs(kind) * phaseMul;
  }

  private updateEnemies(dt: number): void {
    // Field-cache the screen bounds and player-centre read once per frame: member
    // access (`this.width`, `this.player.x`) is the costliest interpreted op, and the
    // per-enemy AI branches below read these repeatedly. The player centre only needs
    // to be the kamikaze steering target, so a single hoisted value per frame is exact.
    const width = this.width;
    const height = this.height;
    const fireCeilingY = height * 0.75;
    const playerCx = this.player.x + this.player.width / 2;
    const enemies = this.enemies;
    for (let i = 0; i < enemies.length; i++) {
      const enemy = enemies[i];
      enemy.hitFlashMs = Math.max(0, (enemy.hitFlashMs ?? 0) - dt);
      enemy.spawnWarpMs = Math.max(0, (enemy.spawnWarpMs ?? 0) - dt);
      if (enemy.kind === 'boss') {
        enemy.bossTelegraphMs = Math.max(0, (enemy.bossTelegraphMs ?? 0) - dt);
        const newPhase = this.getBossPhase(enemy);
        if (newPhase > (enemy.bossPhase ?? 0)) {
          this.onBossPhaseChange(enemy, newPhase);
        }
        enemy.bossPhase = newPhase;
        this.updateBossMovement(enemy, dt);
      } else if (enemy.kind === 'bossTurret') {
        // Weapon pod: rides rigidly on its parent boss; dies the moment the boss does.
        const parent = this.findEnemyById(enemy.parentId);
        if (parent && parent.hp > 0) {
          enemy.x = parent.x + (enemy.parentOffsetX ?? 0);
          enemy.y = parent.y + (enemy.parentOffsetY ?? 0);
        } else if (enemy.hp > 0) {
          enemy.hp = 0;
          this.addExplosion(enemy.x - 10, enemy.y - 10, 90, 90);
        }
      } else if (enemy.kind === 'miniboss') {
        // Mini-boss: glides down to a hold line, then strafes side to side weaving.
        enemy.y = Math.min(150, enemy.y + enemy.vy * dt);
        enemy.phase += dt * 0.004;
        enemy.x += (enemy.vx + Math.sin(enemy.phase) * 0.05) * dt;
        if (enemy.x < 90 || enemy.x > width - enemy.width - 90) {
          enemy.vx *= -1;
        }
      } else if (this.isGroundKind(enemy.kind)) {
        enemy.phase += dt * 0.002;
        enemy.y += enemy.vy * dt;
      } else if (enemy.kind === 'kamikaze') {
        // Dive bomber: steers toward the player's column while accelerating downward.
        const targetCx = playerCx;
        const enemyCx = enemy.x + enemy.width / 2;
        enemy.vx += (targetCx > enemyCx ? 1 : -1) * 0.0016 * dt;
        enemy.vx = this.clamp(enemy.vx, -0.7, 0.7);
        enemy.vy = Math.min(0.98, enemy.vy + 0.0013 * dt);
        enemy.x += enemy.vx * dt;
        enemy.y += enemy.vy * dt;
      } else if (enemy.kind === 'mine' || enemy.kind === 'asteroid' || enemy.kind === 'hulk' || enemy.kind === 'meteor') {
        // Floating hazards: barely steer, just bob as they drift down with the field.
        // Meteors hold a straight, fast diagonal (the shower rain) with only a faint wobble.
        enemy.phase += dt * 0.004;
        const bob = enemy.kind === 'hulk' ? 0.01 : enemy.kind === 'meteor' ? 0.012 : 0.03;
        enemy.x += enemy.vx * dt + Math.sin(enemy.phase) * bob * dt;
        enemy.y += enemy.vy * dt;
      } else if (enemy.pattern !== undefined) {
        this.updatePatternedEnemy(enemy, dt);
      } else {
        enemy.phase += dt * 0.005;
        enemy.x += (enemy.vx + Math.sin(enemy.phase) * 0.045) * dt;
        enemy.y += enemy.vy * dt;
      }
      enemy.fireMs -= dt;
      const canFire = this.isShooter(enemy.kind) &&
        enemy.y > -40 &&
        enemy.y < fireCeilingY &&
        (enemy.spawnWarpMs ?? 0) <= 0 &&
        (enemy.kind !== 'boss' || (enemy.bossTelegraphMs ?? 0) <= 0);
      // Surface the wind-up so the renderer can glow before the shot lands.
      enemy.telegraphMs = canFire && enemy.fireMs > 0 && enemy.fireMs <= ENEMY_TELEGRAPH_MS ? enemy.fireMs : 0;
      if (canFire && enemy.fireMs <= 0) {
        this.fireEnemy(enemy);
        const baseFireMs = enemy.kind === 'boss'
          ? this.getBossFireInterval(enemy)
          : enemy.kind === 'miniboss'
            ? 900
            : enemy.kind === 'bossTurret'
              ? 1300
              : this.isGroundKind(enemy.kind)
                ? 1850
                : enemy.kind === 'orb'
                  ? 1500
                  : enemy.kind === 'elite'
                    ? 1400
                    : enemy.kind === 'gunship'
                      ? 1650
                      : 2200;
        enemy.fireMs = enemy.kind === 'boss' ? baseFireMs : baseFireMs * this.difficultyConfig().fireRateMul;
      }
    }
  }

  // Scripted flight behaviors assigned per-enemy by the wave spawners. Each pattern
  // owns the enemy's movement for the frame; firing still runs through the shared path.
  private updatePatternedEnemy(enemy: Enemy, dt: number): void {
    enemy.phase += dt * 0.005;
    if (enemy.pattern === 'loop') {
      // Forward drift plus a circular component: a loop-the-loop weave as it descends.
      enemy.x += (enemy.vx + Math.cos(enemy.phase * 0.9) * 0.34) * dt;
      enemy.y += (enemy.vy + Math.sin(enemy.phase * 0.9) * 0.3) * dt;
      return;
    }
    if (enemy.pattern === 'strafe') {
      // Horizontal attack run; at each edge it drops down and reverses for a re-entry
      // pass, then falls back to a plain descent after the third pass.
      enemy.x += enemy.vx * dt;
      enemy.y += enemy.vy * dt;
      const margin = 30;
      const atRightEdge = enemy.vx > 0 && enemy.x > this.width - enemy.width - margin;
      const atLeftEdge = enemy.vx < 0 && enemy.x < margin;
      if (atRightEdge || atLeftEdge) {
        enemy.vx *= -1;
        enemy.y += 130;
        enemy.patternStage = (enemy.patternStage ?? 0) + 1;
        if (enemy.patternStage >= 3) {
          enemy.pattern = undefined;
          enemy.vy = Math.max(enemy.vy, 0.22);
        }
      }
      return;
    }
    if (enemy.pattern === 'retreat') {
      // Press toward mid-screen, back off to the top, then return faster.
      enemy.x += (enemy.vx + Math.sin(enemy.phase) * 0.04) * dt;
      const stage = enemy.patternStage ?? 0;
      if (stage === 0) {
        enemy.y += enemy.vy * dt;
        if (enemy.y >= this.height * 0.32) {
          enemy.patternStage = 1;
        }
      } else if (stage === 1) {
        enemy.y -= enemy.vy * 0.8 * dt;
        if (enemy.y <= this.height * 0.1) {
          enemy.patternStage = 2;
          enemy.vy *= 1.5;
        }
      } else {
        enemy.y += enemy.vy * dt;
      }
      return;
    }
    // 'split': descend in formation until the trigger line, then arc outward.
    enemy.x += enemy.vx * dt;
    enemy.y += enemy.vy * dt;
    if ((enemy.patternStage ?? 0) === 0 && enemy.y >= this.height * 0.26) {
      enemy.patternStage = 1;
      enemy.vx = (enemy.x + enemy.width / 2 < this.width / 2 ? -1 : 1) * 0.3;
      enemy.vy *= 0.85;
    }
  }

  private findEnemyById(id: number | undefined): Enemy | undefined {
    if (id === undefined) {
      return undefined;
    }
    for (const enemy of this.enemies) {
      if (enemy.id === id) {
        return enemy;
      }
    }
    return undefined;
  }

  // Kamikazes ram, mines/asteroids/hulks are passive hazards, and splitters rely on
  // their death-split, so none of them fire projectiles.
  private isShooter(kind: HosanaptorEnemyKind): boolean {
    return kind !== 'kamikaze' && kind !== 'mine' && kind !== 'splitter' && kind !== 'asteroid' && kind !== 'hulk' && kind !== 'meteor';
  }

  // Avoid-only hazards: indestructible terrain the player must dodge. Player fire (shots,
  // missiles, beam) passes straight through and deals them no damage; they still ram the
  // player on contact. Meteors (the meteor-shower phase) and hulks ("planets") are both
  // pure obstacles. Kept as a single predicate so every damage/collision path agrees.
  private isIndestructible(kind: HosanaptorEnemyKind): boolean {
    return kind === 'meteor' || kind === 'hulk';
  }

  // Boss escalation: 0 above ~2/3 hull, 1 below it, 2 (enraged) below ~1/3.
  private getBossPhase(enemy: Enemy): number {
    const ratio = enemy.maxHp > 0 ? enemy.hp / enemy.maxHp : 1;
    if (ratio <= BOSS_PHASE3_RATIO) {
      return 2;
    }
    if (ratio <= BOSS_PHASE2_RATIO) {
      return 1;
    }
    return 0;
  }

  // Fired once when a boss crosses into a higher phase: a jolt, a flash, escort minions
  // and a toast so the escalation reads clearly.
  private onBossPhaseChange(enemy: Enemy, phase: number): void {
    this.sfxEvents.push('bossPhase');
    this.addShake(SHAKE_MEDIUM_MS);
    enemy.hitFlashMs = HOSANAPTOR_HIT_FLASH_MS;
    // Hold the boss's guns for a beat so the escalation reads before it punishes.
    enemy.bossTelegraphMs = BOSS_PHASE_TELEGRAPH_MS;
    const cx = enemy.x + enemy.width / 2;
    const escortY = enemy.y + enemy.height;
    this.spawnEnemy('fighter', cx - 160, escortY, -0.18, 0.26);
    this.spawnEnemy('fighter', cx + 100, escortY, 0.18, 0.26);
    this.setToast(phase >= 2 ? 'BOSS ENRAGED' : 'BOSS PHASE 2');
  }

  private fireEnemy(enemy: Enemy): void {
    if (!this.isShooter(enemy.kind)) {
      enemy.telegraphMs = 0;
      return;
    }
    const cx = enemy.x + enemy.width / 2;
    const cy = enemy.y + enemy.height;
    if (enemy.kind === 'boss') {
      this.fireBoss(enemy, cx, cy);
      return;
    }
    const difficulty = this.getDifficulty();
    const dx = (this.player.x + this.player.width / 2 - cx) / Math.max(1, this.height);
    if (enemy.kind === 'bossTurret') {
      // Wing pod: a single aimed heavy bolt; the pressure comes from there being two.
      this.addEnemyProjectile(cx - 9, cy - 10, this.clamp(dx, -0.22, 0.22), 0.5, 'heavy');
      return;
    }
    if (enemy.kind === 'miniboss') {
      // A heavy three-shot spread plus an aimed bolt straight at the player.
      this.addEnemyProjectile(cx - 60, cy - 10, -0.22, 0.5, 'heavy');
      this.addEnemyProjectile(cx + 60, cy - 10, 0.22, 0.5, 'heavy');
      this.addEnemyProjectile(cx - 9, cy, this.clamp(dx, -0.28, 0.28), 0.58, 'heavy');
      return;
    }
    if (enemy.kind === 'orb') {
      // Radial fan of bolts so the orb is dangerous to sit under.
      const fan = [-0.34, -0.17, 0, 0.17, 0.34];
      for (const vx of fan) {
        this.addEnemyProjectile(cx - 9, cy - 14, vx, 0.4 + difficulty * 0.015, 'heavy');
      }
      return;
    }
    if (enemy.kind === 'elite') {
      this.addEnemyProjectile(cx - 22, cy - 6, this.clamp(dx - 0.05, -0.2, 0.2), 0.46 + difficulty * 0.02, 'heavy');
      this.addEnemyProjectile(cx + 4, cy - 6, this.clamp(dx + 0.05, -0.2, 0.2), 0.46 + difficulty * 0.02, 'heavy');
      return;
    }
    if (enemy.kind === 'sam') {
      this.addEnemyProjectile(cx - 20, cy - 18, this.clamp(dx - 0.04, -0.16, 0.16), 0.38 + difficulty * 0.02, 'heavy');
      this.addEnemyProjectile(cx + 2, cy - 18, this.clamp(dx + 0.04, -0.16, 0.16), 0.38 + difficulty * 0.02, 'heavy');
      return;
    }
    const style: HosanaptorShotStyle = enemy.kind === 'gunship' ? 'heavy' : 'normal';
    this.addEnemyProjectile(cx - 9, cy - 4, this.clamp(dx, -0.14, 0.14), 0.34 + difficulty * 0.02, style);
  }

  private fireBoss(enemy: Enemy, cx: number, cy: number): void {
    const phase = enemy.bossPhase ?? 0;
    const kind = this.getBossKind(enemy);
    const aim = (this.player.x + this.player.width / 2 - cx) / Math.max(1, this.height);
    if (kind === 'carrier') {
      this.addEnemyProjectile(cx - 92, cy - 12, -0.16, 0.52, 'boss');
      this.addEnemyProjectile(cx + 92, cy - 12, 0.16, 0.52, 'boss');
      this.addEnemyProjectile(cx - 42, cy - 2, -0.05, 0.58, 'heavy');
      this.addEnemyProjectile(cx + 42, cy - 2, 0.05, 0.58, 'heavy');
      if (phase >= 1) {
        this.addEnemyProjectile(cx - 134, cy - 18, -0.28, 0.45, 'boss');
        this.addEnemyProjectile(cx + 134, cy - 18, 0.28, 0.45, 'boss');
      }
      if (phase >= 2) {
        this.addEnemyProjectile(cx - 9, cy, this.clamp(aim, -0.28, 0.28), 0.62, 'boss');
      }
      return;
    }
    if (kind === 'dreadnought') {
      this.addEnemyProjectile(cx - 120, cy - 16, -0.08, 0.48, 'heavy');
      this.addEnemyProjectile(cx - 58, cy - 4, -0.03, 0.52, 'heavy');
      this.addEnemyProjectile(cx, cy + 8, this.clamp(aim, -0.18, 0.18), 0.68, 'boss');
      this.addEnemyProjectile(cx + 58, cy - 4, 0.03, 0.52, 'heavy');
      this.addEnemyProjectile(cx + 120, cy - 16, 0.08, 0.48, 'heavy');
      if (phase >= 1) {
        this.addEnemyProjectile(cx - 156, cy - 22, -0.22, 0.42, 'boss');
        this.addEnemyProjectile(cx + 156, cy - 22, 0.22, 0.42, 'boss');
      }
      if (phase >= 2) {
        this.addEnemyProjectile(cx - 24, cy + 4, this.clamp(aim - 0.06, -0.24, 0.24), 0.62, 'boss');
        this.addEnemyProjectile(cx + 24, cy + 4, this.clamp(aim + 0.06, -0.24, 0.24), 0.62, 'boss');
      }
      return;
    }
    if (kind === 'warstation') {
      const fan = [-0.34, -0.2, -0.07, 0.07, 0.2, 0.34];
      for (const vx of fan) {
        this.addEnemyProjectile(cx - 9, cy - 12, vx, 0.42, 'boss');
      }
      if (phase >= 1) {
        this.addEnemyProjectile(cx - 132, cy - 10, -0.12, 0.56, 'heavy');
        this.addEnemyProjectile(cx + 132, cy - 10, 0.12, 0.56, 'heavy');
      }
      if (phase >= 2) {
        this.addEnemyProjectile(cx - 42, cy, this.clamp(aim - 0.08, -0.34, 0.34), 0.6, 'boss');
        this.addEnemyProjectile(cx, cy + 4, this.clamp(aim, -0.34, 0.34), 0.64, 'boss');
        this.addEnemyProjectile(cx + 42, cy, this.clamp(aim + 0.08, -0.34, 0.34), 0.6, 'boss');
      }
      return;
    }

    const spin = Math.sin(enemy.phase) >= 0 ? 1 : -1;
    const ring = [-0.42, -0.28, -0.14, 0, 0.14, 0.28, 0.42];
    for (const vx of ring) {
      this.addEnemyProjectile(cx - 9, cy - 18, vx * spin, 0.46 + Math.abs(vx) * 0.18, 'boss');
    }
    if (phase >= 1) {
      this.addEnemyProjectile(cx - 92, cy - 2, this.clamp(aim - 0.1, -0.34, 0.34), 0.66, 'heavy');
      this.addEnemyProjectile(cx + 92, cy - 2, this.clamp(aim + 0.1, -0.34, 0.34), 0.66, 'heavy');
    }
    if (phase >= 2) {
      this.addEnemyProjectile(cx - 48, cy + 6, -0.08, 0.72, 'boss');
      this.addEnemyProjectile(cx, cy + 12, this.clamp(aim, -0.38, 0.38), 0.78, 'boss');
      this.addEnemyProjectile(cx + 48, cy + 6, 0.08, 0.72, 'boss');
    }
  }

  private addEnemyProjectile(x: number, y: number, vx: number, vy: number, style: HosanaptorShotStyle = 'normal'): void {
    if (this.enemyProjectiles.length >= this.maxEnemyProjectiles) {
      return;
    }
    const id = this.allocateId();
    const heavy = style !== 'normal';
    this.enemyProjectiles.push({
      id,
      kind: 'enemy',
      style,
      x,
      y,
      width: heavy ? 24 : 18,
      height: heavy ? 34 : 28,
      vx,
      vy,
      damage: 1,
      hitCooldownMs: 0,
    });
  }

  triggerNuke(): boolean {
    if (this.state !== 'playing' || this.player.nukes <= 0) {
      return false;
    }
    const targets = this.enemies.filter(enemy => enemy.hp > 0 && this.isInViewport(enemy));
    if (targets.length === 0) {
      return false;
    }
    this.player.nukes--;
    this.stats.nukesUsed += 1;
    for (const enemy of targets) {
      this.damageEnemyWithNuke(enemy);
    }
    this.enemyProjectiles = [];
    this.score += targets.length * 50;
    this.addShake(SHAKE_NUKE_MS);
    this.addHitStop(HITSTOP_NUKE_MS);
    this.setToast('NUCLEAR BLAST');
    return true;
  }

  private updateProjectiles(dt: number): void {
    // DEVICE: native BrightScript (the interpreted per-projectile loop was part of the
    // dense-scene update cost). Mirrors the TS below EXACTLY — keep them in sync. Module
    // consts are inlined as literals (TRAIL_INTERVAL_MS=70, TRAIL_LIFE_MS=150) because the
    // native block only sees `m` + method locals (`dt`), not module-scope names.
    hs_native_roku(`
      for each projectile in m.playerProjectiles
        if projectile.kind = "missile"
          if projectile.hitCooldownMs > 0
            hc = projectile.hitCooldownMs - dt
            if hc < 0 then hc = 0
            projectile.hitCooldownMs = hc
          end if
          tm = projectile.trailMs
          if tm = invalid then tm = 0
          tm = tm + dt
          if tm >= 70
            tm = tm - 70
            trailSize = projectile.width + 8
            m.spawnSpark("trail", projectile.x + projectile.width / 2 - trailSize / 2, projectile.y + projectile.height - trailSize / 2, trailSize, trailSize, 150)
          end if
          projectile.trailMs = tm
        end if
        projectile.x = projectile.x + projectile.vx * dt
        projectile.y = projectile.y + projectile.vy * dt
      end for
      for each projectile in m.enemyProjectiles
        projectile.x = projectile.x + projectile.vx * dt
        projectile.y = projectile.y + projectile.vy * dt
      end for
      return invalid
    `);
    for (const projectile of this.playerProjectiles) {
      // Rockets travel straight (no homing); they only carry a pierce cooldown.
      if (projectile.kind === 'missile') {
        if (projectile.hitCooldownMs > 0) {
          projectile.hitCooldownMs = Math.max(0, projectile.hitCooldownMs - dt);
        }
        // Drop a fading exhaust puff behind the rocket at a fixed cadence.
        projectile.trailMs = (projectile.trailMs ?? 0) + dt;
        if (projectile.trailMs >= TRAIL_INTERVAL_MS) {
          projectile.trailMs -= TRAIL_INTERVAL_MS;
          const trailSize = projectile.width + 8;
          this.spawnSpark(
            'trail',
            projectile.x + projectile.width / 2 - trailSize / 2,
            projectile.y + projectile.height - trailSize / 2,
            trailSize,
            trailSize,
            TRAIL_LIFE_MS
          );
        }
      }
      projectile.x += projectile.vx * dt;
      projectile.y += projectile.vy * dt;
    }
    for (const projectile of this.enemyProjectiles) {
      projectile.x += projectile.vx * dt;
      projectile.y += projectile.vy * dt;
    }
  }

  private updatePickups(dt: number): void {
    const pcx = this.player.x + this.player.width / 2;
    const pcy = this.player.y + this.player.height / 2;
    for (const pickup of this.pickups) {
      if (pickup.kind === 'coin') {
        // Coins fall slowly, but once the ship is within magnet range they are vacuumed
        // toward it so collecting credits feels snappy and forgiving.
        const cx = pickup.x + pickup.width / 2;
        const cy = pickup.y + pickup.height / 2;
        const dx = pcx - cx;
        const dy = pcy - cy;
        const dist = Math.sqrt(dx * dx + dy * dy) || 1;
        if (dist < this.getMagnetRadius()) {
          pickup.x += (dx / dist) * COIN_MAGNET_SPEED * dt;
          pickup.y += (dy / dist) * COIN_MAGNET_SPEED * dt;
        } else {
          pickup.x += (pickup.vx ?? 0) * dt;
          pickup.y += pickup.vy * dt;
        }
        continue;
      }
      pickup.y += pickup.vy * dt;
    }
  }

  private updateExplosions(dt: number): void {
    for (const explosion of this.explosions) {
      explosion.ageMs += dt;
      explosion.frame = Math.min(4, Math.floor(explosion.ageMs / 72));
    }
  }

  private spawnSpark(kind: HosanaptorSparkKind, x: number, y: number, width: number, height: number, lifeMs: number): void {
    if (this.shouldThrottleOptionalFx(kind)) {
      return;
    }
    // Keep the live-spark count bounded; drop the oldest so the renderer pool is safe.
    if (this.sparks.length >= SPARK_MAX_ACTIVE) {
      this.sparks.shift();
    }
    const id = this.allocateId();
    this.sparks.push({ id, kind, x, y, width, height, life: 1, ageMs: 0, lifeMs });
  }

  private shouldThrottleOptionalFx(kind: HosanaptorSparkKind): boolean {
    if (this.level < 5 || this.enemies.length < this.maxConcurrentEnemies) {
      return false;
    }
    return kind === 'muzzle' || kind === 'trail';
  }

  private updateSparks(dt: number): void {
    // DEVICE: native BrightScript — sparks are the highest-churn entity, so this age+compact
    // loop is hot on dense scenes. Mirrors the TS below EXACTLY (in-place compaction, then
    // truncate via pop()). Keep in sync.
    hs_native_roku(`
      sparks = m.sparks
      write = 0
      cnt = sparks.count()
      for i = 0 to cnt - 1
        spark = sparks[i]
        spark.ageMs = spark.ageMs + dt
        lifeVal = 1 - spark.ageMs / spark.lifeMs
        if lifeVal < 0 then lifeVal = 0
        spark.life = lifeVal
        if spark.ageMs < spark.lifeMs
          sparks[write] = spark
          write = write + 1
        end if
      end for
      n = sparks.count()
      while n > write
        sparks.pop()
        n = n - 1
      end while
      return invalid
    `);
    // Age + compact in a single pass, in place (no per-frame array allocation, no
    // closure per spark). Survival test (`ageMs < lifeMs`) is identical to the old
    // filter; sparks are the highest-churn entity on a dense scene, so the previous
    // age-loop-then-filter form allocated a fresh array every tick at peak count.
    const sparks = this.sparks;
    let write = 0;
    for (let i = 0; i < sparks.length; i++) {
      const spark = sparks[i];
      spark.ageMs += dt;
      spark.life = Math.max(0, 1 - spark.ageMs / spark.lifeMs);
      if (spark.ageMs < spark.lifeMs) {
        sparks[write] = spark;
        write++;
      }
    }
    sparks.length = write;
  }

  // Raise the screen-shake timer (taking the stronger of any overlapping shakes),
  // clamped so a kill flurry can't pile into an endless quake.
  private addShake(ms: number): void {
    // Reduced-motion players opt out of all screen-shake.
    if (this.reduceMotion) {
      return;
    }
    this.shakeMs = Math.min(SHAKE_MAX_MS, Math.max(this.shakeMs, ms));
  }

  // Freeze the simulation for a few frames on a big impact (longest wins).
  private addHitStop(ms: number): void {
    this.hitStopMs = Math.max(this.hitStopMs, ms);
  }

  private resolveCollisions(): void {
    this.resolveCombatCollisions();
    this.resolvePickupCollisions();
  }

  // Combat pair scans (player shots x enemies, enemy shots x player/wingman, rams).
  // The PAIR CHECKS run in a native block on device — ~150 inlined AABB tests per
  // frame at level-5 density cost ~2.5ms interpreted, ~0.5ms native. Hit RESOLUTION
  // still calls the transpiled methods (damageEnemy/destroyEnemy/...), so gameplay
  // logic lives in exactly one place; the TypeScript below the block is the web/test
  // path and must stay semantically identical.
  private resolveCombatCollisions(): void {
    hs_native_roku(`
      for each projectile in m.playerProjectiles
        if projectile.y >= -projectile.height
          if projectile.kind = "missile"
            m.resolveMissileCollision(projectile)
          else
            pierceLeft = projectile.pierceLeft
            if pierceLeft = invalid then pierceLeft = 0
            pInsetX = projectile.width * 0.18
            pInsetY = projectile.height * 0.18
            px = projectile.x + pInsetX
            py = projectile.y + pInsetY
            pw = projectile.width - pInsetX * 2
            ph = projectile.height - pInsetY * 2
            for each enemy in m.enemies
              warpMs = enemy.spawnWarpMs
              if warpMs = invalid then warpMs = 0
              if enemy.hp > 0 and warpMs <= 0 and enemy.kind <> "meteor" and enemy.kind <> "hulk"
                eInsetX = enemy.width * 0.18
                eInsetY = enemy.height * 0.18
                ex = enemy.x + eInsetX
                ey = enemy.y + eInsetY
                if px < ex + enemy.width - eInsetX * 2 and px + pw > ex and py < ey + enemy.height - eInsetY * 2 and py + ph > ey
                  m.stats.shotsHit = m.stats.shotsHit + 1
                  m.damageEnemy(enemy, projectile.damage)
                  if pierceLeft > 0
                    pierceLeft = pierceLeft - 1
                    projectile.pierceLeft = pierceLeft
                  else
                    projectile.y = -9999
                    exit for
                  end if
                end if
              end if
            end for
          end if
        end if
      end for
      if m.player.invulnerableMs <= 0
        wingmanRect = m.getWingmanRect()
        wingmanActive = m.isWingmanActive()
        plInsetX = m.player.width * 0.18
        plInsetY = m.player.height * 0.18
        plx = m.player.x + plInsetX
        ply = m.player.y + plInsetY
        plw = m.player.width - plInsetX * 2
        plh = m.player.height - plInsetY * 2
        wrx = 0 : wry = 0 : wrw = 0 : wrh = 0
        if wingmanRect <> invalid
          wInsetX = wingmanRect.width * 0.18
          wInsetY = wingmanRect.height * 0.18
          wrx = wingmanRect.x + wInsetX
          wry = wingmanRect.y + wInsetY
          wrw = wingmanRect.width - wInsetX * 2
          wrh = wingmanRect.height - wInsetY * 2
        end if
        ' Ship-vs-ship RAM rects use the tighter 0.12 inset (intersectsRam parity) so
        ' visible hull overlap registers; shot rects above keep the forgiving 0.18.
        plRamInsetX = m.player.width * 0.12
        plRamInsetY = m.player.height * 0.12
        plrx = m.player.x + plRamInsetX
        plry = m.player.y + plRamInsetY
        plrw = m.player.width - plRamInsetX * 2
        plrh = m.player.height - plRamInsetY * 2
        wrrx = 0 : wrry = 0 : wrrw = 0 : wrrh = 0
        if wingmanRect <> invalid
          wRamInsetX = wingmanRect.width * 0.12
          wRamInsetY = wingmanRect.height * 0.12
          wrrx = wingmanRect.x + wRamInsetX
          wrry = wingmanRect.y + wRamInsetY
          wrrw = wingmanRect.width - wRamInsetX * 2
          wrrh = wingmanRect.height - wRamInsetY * 2
        end if
        for each projectile in m.enemyProjectiles
          qInsetX = projectile.width * 0.18
          qInsetY = projectile.height * 0.18
          qx = projectile.x + qInsetX
          qy = projectile.y + qInsetY
          qw = projectile.width - qInsetX * 2
          qh = projectile.height - qInsetY * 2
          handled = false
          if wingmanRect <> invalid and wingmanActive
            if qx < wrx + wrw and qx + qw > wrx and qy < wry + wrh and qy + qh > wry
              projectile.y = m.height + 9999
              m.damageWingman(1)
              handled = true
            end if
          end if
          if not handled
            if qx < plx + plw and qx + qw > plx and qy < ply + plh and qy + qh > ply
              projectile.y = m.height + 9999
              m.damagePlayer(1)
            end if
          end if
        end for
        for each enemy in m.enemies
          warpMs = enemy.spawnWarpMs
          if warpMs = invalid then warpMs = 0
          if warpMs <= 0
            eInsetX = enemy.width * 0.12
            eInsetY = enemy.height * 0.12
            ex = enemy.x + eInsetX
            ey = enemy.y + eInsetY
            ew = enemy.width - eInsetX * 2
            eh = enemy.height - eInsetY * 2
            handled = false
            if enemy.kind <> "boss" and wingmanRect <> invalid and wingmanActive and enemy.hp > 0
              if ex < wrrx + wrrw and ex + ew > wrrx and ey < wrry + wrrh and ey + eh > wrry
                if enemy.kind <> "hulk" and enemy.kind <> "meteor"
                  enemy.hp = 0
                  m.destroyEnemy(enemy)
                end if
                m.damageWingman(1)
                handled = true
              end if
            end if
            if not handled and enemy.kind <> "boss" and enemy.hp > 0
              playerHit = false
              if enemy.kind = "asteroid" or enemy.kind = "meteor" or enemy.kind = "hulk"
                obstacleRx = enemy.width * 0.4
                obstacleRy = enemy.height * 0.38
                playerRx = m.player.width * 0.22
                playerRy = m.player.height * 0.28
                combinedRx = obstacleRx + playerRx
                combinedRy = obstacleRy + playerRy
                centerDx = enemy.x + enemy.width * 0.5 - (m.player.x + m.player.width * 0.5)
                centerDy = enemy.y + enemy.height * 0.5 - (m.player.y + m.player.height * 0.5)
                playerHit = (centerDx * centerDx) / (combinedRx * combinedRx) + (centerDy * centerDy) / (combinedRy * combinedRy) <= 1
              else
                playerHit = ex < plrx + plrw and ex + ew > plrx and ey < plry + plrh and ey + eh > plry
              end if
              if playerHit
                if enemy.kind <> "hulk" and enemy.kind <> "meteor"
                  enemy.hp = 0
                  m.destroyEnemy(enemy)
                end if
                m.damagePlayer(1)
              end if
            end if
          end if
        end for
      end if
      return invalid
    `);
    for (const projectile of this.playerProjectiles) {
      if (projectile.y < -projectile.height) {
        continue;
      }
      if (projectile.kind === 'missile') {
        this.resolveMissileCollision(projectile);
        continue;
      }
      // Piercing rounds punch through several enemies in one pass; plain shots stop at
      // the first hit. pierceLeft counts the extra enemies still passable this shot.
      let pierceLeft = projectile.pierceLeft ?? 0;
      for (const enemy of this.enemies) {
        // Shots pass straight through avoid-only hazards (meteors/hulks): no hit, no
        // consume — they are terrain, not targets.
        if (this.isIndestructible(enemy.kind)) {
          continue;
        }
        if (enemy.hp > 0 && (enemy.spawnWarpMs ?? 0) <= 0 && this.intersects(projectile, enemy)) {
          this.stats.shotsHit += 1;
          this.damageEnemy(enemy, projectile.damage);
          if (pierceLeft > 0) {
            pierceLeft -= 1;
            projectile.pierceLeft = pierceLeft;
            continue;
          }
          projectile.y = -9999;
          break;
        }
      }
    }

    if (this.player.invulnerableMs <= 0) {
      const wingmanRect = this.getWingmanRect();
      for (const projectile of this.enemyProjectiles) {
        if (wingmanRect && this.isWingmanActive() && this.intersects(projectile, wingmanRect)) {
          projectile.y = this.height + 9999;
          this.damageWingman(1);
          continue;
        }
        if (this.intersects(projectile, this.player)) {
          projectile.y = this.height + 9999;
          this.damagePlayer(1);
        }
      }
      for (const enemy of this.enemies) {
        // Warping-in enemies are not collidable yet (matching their held fire).
        if ((enemy.spawnWarpMs ?? 0) > 0) {
          continue;
        }
        if (enemy.kind !== 'boss' && wingmanRect && this.isWingmanActive() && enemy.hp > 0 && this.intersectsRam(enemy, wingmanRect)) {
          // Avoid-only hazards (meteors/hulks) are terrain: they hurt what hits them but
          // survive the ram. Everything else dies on contact.
          if (!this.isIndestructible(enemy.kind)) {
            enemy.hp = 0;
            this.destroyEnemy(enemy);
          }
          this.damageWingman(1);
          continue;
        }
        if (enemy.kind !== 'boss' && enemy.hp > 0 && this.intersectsEnemyPlayer(enemy)) {
          if (!this.isIndestructible(enemy.kind)) {
            enemy.hp = 0;
            this.destroyEnemy(enemy);
          }
          this.damagePlayer(1);
        }
      }
    }

  }

  private resolvePickupCollisions(): void {
    for (const pickup of this.pickups) {
      if (this.intersects(pickup, this.player)) {
        pickup.y = this.height + 9999;
        if (pickup.kind === 'coin') {
          // Banked credits — the visible coin collection the shop spends.
          this.credits += pickup.value ?? 0;
          this.levelCreditsEarned += pickup.value ?? 0;
          this.score += 10;
          this.stats.coinsCollected += 1;
          this.sfxEvents.push('coinPickup');
          continue;
        }
        if (pickup.kind === 'repair') {
          this.player.hp = Math.min(this.player.maxHp, this.player.hp + 2);
          this.sfxEvents.push('repairPickup');
        } else if (pickup.kind === 'nuke') {
          this.player.nukes = Math.min(PLAYER_MAX_NUKES, this.player.nukes + 1);
          this.setToast('DOUBLE OK TO DROP NUKE');
          this.sfxEvents.push('nukePickup');
        } else if (pickup.kind === 'laser') {
          // Temporary laser: lasts 5s unless the player owns the permanent upgrade.
          this.laserMs = TEMP_LASER_MS;
          this.setToast('LASER ONLINE - 5s');
          this.sfxEvents.push('laserPickup');
        } else if (pickup.kind === 'rocket') {
          // Temporary rocket pods: salvos fire automatically for 12s, then revert to the
          // permanent (shop) Rocket Pods tier.
          this.tempRocketMs = TEMP_ROCKET_MS;
          // Let the first salvo fire immediately so the pickup feels responsive.
          this.rocketCooldownMs = 0;
          this.setToast('ROCKET PODS ONLINE - 12s');
          this.sfxEvents.push('powerPickup');
        } else {
          // Temporary weapon boost: bumps the effective tier for 10s, then reverts to the
          // permanent (shop) level. Buy the Weapon Array upgrade to keep it for good.
          const effective = Math.max(this.baseWeaponLevel, this.tempWeaponLevel);
          this.tempWeaponLevel = Math.min(3, effective + 1);
          this.tempWeaponMs = TEMP_WEAPON_MS;
          this.setToast('WEAPON BOOST - 10s');
          this.sfxEvents.push('powerPickup');
        }
        this.score += 250;
        this.credits += Math.max(1, Math.round(CREDIT_FOR_PICKUP * this.creditIncomeMultiplier()));
      }
    }
  }

  // Single entry point for dealing damage to an enemy: applies the hit, triggers the
  // white hit-flash, and destroys the enemy when its HP runs out.
  private damageEnemy(enemy: Enemy, amount: number): void {
    if (enemy.hp <= 0) {
      return;
    }
    // Avoid-only hazards (meteors, hulk "planets") take no damage from anything — they
    // are terrain. Belt-and-braces: the shot/missile scans also skip them so fire passes
    // through, but the beam path funnels here, so this is the single hard stop on HP loss.
    if (this.isIndestructible(enemy.kind)) {
      return;
    }
    // With both weapon pods destroyed the boss hull is exposed and takes bonus damage.
    if (enemy.kind === 'boss' && this.bossPodsSpawned && !this.hasLiveBossPods()) {
      amount = Math.ceil(amount * BOSS_POD_DAMAGE_BONUS);
    }
    enemy.hp -= amount;
    enemy.hitFlashMs = HOSANAPTOR_HIT_FLASH_MS;
    this.spawnImpactSpark(enemy, amount);
    if (enemy.hp <= 0) {
      this.destroyEnemy(enemy);
    } else {
      this.sfxEvents.push(enemy.kind === 'boss' ? 'bossHit' : 'enemyHit');
    }
  }

  private spawnImpactSpark(enemy: Enemy, amount: number): void {
    const size = enemy.kind === 'boss'
      ? 56
      : enemy.kind === 'miniboss'
        ? 46
        : Math.max(26, Math.min(40, 24 + amount * 4));
    const x = enemy.x + enemy.width * 0.5 - size / 2;
    const y = enemy.y + enemy.height * 0.5 - size / 2;
    this.spawnSpark('impact', x, y, size, size, IMPACT_LIFE_MS);
  }

  // Missiles pierce: on contact they detonate (direct + splash damage and an
  // explosion) but keep flying, gated by a per-missile cooldown so a single missile
  // carves through a column instead of dumping all DPS into one target.
  private resolveMissileCollision(missile: Projectile): void {
    if (missile.hitCooldownMs > 0) {
      return;
    }
    for (const enemy of this.enemies) {
      // Missiles pass through avoid-only hazards (meteors/hulks) without detonating.
      if (this.isIndestructible(enemy.kind)) {
        continue;
      }
      if (enemy.hp > 0 && (enemy.spawnWarpMs ?? 0) <= 0 && this.intersects(missile, enemy)) {
        const impactX = enemy.x + enemy.width / 2;
        const impactY = enemy.y + enemy.height / 2;
        this.stats.shotsHit += 1;
        this.damageEnemy(enemy, missile.damage);
        this.applyMissileSplash(enemy.id, impactX, impactY, missile.damage);
        this.addExplosion(impactX - 40, impactY - 40, 80, 80);
        this.sfxEvents.push('missileImpact');
        missile.hitCooldownMs = MISSILE_PIERCE_COOLDOWN_MS;
        break;
      }
    }
  }

  private applyMissileSplash(directHitId: number, impactX: number, impactY: number, baseDamage: number): void {
    const splash = Math.max(1, Math.floor(baseDamage / 2));
    const radiusSq = MISSILE_SPLASH_RADIUS * MISSILE_SPLASH_RADIUS;
    // No screen-shake here: splash fires constantly during a piercing-rocket barrage,
    // and shaking the worldGroup every splash kept the whole gameplay layer in a
    // continuous reflow. Kills/big impacts still kick the screen (see destroyEnemy).
    for (const enemy of this.enemies) {
      if (enemy.hp <= 0 || enemy.id === directHitId) {
        continue;
      }
      const ex = enemy.x + enemy.width / 2 - impactX;
      const ey = enemy.y + enemy.height / 2 - impactY;
      if (ex * ex + ey * ey <= radiusSq) {
        this.damageEnemy(enemy, splash);
      }
    }
  }

  private destroyEnemy(enemy: Enemy): void {
    // Bump the combo first, then award the kill score multiplied by the new streak.
    this.stats.kills += 1;
    this.levelKills += 1;
    this.registerKill();
    this.levelBestCombo = Math.max(this.levelBestCombo, this.combo);
    // The boss takes its pods down with it.
    if (enemy.kind === 'boss') {
      for (const pod of this.enemies) {
        if (pod.kind === 'bossTurret' && pod.hp > 0) {
          pod.hp = 0;
          this.addExplosion(pod.x - 10, pod.y - 10, 90, 90);
        }
      }
    }
    this.sfxEvents.push(enemy.kind === 'boss' ? 'bossExplode' : 'enemyExplode');
    const baseScore = enemy.kind === 'boss'
      ? 5000
      : enemy.kind === 'miniboss'
        ? 1500
        : enemy.kind === 'gunship'
          ? 380
          : enemy.kind === 'fighter'
            ? 210
            : 120;
    this.score += baseScore * this.getMultiplier();
    // Every kill kicks the screen; a boss death is a big, hit-stopped slam.
    if (enemy.kind === 'boss') {
      this.addShake(SHAKE_BOSS_DEATH_MS);
      this.addHitStop(HITSTOP_BOSS_DEATH_MS);
    } else if (enemy.kind === 'miniboss') {
      this.addShake(SHAKE_MEDIUM_MS);
      this.addHitStop(HITSTOP_NUKE_MS);
      this.setToast('MINI-BOSS DOWN');
    } else {
      // Normal kills use only the smallest kick: with piercing rockets these land in
      // rapid bursts, so keeping each one minimal avoids a constant heavy quake.
      this.addShake(SHAKE_SMALL_MS);
    }
    // Credits are no longer auto-banked; the kill spills coins the player flies over to collect.
    this.dropCoins(enemy);
    const explosionId = this.allocateId();
    this.explosions.push({
      id: explosionId,
      x: enemy.x + enemy.width / 2 - 60,
      y: enemy.y + enemy.height / 2 - 60,
      width: 120,
      height: 120,
      frame: 0,
      ageMs: 0,
    });
    if (enemy.kind === 'splitter') {
      // Breaks apart into two scouts that peel off to the sides.
      const splitCx = enemy.x + enemy.width / 2;
      this.spawnEnemy('scout', splitCx - 80, enemy.y + 8, -0.24, 0.3);
      this.spawnEnemy('scout', splitCx + 12, enemy.y + 8, 0.24, 0.3);
    }
    if (enemy.kind !== 'boss') {
      const cx = enemy.x + enemy.width / 2;
      const cy = enemy.y + enemy.height / 2;
      if ((enemy.id + this.level) % 29 === 0) {
        // Rare laser gun-package drop (temporary beam) — kept scarce so the beam stays a treat.
        this.spawnPickup('laser', cx - 26, cy - 26, 52, 52, 0.2);
      } else if ((enemy.id + this.level) % 19 === 0) {
        // Rocket gun-package drop (temporary rocket pods) — rarer than the power/repair
        // lane, more common than the laser so all three gun drops appear in a run.
        // Rect matches the renderer's missile-art pickup size (PICKUP_SIZES.rocket).
        this.spawnPickup('rocket', cx - 17, cy - 31, 34, 62, 0.21);
      } else if ((enemy.id + this.level) % 13 === 0) {
        this.spawnPickup(enemy.id % 2 === 0 ? 'power' : 'repair', cx - 22, cy - 22, 44, 44, 0.22);
      }
    }
    if (enemy.kind === 'boss') {
      if (this.isFinalBoss()) {
        this.sfxEvents.push('gameWin');
        this.beginEndSequence('won');
      } else {
        // A guardian boss falls — clear the field and advance after a short beat.
        this.beginLevelClear();
      }
    }
  }

  private creditValueFor(enemy: Enemy): number {
    const base = enemy.kind === 'boss'
      ? CREDIT_FOR_BOSS
      : enemy.kind === 'miniboss'
        ? CREDIT_FOR_MINIBOSS
        : enemy.kind === 'gunship'
          ? CREDIT_FOR_GUNSHIP
          : enemy.kind === 'fighter'
            ? CREDIT_FOR_FIGHTER
            : CREDIT_FOR_GRUNT;
    return Math.max(1, Math.round(base * this.creditIncomeMultiplier()));
  }

  private creditIncomeMultiplier(): number {
    let earlyLevelMul = 1;
    if (this.level <= 1) {
      earlyLevelMul = CREDIT_LEVEL_1_MUL;
    } else if (this.level === 2) {
      earlyLevelMul = CREDIT_LEVEL_2_MUL;
    }
    return this.difficultyConfig().creditMul * earlyLevelMul;
  }

  private dropCoins(enemy: Enemy): void {
    const total = this.creditValueFor(enemy);
    const cx = enemy.x + enemy.width / 2;
    const cy = enemy.y + enemy.height / 2;
    if (enemy.kind === 'boss' || enemy.kind === 'miniboss') {
      // A (mini-)boss bursts into a spray of coins so the kill feels like a jackpot.
      const burst = enemy.kind === 'boss' ? COIN_BOSS_COUNT : COIN_MINIBOSS_COUNT;
      const perCoin = Math.max(1, Math.ceil(total / burst));
      for (let i = 0; i < burst; i++) {
        const col = (i % 4) - 1.5;
        const row = Math.floor(i / 4);
        this.spawnCoin(cx + col * 56 - COIN_SIZE / 2, cy + row * 34 - COIN_SIZE / 2, perCoin, col * 0.12);
      }
      return;
    }
    this.spawnCoin(cx - COIN_SIZE / 2, cy - COIN_SIZE / 2, total, ((enemy.id % 3) - 1) * 0.1);
  }

  private spawnCoin(x: number, y: number, value: number, vx: number): void {
    if (this.pickups.length >= this.maxPickups) {
      return;
    }
    this.stats.coinsSpawned += 1;
    const id = this.allocateId();
    this.pickups.push({
      id,
      kind: 'coin',
      x,
      y,
      width: COIN_SIZE,
      height: COIN_SIZE,
      vx,
      vy: COIN_FALL_SPEED,
      value,
    });
  }

  private beginLevelClear(): void {
    this.sfxEvents.push('levelClear');
    this.state = 'levelClear';
    this.clearPauseMs = LEVEL_CLEAR_PAUSE_MS;
    // Freeze this level's performance for the tally beat (shown through the shop too).
    this.levelClearTally = {
      level: this.level,
      kills: this.levelKills,
      creditsEarned: this.levelCreditsEarned,
      bestCombo: this.levelBestCombo,
      durationMs: this.levelElapsedMs,
    };
    this.enemies = [];
    this.enemyProjectiles = [];
  }

  private damagePlayer(amount: number): void {
    // Any incoming hit (even one the shield soaks) snaps the kill streak.
    this.breakCombo();
    // The energy shield soaks a full hit before the hull takes any damage.
    if (this.player.shield > 0) {
      this.player.shield -= 1;
      this.sfxEvents.push('shieldAbsorb');
      this.player.invulnerableMs = 1850;
      this.addShake(SHAKE_PLAYER_HIT_MS);
      this.addExplosion(this.player.x - 10, this.player.y - 8, 120, 120);
      return;
    }
    this.player.hp -= amount;
    this.stats.damageTaken += amount;
    this.player.invulnerableMs = 1850;
    this.addShake(SHAKE_PLAYER_HIT_MS);
    const explosionId = this.allocateId();
    this.explosions.push({
      id: explosionId,
      x: this.player.x - 10,
      y: this.player.y - 8,
      width: 120,
      height: 120,
      frame: 0,
      ageMs: 0,
    });
    if (this.player.hp <= 0) {
      this.player.hp = 0;
      // Phoenix Core: once per run, a lethal hit instead revives the ship at half hull
      // with a long invulnerability window rather than ending the game.
      if (this.hasReviveUpgrade && !this.reviveUsed) {
        this.reviveUsed = true;
        this.player.hp = Math.max(1, Math.round(this.player.maxHp * REVIVE_HP_RATIO));
        this.player.invulnerableMs = 2600;
        this.player.shield = this.player.maxShield;
        this.enemyProjectiles = [];
        this.addShake(SHAKE_MEDIUM_MS);
        this.setToast('PHOENIX CORE - REVIVED');
        return;
      }
      // A death slam: hard shake plus a hit-stop punch the moment the hull fails.
      this.sfxEvents.push('playerDeath');
      this.addShake(SHAKE_BOSS_DEATH_MS);
      this.addHitStop(HITSTOP_PLAYER_DEATH_MS);
      this.beginEndSequence('dead');
    } else {
      // Survived the hit: a hull-hit thud, plus a low-health warning near the danger line.
      this.sfxEvents.push('playerHit');
      if (this.player.hp <= this.player.maxHp * 0.25) {
        this.sfxEvents.push('lowHealth');
      }
    }
  }

  private getMagnetRadius(): number {
    return COIN_MAGNET_RADIUS + this.upgrades.magnet * COIN_MAGNET_PER_TIER;
  }

  private damageEnemyWithNuke(enemy: Enemy): void {
    if (enemy.kind === 'boss') {
      this.addExplosion(enemy.x + enemy.width / 2 - 60, enemy.y + enemy.height / 2 - 60, 120, 120);
      this.damageEnemy(enemy, Math.ceil(enemy.maxHp * NUKE_BOSS_DAMAGE_RATIO));
      return;
    }
    this.damageEnemy(enemy, enemy.hp);
  }

  private addExplosion(x: number, y: number, width: number, height: number): void {
    const explosionId = this.allocateId();
    this.explosions.push({
      id: explosionId,
      x,
      y,
      width,
      height,
      frame: 0,
      ageMs: 0,
    });
  }

  private cleanup(): void {
    // In-place compaction (no per-frame array allocation, no per-element closure). The
    // old `.filter()` form minted five fresh arrays and invoked a closure per entity
    // every tick — on dense scenes that allocation + closure churn was a top sim cost in
    // interpreted BrightScript. Each loop keeps a write cursor and copies survivors down,
    // then truncates with `.length =`. Survival predicates are byte-identical to the
    // previous filters. Field-cached bounds hoist the repeated `this.width/height` reads.
    const w = this.width;
    const h = this.height;

    const enemies = this.enemies;
    const enemyMaxY = h + 180;
    const enemyMaxX = w + 240;
    let write = 0;
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      if (e.hp > 0 && e.y < enemyMaxY && e.x > -240 && e.x < enemyMaxX) {
        enemies[write] = e;
        write++;
      }
    }
    enemies.length = write;

    const playerProjectiles = this.playerProjectiles;
    const projMaxY = h + 120;
    write = 0;
    for (let i = 0; i < playerProjectiles.length; i++) {
      const p = playerProjectiles[i];
      if (p.y > -120 && p.y < projMaxY) {
        playerProjectiles[write] = p;
        write++;
      }
    }
    playerProjectiles.length = write;

    const enemyProjectiles = this.enemyProjectiles;
    write = 0;
    for (let i = 0; i < enemyProjectiles.length; i++) {
      const p = enemyProjectiles[i];
      if (p.y > -120 && p.y < projMaxY) {
        enemyProjectiles[write] = p;
        write++;
      }
    }
    enemyProjectiles.length = write;

    const pickups = this.pickups;
    const pickupMaxY = h + 80;
    write = 0;
    for (let i = 0; i < pickups.length; i++) {
      const p = pickups[i];
      if (p.y < pickupMaxY) {
        pickups[write] = p;
        write++;
      }
    }
    pickups.length = write;

    const explosions = this.explosions;
    write = 0;
    for (let i = 0; i < explosions.length; i++) {
      const ex = explosions[i];
      if (ex.ageMs < 390) {
        explosions[write] = ex;
        write++;
      }
    }
    explosions.length = write;
  }

  private checkLevelProgress(): void {
    if (this.state !== 'playing') {
      return;
    }
    if (!this.isBossLevel() && this.levelElapsedMs > this.getLevelActiveDurationMs()) {
      this.beginLevelClear();
    }
  }

  private advanceLevel(): void {
    // The just-cleared level decides whether HARD writes a checkpoint (3/6/9 only).
    const clearedLevel = this.level;
    this.level++;
    this.levelElapsedMs = 0;
    this.spawnCursor = 0;
    this.nukeDropCursor = 0;
    this.bossSpawned = false;
    this.bossPodsSpawned = false;
    this.miniBossSpawned = false;
    this.clearPauseMs = 0;
    this.state = 'playing';
    this.beginLevelRuntime(true);
    this.player.hp = this.player.maxHp;
    this.player.invulnerableMs = 1400;
    // Refill the shield and top up to the purchased starting-nuke count each level.
    this.player.shield = this.player.maxShield;
    this.refillWingman();
    this.player.nukes = Math.max(this.player.nukes, this.upgrades.nuke);
    // Temporary pickups do not carry across levels — only the permanent shop upgrades do.
    this.tempWeaponLevel = 0;
    this.tempWeaponMs = 0;
    this.laserMs = 0;
    this.tempRocketMs = 0;
    this.rocketCooldownMs = 0;
    this.wingmanFireCooldownMs = 0;
    this.wingmanHitCooldownMs = 0;
    // Restart the shop laser's duty cycle so it fires immediately at the level start.
    this.laserCycleMs = 0;
    this.beamTickMs = 0;
    this.enemies = [];
    this.playerProjectiles = [];
    this.enemyProjectiles = [];
    this.pickups = [];
    this.sparks = [];
    this.shakeMs = 0;
    this.hitStopMs = 0;
    this.combo = 0;
    this.comboTimerMs = 0;
    // Checkpoint the resume-at-start-of-this-level state now that the next level is set
    // up. The final boss never routes through advanceLevel, so this never fires on win.
    this.maybeWriteCheckpoint(clearedLevel);
  }

  private getMaxSpeedX(): number {
    // Bigger per-tier bonus than Y: sideways flying happens in short bursts that are
    // dominated by the input ramp, so top speed alone was imperceptible laterally.
    return PLAYER_MAX_SPEED_X + this.upgrades.engine * 0.12;
  }

  private getMaxSpeedY(): number {
    return PLAYER_MAX_SPEED_Y + this.upgrades.engine * 0.095;
  }

  private enterShop(): void {
    if (this.devRunActive) {
      this.completeDevRunToMenu();
      return;
    }
    this.state = 'shop';
    this.shopSelection = 0;
  }

  private completeDevRunToMenu(): void {
    this.devRunActive = false;
    this.devRunCompleted = true;
    this.state = 'menu';
    this.menuPage = 'main';
    this.menuSelection = 0;
    this.clearPauseMs = 0;
    this.endPauseMs = 0;
    this.continueOfferMs = 0;
    this.enemies = [];
    this.playerProjectiles = [];
    this.enemyProjectiles = [];
    this.pickups = [];
    this.setToast('DEV RUN COMPLETE');
  }

  // Move the shop cursor across the upgrade rows plus the trailing LAUNCH row, wrapping.
  moveShopCursor(delta: number): void {
    if (this.state !== 'shop') {
      return;
    }
    const count = HOSANAPTOR_SHOP_ITEMS.length + 1;
    this.shopSelection = (this.shopSelection + delta + count) % count;
  }

  // OK in the shop: buy the highlighted upgrade, or launch the next level when the
  // LAUNCH row is selected. Returns true when an action was taken.
  confirmShopSelection(): boolean {
    if (this.state !== 'shop') {
      return false;
    }
    if (this.shopSelection >= HOSANAPTOR_SHOP_ITEMS.length) {
      this.advanceLevel();
      return true;
    }
    const def = HOSANAPTOR_SHOP_ITEMS[this.shopSelection];
    const tier = this.getUpgradeTier(def.id);
    if (tier >= def.maxTier) {
      return false;
    }
    const cost = def.costs[tier];
    if (this.credits < cost) {
      return false;
    }
    this.credits -= cost;
    this.applyUpgrade(def.id);
    return true;
  }

  private getUpgradeTier(id: HosanaptorUpgradeId): number {
    if (id === 'weapon') {
      return this.baseWeaponLevel - 1;
    }
    if (id === 'laser') {
      return this.hasLaserUpgrade ? 1 : 0;
    }
    if (id === 'pierce') {
      return this.hasPierceUpgrade ? 1 : 0;
    }
    if (id === 'revive') {
      return this.hasReviveUpgrade ? 1 : 0;
    }
    return this.upgrades[id as HosanaptorStatUpgradeId];
  }

  private getPlayerLoadoutSnapshot(): HosanaptorPlayerLoadoutSnapshot {
    return {
      fireRate: this.upgrades.fireRate,
      weapon: this.baseWeaponLevel - 1,
      rocketPods: this.upgrades.rocketPods,
      wingman: this.upgrades.wingman,
      laser: this.hasLaserUpgrade ? 1 : 0,
      hull: this.upgrades.hull,
      shield: this.upgrades.shield,
      engine: this.upgrades.engine,
      nuke: this.upgrades.nuke,
      pierce: this.hasPierceUpgrade ? 1 : 0,
      magnet: this.upgrades.magnet,
      revive: this.hasReviveUpgrade ? 1 : 0,
    };
  }

  private applyUpgrade(id: HosanaptorUpgradeId): void {
    if (id === 'weapon') {
      this.baseWeaponLevel = Math.min(3, this.baseWeaponLevel + 1);
      return;
    }
    if (id === 'laser') {
      this.hasLaserUpgrade = true;
      // Start the duty cycle from zero so the beam fires the instant it is bought.
      this.laserCycleMs = 0;
      this.setToast('LASER ARMED - 5s ON / 20s CD');
      return;
    }
    if (id === 'pierce') {
      this.hasPierceUpgrade = true;
      return;
    }
    if (id === 'revive') {
      this.hasReviveUpgrade = true;
      return;
    }
    this.upgrades[id as HosanaptorStatUpgradeId]++;
    if (id === 'hull') {
      this.player.maxHp = BASE_MAX_HP + this.upgrades.hull * 4;
      this.player.hp = this.player.maxHp;
    } else if (id === 'shield') {
      this.player.maxShield = this.getMaxShield();
      this.player.shield = this.player.maxShield;
    } else if (id === 'nuke') {
      this.player.nukes = Math.max(this.player.nukes, this.upgrades.nuke);
    } else if (id === 'wingman') {
      this.refillWingman();
    }
    // fireRate and engine are read from their tier at use time (firePlayerWeapon /
    // getMaxSpeed), so incrementing the tier is all that is needed here.
  }

  private applyDurableUpgradeStats(refill = false): void {
    this.player.maxHp = BASE_MAX_HP + this.upgrades.hull * 4;
    this.player.hp = refill ? this.player.maxHp : Math.min(this.player.maxHp, Math.max(1, this.player.hp));
    this.player.maxShield = this.getMaxShield();
    this.player.shield = refill ? this.player.maxShield : Math.min(this.player.maxShield, this.player.shield);
    this.player.nukes = Math.min(3, refill ? this.upgrades.nuke : Math.max(this.player.nukes, this.upgrades.nuke));
    const hadWingman = this.player.wingmanHp > 0;
    this.player.wingmanMaxHp = this.getMaxWingmanHp();
    this.player.wingmanHp = refill ? this.player.wingmanMaxHp : Math.min(this.player.wingmanMaxHp, this.player.wingmanHp);
    // A drone coming online (fresh purchase / refill) launches from the player's wing.
    if (!hadWingman && this.player.wingmanHp > 0) {
      this.resetWingmanPosition();
    }
  }

  private getShopSnapshot(): HosanaptorShopSnapshot | undefined {
    if (this.state !== 'shop') {
      return undefined;
    }
    const items: HosanaptorShopItemSnapshot[] = HOSANAPTOR_SHOP_ITEMS.map(def => {
      const tier = this.getUpgradeTier(def.id);
      const maxed = tier >= def.maxTier;
      const cost = maxed ? 0 : def.costs[tier];
      return {
        id: def.id,
        label: def.label,
        description: def.description,
        tier,
        maxTier: def.maxTier,
        cost,
        maxed,
        affordable: !maxed && this.credits >= cost,
      };
    });
    return {
      credits: this.credits,
      selection: this.shopSelection,
      launchIndex: items.length,
      nextLevel: this.level + 1,
      items,
    };
  }

  private getMessage(): string {
    if (this.state === 'paused') return 'PAUSED - PLAY OR OK TO RESUME';
    if (this.state === 'menu' || this.state === 'shop') return '';
    if (this.state === 'dead') {
      return this.canContinue() ? `DESTROYED - OK TO CONTINUE (${CONTINUE_COST})` : 'DESTROYED';
    }
    if (this.state === 'won') return 'GALAXY SAVED';
    // The results screen has its own overlay, so no center message.
    if (this.state === 'results') return '';
    if (this.state === 'levelClear') return `LEVEL ${this.level} CLEAR`;
    if (this.isBossLevel() && this.bossSpawned) return this.isFinalBoss() ? 'FINAL BOSS' : 'BOSS';
    if (this.isBossLevel() && this.getLevelActiveDurationMs() - this.levelElapsedMs <= 5000) return 'WARNING - BOSS APPROACHING';
    return '';
  }

  private isGroundKind(kind: HosanaptorEnemyKind): boolean {
    return kind === 'turret' || kind === 'tank' || kind === 'bunker' || kind === 'sam';
  }

  private getScrollSpeed(): number {
    return SCROLL_BASE_SPEED + this.getDifficulty() * SCROLL_LEVEL_SPEED;
  }

  private spawnPickup(kind: HosanaptorPickupKind, x: number, y: number, width: number, height: number, vy: number): void {
    if (this.pickups.length >= this.maxPickups) {
      return;
    }
    const id = this.allocateId();
    this.pickups.push({
      id,
      kind,
      x,
      y,
      width,
      height,
      vy,
    });
  }

  private setToast(message: string): void {
    this.toastMessage = message;
    this.toastMs = TOAST_MS;
  }

  private updateToast(dt: number): void {
    if (this.toastMs <= 0) {
      return;
    }
    this.toastMs = Math.max(0, this.toastMs - dt);
    if (this.toastMs <= 0) {
      this.toastMessage = '';
    }
  }

  // Combo decays to nothing if no kill lands within the window.
  private updateCombo(dt: number): void {
    if (this.combo <= 0) {
      return;
    }
    this.comboTimerMs = Math.max(0, this.comboTimerMs - dt);
    if (this.comboTimerMs <= 0) {
      this.combo = 0;
    }
  }

  // A kill bumps the streak and refreshes its decay window.
  private registerKill(): void {
    this.combo += 1;
    this.comboTimerMs = COMBO_WINDOW_MS;
    // Cue only when the streak crosses a multiplier step (and the multiplier can still rise).
    if (this.combo % COMBO_STEP === 0 && this.combo / COMBO_STEP < COMBO_MAX_MULTIPLIER) {
      this.sfxEvents.push('comboUp');
    }
  }

  // Player hit breaks the streak immediately.
  private breakCombo(): void {
    this.combo = 0;
    this.comboTimerMs = 0;
  }

  // 1x base, +1 every COMBO_STEP kills, capped at COMBO_MAX_MULTIPLIER.
  private getMultiplier(): number {
    return Math.min(COMBO_MAX_MULTIPLIER, 1 + Math.floor(this.combo / COMBO_STEP));
  }

  private isInViewport(rect: HosanaptorRect): boolean {
    return rect.x + rect.width > 0 &&
      rect.x < this.width &&
      rect.y + rect.height > 0 &&
      rect.y < this.height;
  }

  private intersects(a: HosanaptorRect, b: HosanaptorRect): boolean {
    // Allocation-free inset AABB test. The previous getHitbox-based version
    // built two rect objects per call — at 30-40 collision checks per frame the
    // allocations dominated resolveCollisions on device.
    return this.intersectsInset(a, b, HITBOX_INSET_RATIO);
  }

  // Ship-vs-ship ram check: a tighter inset than the shot test so visible hull
  // overlap actually registers as a collision.
  private intersectsRam(a: HosanaptorRect, b: HosanaptorRect): boolean {
    return this.intersectsInset(a, b, RAM_HITBOX_INSET_RATIO);
  }

  private intersectsInset(a: HosanaptorRect, b: HosanaptorRect, inset: number): boolean {
    const insetAX = a.width * inset;
    const insetAY = a.height * inset;
    const insetBX = b.width * inset;
    const insetBY = b.height * inset;
    const ax = a.x + insetAX;
    const ay = a.y + insetAY;
    const bx = b.x + insetBX;
    const by = b.y + insetBY;
    return ax < bx + b.width - insetBX * 2 &&
      ax + a.width - insetAX * 2 > bx &&
      ay < by + b.height - insetBY * 2 &&
      ay + a.height - insetAY * 2 > by;
  }

  private intersectsEnemyPlayer(enemy: Enemy, player: HosanaptorRect = this.player): boolean {
    if (enemy.kind === 'asteroid' || enemy.kind === 'meteor' || enemy.kind === 'hulk') {
      return this.intersectsObstacleEllipse(enemy, player);
    }
    return this.intersectsRam(enemy, player);
  }

  private intersectsObstacleEllipse(obstacle: HosanaptorRect, player: HosanaptorRect): boolean {
    const obstacleRx = obstacle.width * OBSTACLE_ELLIPSE_RX_RATIO;
    const obstacleRy = obstacle.height * OBSTACLE_ELLIPSE_RY_RATIO;
    const playerRx = player.width * 0.22;
    const playerRy = player.height * 0.28;
    const combinedRx = obstacleRx + playerRx;
    const combinedRy = obstacleRy + playerRy;
    const dx = obstacle.x + obstacle.width * 0.5 - (player.x + player.width * 0.5);
    const dy = obstacle.y + obstacle.height * 0.5 - (player.y + player.height * 0.5);
    return (dx * dx) / (combinedRx * combinedRx) + (dy * dy) / (combinedRy * combinedRy) <= 1;
  }

  private getHitbox(rect: HosanaptorRect, insetRatio: number): HosanaptorRect {
    const insetX = rect.width * insetRatio;
    const insetY = rect.height * insetRatio;
    return {
      x: rect.x + insetX,
      y: rect.y + insetY,
      width: rect.width - insetX * 2,
      height: rect.height - insetY * 2,
    };
  }

  private clamp(value: number, min: number, max: number): number {
    return Math.max(min, Math.min(max, value));
  }
}
