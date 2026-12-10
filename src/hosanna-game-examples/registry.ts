import { Hs2dControllerScene, Hs2dSingleSceneGame } from '@hs-src/hosanna-game/hosanna2d/game';
import { createShellGame } from './GameShell';
import {
  ColliderRigController,
  ControllerRigController,
  H2dTilemapModeDemoController,
  ParticleRigController,
  SoundRigController,
  TextRigController,
} from './diagnostics';
import { HosanarioBrosGame } from './hosanario';
import { HOSANNA_BLASTER_CHARACTERS, HosannaBlasterGameController, createHosannaBlasterControllerPresentation } from './hosanna-blaster';
import { HosanaptorExampleGame } from './hosanaptor';
import { HosantrisGameController } from './hosantris';
import { MicroRacerGameController } from './micro-racer';
import { MiniGolfHs2dGame } from './mini-golf/MiniGolfScenes';
import { VerticalShooterGame } from './native-shoot-em-up';
import { OutrunGameController, createOutrunControllerPresentation } from './outrun';
import { PoliceChaseGameController } from './police-chase';
import { PoolGameController } from './pool';
import { RampageCityGameController } from './rampage-city';
import { SwingTennisGameController } from './swing-tennis';
import type { GameExampleDefinition } from './types';
import type { Hs2dCharacterDefinition } from '@hs-src/hosanna-game/control';

const POLICE_CHASE_ROLES: readonly Hs2dCharacterDefinition[] = [
  { id: 'bad-guy', name: 'Bad Guy', color: 0x7c5b12ff, weaponLabel: 'Getaway car', stats: [{ label: 'Goal', value: 'Escape' }] },
  { id: 'cop', name: 'Cop', color: 0x3b82f6ff, weaponLabel: 'Police cruiser', stats: [{ label: 'Goal', value: 'Bust' }] },
];

const GAME_ALIASES: Record<string, string> = {
  'native shoot em up': 'vertical-shooter',
  'native rig': 'vertical-shooter',
  'shoot em up': 'vertical-shooter',
  shooter: 'vertical-shooter',
  'vertical shooter': 'vertical-shooter',
  hosanario: 'hosanario-2',
  'hosanario brothers': 'hosanario-2',
  hosantris: 'hosantris-2',
  tetris2: 'hosantris-2',
  'tetris 2': 'hosantris-2',
  tettis2: 'hosantris-2',
  'tettis 2': 'hosantris-2',
  hosanaptor: 'hosanaptor',
  raptor: 'hosanaptor',
  'raptor shooter': 'hosanaptor',
  'mini-golf': 'mini-golf-2',
  'mini golf': 'mini-golf-2',
  golf2: 'mini-golf-2',
  'golf 2': 'mini-golf-2',
  'static tilemap': 'h2d-tilemap-static',
  'dynamic tilemap': 'h2d-tilemap-dynamic',
  'h2d static tilemap': 'h2d-tilemap-static',
  'h2d dynamic tilemap': 'h2d-tilemap-dynamic',
  'diagnostic text effects': 'diagnostic-text',
  'diagnostic-text-effects': 'diagnostic-text',
  'text effects rig': 'diagnostic-text',
  'controller rig': 'controller-rig',
  controllers: 'controller-rig',
  'police chase': 'police-chase',
  getaway: 'police-chase',
  'getaway city': 'police-chase',
  outrun: 'hosanna-run',
  'outrun racer': 'hosanna-run',
  'hosanna run': 'hosanna-run',
};

function game(
  id: string,
  label: string,
  description: string,
  createController: GameExampleDefinition['createController'],
  assetBundleId = id,
  appConfig = `/asset-bundles/${assetBundleId}/app.config.json`,
  artId = id
): GameExampleDefinition {
  const createGame: GameExampleDefinition['createGame'] = (context) => {
    return new Hs2dSingleSceneGame(new Hs2dControllerScene(createController(context)));
  };
  return {
    id,
    label,
    description,
    overview: description,
    screenshotUri: `/asset-bundles/core/menu/screenshots/${artId}.png`,
    logoUri: `/asset-bundles/core/menu/logos/${artId}.png`,
    artId,
    assetBundleId,
    appConfig,
    createController,
    createGame,
  };
}

function featureDescription(summary: string, features: string[]): string {
  return summary + '\nFeatures:\n' + features.join('\n');
}

export const GAME_EXAMPLES: GameExampleDefinition[] = [
  {
    ...game('vertical-shooter', 'Vertical Shooter', featureDescription('Hosanna2D compositor shooter with telemetry.', ['Dynamic tilemap terrain', 'Animated sprites and particles', 'Parallax foreground/background', 'Controls: arrows move, OK fire, Play pause']), (context) => new VerticalShooterGame(context), 'native-shoot-em-up', '/asset-bundles/native-shoot-em-up/app.config.json', 'native-shoot-em-up'),
    createGame: (context) => new VerticalShooterGame(context),
  },
  game('police-chase', 'Getaway City', featureDescription('Top-down police-chase getaway sample.', ['Single-player and vertical split-screen multiplayer', 'Paired-controller Bad Guy / Cop role selection', 'Pursuit AI, traffic, heat levels', 'Controls: arrows drive, OK fire, FF/RW weapon']), (context) => createShellGame(context, {
    title: 'Getaway City',
    artId: 'police-chase',
    characters: POLICE_CHASE_ROLES,
    startItems: [
      { id: 'single-player', text: 'Single Player' },
      { id: 'multiplayer', text: 'Multiplayer (Split Screen)' },
    ],
    createController: (shellContext, startId) => new PoliceChaseGameController(shellContext, startId === 'multiplayer'),
  })),
  {
    ...game('hosanario-2', 'Hosanario 2', featureDescription('Hosanna2D platform adventure.', ['Three levels with a level chooser', 'Tiled level with checkpoints and holes', 'Lives, score popups, and particles', 'Parallax hills and drifting clouds', 'Controls: arrows run, up/OK jump, Play pause']), (context) => new HosanarioBrosGame(context), 'hosanario', '/asset-bundles/hosanario/app.config.json', 'hosanario'),
    createGame: (context) => new HosanarioBrosGame(context),
  },
  {
    ...game('hosanaptor', 'Hosanaptor', featureDescription('High-density Hosanna2D arcade shooter.', ['Vercel-backed asset bundle', 'Pooled enemies, projectiles, pickups, and hit effects', 'Upgrade bay, checkpoints, and persistent settings', 'Controls: arrows move, OK fire, Play pause']), (context) => new HosanaptorExampleGame(context), 'hosanaptor', '/asset-bundles/hosanaptor/app.config.json', 'hosanaptor'),
    createGame: (context) => new HosanaptorExampleGame(context),
  },
  game('hosanna-blaster', 'Hosanna Blaster', featureDescription('Bomber-style arena action sample.', ['Grid arena gameplay', 'Bombs, powerups, destructible blocks', 'CPU rivals', 'Controls: arrows move, OK bomb']), (context) => createShellGame(context, { title: 'Hosanna Blaster', artId: 'hosanna-blaster', controllerPresentation: createHosannaBlasterControllerPresentation(), characters: HOSANNA_BLASTER_CHARACTERS, createController: (shellContext) => new HosannaBlasterGameController(shellContext) })),
  game('hosantris-2', 'Hosanatris 2', featureDescription('Falling-block puzzle using compositor layers.', ['Animated pieces and effects', 'Cached background layer', 'Music and sound effects', 'Controls: arrows move, OK rotate/drop']), (context) => createShellGame(context, { title: 'Hosanatris 2', artId: 'hosantris', createController: (shellContext) => new HosantrisGameController(shellContext) }), 'hosantris', '/asset-bundles/hosantris/app.config.json', 'hosantris'),
  game('rampage-city', 'Rampage City', featureDescription('City-smashing arcade sample.', ['Hosanna2D scene composition', 'Parallax skyline art', 'Chunky animated sprites', 'Controls: arrows move, OK smash']), (context) => createShellGame(context, { title: 'Rampage City', artId: 'rampage-city', createController: (shellContext) => new RampageCityGameController(shellContext) })),
  game('mini-golf-2', 'Mini Golf 2', featureDescription('Mini golf with cached course rendering.', ['Static cached course map', 'Ball physics and collisions', 'Course HUD and scoring', 'Controls: arrows aim, up/down power, OK shoot']), (context) => new MiniGolfHs2dGame(context), 'mini-golf', '/asset-bundles/mini-golf/app.config.json', 'mini-golf'),
  game('micro-racer', 'Micro Racer', featureDescription('Top-down tilemap racing sample.', ['Track tiles and pickups', 'Cars, missiles, ramps, bumps', 'Lap flow and scoring', 'Controls: arrows steer, OK fire/action, FF/RW zoom']), (context) => createShellGame(context, { title: 'Micro Racer', artId: 'micro-racer', createController: (shellContext) => new MicroRacerGameController(shellContext) })),
  game('hosanna-run', 'Hosanna Run', featureDescription('Pseudo-3D road racer sample.', ['Road slice renderer', 'Traffic and roadside sprites', 'Speed HUD', 'Controls: arrows steer, up accelerate']), (context) => createShellGame(context, { title: 'Hosanna Run', artId: 'outrun', controllerPresentation: createOutrunControllerPresentation(), createController: (shellContext) => new OutrunGameController(shellContext) }), 'outrun', '/asset-bundles/outrun/app.config.json', 'outrun'),
  game('swing-tennis', 'Swing Tennis', featureDescription('Court sports sample.', ['Directional shots and power timing', 'Scoring and animated playfield', 'Player/opponent movement', 'Controls: arrows aim/move, OK swing']), (context) => createShellGame(context, { title: 'Swing Tennis', artId: 'swing-tennis', createController: (shellContext) => new SwingTennisGameController(shellContext) })),
  game('pool', 'Pool', featureDescription('Physics-style pool table sample.', ['Ball movement and collisions', 'Aiming and power controls', 'Table rendering and scoring', 'Controls: left/right aim, up/down power, OK shoot']), (context) => createShellGame(context, { title: 'Pool', artId: 'pool', createController: (shellContext) => new PoolGameController(shellContext) })),
  game('sound-rig', 'Audio Rig', featureDescription('AudioManager diagnostic rig.', ['Background music playback', 'Bundled sound effects', 'Shooter sound stress test', 'Controls: arrows choose, OK play, Play stress, FF/RW rate']), (context) => new SoundRigController(context)),
  game('diagnostic-particles', 'Particle Rig', featureDescription('Pooled roSprite particle diagnostic.', ['Particle emitter stress test', 'Compositor sprite pooling', 'Frame/update telemetry', 'Controls: arrows move emitter, OK burst']), (context) => new ParticleRigController(context)),
  game('diagnostic-colliders', 'Collider Rig', featureDescription('Collision diagnostic for centered sprites and zoom.', ['Multiple collider sizes/shapes', 'Camera zoom collision check', 'Long-press accelerated movement', 'Controls: arrows move, FF/RW zoom, OK reset']), (context) => new ColliderRigController(context)),
  game('controller-rig', 'Controller Rig', featureDescription('Paired-controller diagnostic rig.', ['Four independently controlled squares', 'Player-index routing for paired controllers', 'Pause menu pairing QR and state debug', 'Controls: arrows or left stick move assigned square']), (context) => createShellGame(context, { title: 'Controller Rig', createController: (shellContext) => new ControllerRigController(shellContext) }), 'core', '/asset-bundles/core/app.config.json', 'diagnostic-colliders'),
  game('diagnostic-text', 'Text Rig', featureDescription('Scene-owned text renderer diagnostic.', ['HUD DrawText status', 'Cached bitmap text', 'Animated TextSprite feedback', 'Controls: OK burst, Play auto, FF/RW stress']), (context) => new TextRigController(context)),
  game('h2d-tilemap-static', 'H2D Tilemap Static', featureDescription('Hosanna2D static TileLayer demo.', ['3840x2160 map in bounded cached chunks', 'Direct camera chunk composition and zoom', 'Visible/resident/paint/redraw telemetry', 'Controls: arrows scroll, FF/RW zoom, Play speed, Replay auto-tour']), (context) => new H2dTilemapModeDemoController(context, 'static'), 'diagnostic-tilemap', '/asset-bundles/diagnostic-tilemap/app.config.json', 'diagnostic-tilemap'),
  game('h2d-tilemap-dynamic', 'H2D Tilemap Dynamic', featureDescription('Hosanna2D dynamic TileLayer demo.', ['3840x2160 toroidal tile surface', 'Only entering rows/columns repaint', 'Direct camera crop and zoom', 'Controls: arrows scroll, FF/RW zoom, Play speed, Replay auto-tour']), (context) => new H2dTilemapModeDemoController(context, 'dynamic'), 'diagnostic-tilemap', '/asset-bundles/diagnostic-tilemap/app.config.json', 'diagnostic-tilemap'),
];

export function findGameExample(id: string): GameExampleDefinition | undefined {
  const normalized = normalizeGameName(id);
  const aliasedId = GAME_ALIASES[normalized] ?? normalized;
  return GAME_EXAMPLES.find((definition) => {
    return definition.id === aliasedId || normalizeGameName(definition.id) === aliasedId || normalizeGameName(definition.label) === normalized || definition.assetBundleId === normalized;
  });
}

function normalizeGameName(value: string): string {
  return value.trim().toLowerCase().replace(/[-_]+/g, ' ').replace(/\s+/g, ' ');
}
