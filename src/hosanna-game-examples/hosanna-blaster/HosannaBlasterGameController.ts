/* eslint-disable @hosanna-eslint/no-large-numeric-literals */
import {
  bindHs2dControllerPresentation,
  getHs2dInputAxisDirection,
  isHs2dGameplayInputForPlayer,
  isHs2dInputButton,
  type Hs2dControllerPresentationBinding,
} from '@hs-src/hosanna-game/control';
import type { Hs2dControllerPresentation } from '@hs-src/hosanna-game/control';
import type { Hs2dCharacterDefinition } from '@hs-src/hosanna-game/control';
import type { Hs2dPlayerAssignment } from '@hs-src/hosanna-game/control';
import { GameInput } from '@hs-src/hosanna-game/core/GameInput';
import type { GameController, GameScreen } from '@hs-src/hosanna-game/core/types';
import { Hs2dOverlayScene, type Hs2dGame } from '@hs-src/hosanna-game/hosanna2d';
import { Hs2dSceneMenu } from '@hs-src/hosanna-game/ui';
import type { SceneRenderSurface } from '@hs-src/hosanna-game/scene/GameSceneRenderer';
import {
  DEFAULT_HOSANNA_BLASTER_PLAYER_CONFIGS,
  HosannaBlasterDirection,
  HosannaBlasterGame,
  HosannaBlasterInputState,
  HosannaBlasterPlayerConfig,
  type HosannaBlasterPlayerSnapshot,
  HosannaBlasterSnapshot,
  HosannaBlasterSound,
} from './HosannaBlasterGame';
import {
  HOSANNA_BLASTER_ASSETS,
  HOSANNA_BLASTER_PLAYER_FRAME_HEIGHT,
  HOSANNA_BLASTER_PLAYER_FRAME_OFFSETS,
  HOSANNA_BLASTER_PLAYER_FRAME_WIDTH,
  type HosannaBlasterPlayerFrame,
} from './HosannaBlasterAssets';
import type { HosannaBlasterPlayerId, HosannaBlasterPowerupKind } from './HosannaBlasterLevel';
import { HOSANNA_BLASTER_POWERUP_DEFS } from './HosannaBlasterPowerups';
import type { SpriteFrame } from '@hs-src/hosanna-game/sprite/Sprite';
import { resolveGameAssetBundleUri } from '../assetBundles';
import type { GameShellPauseItem } from '../GameShell';
import { ButtonPressBuffer, GameDrawHelpers, wasPressed } from '../GameDrawHelpers';
import { SpriteSheetDrawHelper } from '../SpriteSheetDrawHelper';
import type { GameExampleContext } from '../types';

const DIRECTIONS: Record<string, HosannaBlasterDirection> = {
  left: 'left',
  right: 'right',
  up: 'up',
  down: 'down',
};

const SOUND_VOLUME: Record<HosannaBlasterSound, number> = {
  bomb: 0.28,
  blast: 0.42,
  powerup: 0.38,
  defeat: 0.44,
  win: 0.48,
};

const PLAYER_SPRITE_BUNDLE_KEY = 'player.spritesheet';
const ARENA_OFFSET_X = 42;
const ARENA_OFFSET_Y = 58;
const BOMB_WORLD_SIZE = 42;
const BOMB_FUSE_WORLD_HEIGHT = 8;
const POWERUP_WORLD_SIZE = 34;
const PLAYER_WORLD_SIZE = 54;
const BLASTER_PLAYER_IDS: HosannaBlasterPlayerId[] = ['player', 'cpu1', 'cpu2', 'cpu3'];
export const HOSANNA_BLASTER_CHARACTERS: readonly Hs2dCharacterDefinition[] = [
  { id: 'blue-bomber', name: 'Blue Bomber', portraitUri: 'pkg:/asset-bundles/hosanna-blaster/images/player-spritesheet.png', weaponLabel: 'Standard Bomb', color: 0x2563ebff, stats: [{ label: 'Bombs', value: 1 }, { label: 'Range', value: 2 }] },
  { id: 'orange-bomber', name: 'Orange Bomber', portraitUri: 'pkg:/asset-bundles/hosanna-blaster/images/player-spritesheet.png', weaponLabel: 'Standard Bomb', color: 0xf97316ff, stats: [{ label: 'Bombs', value: 1 }, { label: 'Range', value: 2 }] },
  { id: 'green-bomber', name: 'Green Bomber', portraitUri: 'pkg:/asset-bundles/hosanna-blaster/images/player-spritesheet.png', weaponLabel: 'Standard Bomb', color: 0x22c55eff, stats: [{ label: 'Bombs', value: 1 }, { label: 'Range', value: 2 }] },
  { id: 'pink-bomber', name: 'Pink Bomber', portraitUri: 'pkg:/asset-bundles/hosanna-blaster/images/player-spritesheet.png', weaponLabel: 'Standard Bomb', color: 0xe879f9ff, stats: [{ label: 'Bombs', value: 1 }, { label: 'Range', value: 2 }] },
];

function getBlasterCharacter(characterId: string, fallbackIndex: number): Hs2dCharacterDefinition {
  for (let i = 0; i < HOSANNA_BLASTER_CHARACTERS.length; i++) {
    if (HOSANNA_BLASTER_CHARACTERS[i].id === characterId) return HOSANNA_BLASTER_CHARACTERS[i];
  }
  return HOSANNA_BLASTER_CHARACTERS[fallbackIndex] ?? HOSANNA_BLASTER_CHARACTERS[0];
}

export function createHosannaBlasterControllerPresentation(): Hs2dControllerPresentation {
  return { id: 'hosanna-blaster', renderHtml: (playerIndex) => '<main><section class="status"><strong id="player">Blaster P' + String(playerIndex + 1) + '</strong><span id="state">Connecting</span></section><section class="surface"><div class="stick" data-hs2d-stick><span></span></div><div class="buttons"><button data-hs2d-control="bomb" class="primary">BOMB</button></div></section></main>' };
}

// RGBA (0xRRGGBBAA) — roScreen/WebRoScreen native byte order. Kept local so the
// blaster cannot regress if shared helper color conventions move again.
const COLOR_BACKGROUND = 0x07111fff;
const COLOR_FLOOR_A = 0x17243aff;
const COLOR_FLOOR_B = 0x1b2c47ff;
const COLOR_WALL = 0x6e7f9cff;
const COLOR_WALL_SHADE = 0x41506bff;
const COLOR_BLOCK = 0xa46742ff;
const COLOR_BLOCK_SHADE = 0x6f3f2aff;
const COLOR_BOMB = 0x10131cff;
const COLOR_FUSE = 0xffeb67ff;
const COLOR_BLAST = 0xffb02eff;
const COLOR_BLAST_CORE = 0xfff3a3ff;
const COLOR_LABEL = 0x07111fff;
const COLOR_HUD_TEXT = 0xcbd5e1ff;
const PLAYER_FALLBACK_COLORS: Record<HosannaBlasterPlayerId, number> = {
  player: 0x50e3ffff,
  cpu1: 0xff5a7aff,
  cpu2: 0xffe66bff,
  cpu3: 0x9bff72ff,
};

function withOpacity(color: number, opacity: number): number {
  const alpha = Math.max(0, Math.min(255, Math.round(255 * opacity)));
  // Arithmetic alpha replace (color % 256 is the low byte): avoids Roku's
  // bitwise ToInt32 polyfill (HS-1126). Same idiom as GameDrawHelpers.alpha.
  return color - (color % 256) + alpha;
}

/**
 * Hs2d-norm renderer (fixed-camera tier 3 cached-world path):
 * the immutable arena (background + floor + walls) is baked once into a
 * screen-sized surface and blitted with a single DrawObject per frame.
 * Everything that can change — destructible blocks, powerups, bombs,
 * explosions, players — is a sprite drawn from small pre-baked bitmaps or the
 * cached spritesheet. HUD text renders through the cached text path. No
 * per-frame DrawRect grid, no per-frame DrawText.
 */
export class HosannaBlasterGameController implements GameController {
  private readonly controllerPresentation: Hs2dControllerPresentationBinding;
  private readonly game = new HosannaBlasterGame();
  private readonly draw = new GameDrawHelpers();
  private readonly sprites = new SpriteSheetDrawHelper();
  private readonly actionBuffers: Record<HosannaBlasterPlayerId, ButtonPressBuffer> = {
    player: new ButtonPressBuffer(220),
    cpu1: new ButtonPressBuffer(220),
    cpu2: new ButtonPressBuffer(220),
    cpu3: new ButtonPressBuffer(220),
  };
  private readonly inputsByPlayer: Record<HosannaBlasterPlayerId, HosannaBlasterInputState> = {
    player: { direction: '', placeBomb: false },
    cpu1: { direction: '', placeBomb: false },
    cpu2: { direction: '', placeBomb: false },
    cpu3: { direction: '', placeBomb: false },
  };
  private readonly playerConfigs: HosannaBlasterPlayerConfig[] = DEFAULT_HOSANNA_BLASTER_PLAYER_CONFIGS.map(config => ({ ...config }));
  private latestSnapshot: HosannaBlasterSnapshot;
  private readonly spriteSheetUri: string;
  private readonly scale: number;
  private staticSurface?: SceneRenderSurface;
  private staticLevelIndex = -1;
  private blockBitmap?: SceneRenderSurface;
  private bombBitmap?: SceneRenderSurface;
  private readonly powerupBitmaps: Partial<Record<HosannaBlasterPowerupKind, SceneRenderSurface>> = {};
  private readonly blockScreenXs: number[] = [];
  private readonly blockScreenYs: number[] = [];
  private lastTilesVersion = -1;

  constructor(private readonly context: GameExampleContext) {
    this.latestSnapshot = this.game.getSnapshot();
    const assignments = context.controlManager?.getPlayerAssignments() ?? [];
    this.applyPlayerAssignments(assignments);
    this.game.setPlayerConfigs(this.playerConfigs);
    this.latestSnapshot = this.game.getSnapshot();
    this.spriteSheetUri = resolveGameAssetBundleUri(
      context,
      'hosanna-blaster',
      PLAYER_SPRITE_BUNDLE_KEY,
      HOSANNA_BLASTER_ASSETS.playerSpritesheet
    );
    this.scale = Math.min(
      (context.screenWidth - 320) / this.latestSnapshot.worldWidth,
      (context.screenHeight - 90) / this.latestSnapshot.worldHeight
    );
    this.controllerPresentation = bindHs2dControllerPresentation(
      this.context.controlManager,
      this.createControllerPresentation(),
      __WEB__
    );
  }

  reset(): void {
    // In-place restart: keep the baked surfaces and caches; just reset the sim.
    this.game.reset();
  }

  getShellPauseItems(): GameShellPauseItem[] {
    return [new BlasterSetupPauseItem(this)];
  }

  /** Pause-item action: open the loadout/setup overlay above the paused game. */
  openSetupScene(game: Hs2dGame): void {
    game.pushScene(new HosannaBlasterSetupScene(this, this.context));
  }

  update(deltaMs: number, inputs: GameInput[]): void {
    if (wasPressed(inputs, 'back')) {
      this.context.navigateToMenu();
      return;
    }
    if (wasPressed(inputs, 'play')) {
      this.game.togglePaused();
    }
    this.updateHumanInputs(deltaMs, inputs);
    const previousBombCount = this.latestSnapshot.bombs.length;
    this.latestSnapshot = this.game.tick(deltaMs, this.inputsByPlayer);
    if (this.latestSnapshot.bombs.length > previousBombCount) {
      this.consumeActionBuffers();
    }
    this.playSoundEvents(this.latestSnapshot.soundEvents);
    this.clearOneShotInputs();
    this.controllerPresentation.publish();
  }

  dispose(): void {
    this.controllerPresentation.dispose();
  }

  private createControllerPresentation(): Hs2dControllerPresentation {
    return {
      id: 'hosanna-blaster',
      renderHtml: (playerIndex) => this.renderControllerHtml(playerIndex),
      getState: (playerIndex) => this.getControllerState(playerIndex),
    };
  }

  private renderControllerHtml(playerIndex: number): string {
    return '<main><section class="status"><strong id="player" data-hs2d-state="bomberName">Bomber ' + String(playerIndex + 1) + '</strong><span id="state">Connecting</span></section><section class="game-hero"><div class="hero-avatar" style="display:grid;place-items:center;font-size:34px">💣</div><strong data-hs2d-state="bomberName">Hosanna Blaster</strong><span>Bomb rack <b data-hs2d-state="bombs">0</b>/<b data-hs2d-state="capacity">1</b></span><span>Blast range <b data-hs2d-state="range">1</b> tiles</span><span data-hs2d-state="life">Ready</span></section><section class="surface"><div class="stick" data-hs2d-stick><span></span></div><div class="buttons"><button data-hs2d-control="bomb" class="primary">DROP BOMB</button></div></section></main>';
  }

  private getControllerState(playerIndex: number): Record<string, string | number | boolean> {
    const gamePlayerIndex = this.context.controlManager?.getGamePlayerIndexForControllerSlot(playerIndex) ?? playerIndex;
    const config = this.getHumanConfigForController(gamePlayerIndex);
    let player: HosannaBlasterPlayerSnapshot | undefined = undefined;
    if (config) {
      for (let i = 0; i < this.latestSnapshot.players.length; i++) {
        if (this.latestSnapshot.players[i].id === config.id) { player = this.latestSnapshot.players[i]; break; }
      }
    }
    if (!player) return { bomberName: 'Unassigned', bombs: 0, capacity: 1, range: 1, life: 'Choose a bomber' };
    return {
      bomberName: player.label,
      bombs: player.activeBombs,
      capacity: player.bombCapacity,
      range: player.blastRadius,
      life: player.isAlive ? 'Ready' : 'Out',
    };
  }

  private applyPlayerAssignments(assignments: readonly Hs2dPlayerAssignment[]): void {
    if (assignments.length === 0) return;
    for (let i = 0; i < this.playerConfigs.length; i++) {
      this.playerConfigs[i].control = 'cpu';
      this.playerConfigs[i].controllerPlayerIndex = i;
      this.playerConfigs[i].label = 'CPU ' + String(i + 1);
    }
    for (let i = 0; i < assignments.length; i++) {
      const assignment = assignments[i];
      const character = getBlasterCharacter(assignment.characterId, assignment.playerIndex);
      const characterIndex = HOSANNA_BLASTER_CHARACTERS.indexOf(character);
      const config = this.playerConfigs[characterIndex];
      if (!config) continue;
      config.control = 'human';
      config.controllerPlayerIndex = assignment.playerIndex;
      config.label = character.name;
    }
  }

  private getHumanConfigForController(gamePlayerIndex: number): HosannaBlasterPlayerConfig | undefined {
    for (let i = 0; i < this.playerConfigs.length; i++) {
      const config = this.playerConfigs[i];
      if (config.control === 'human' && config.controllerPlayerIndex === gamePlayerIndex) return config;
    }
    return undefined;
  }

  render(screen: GameScreen): void {
    const snapshot = this.latestSnapshot;
    this.ensureBakedBitmaps(snapshot);
    if (this.staticSurface) {
      screen.DrawObject(0, 0, this.staticSurface);
    } else {
      screen.Clear(COLOR_BACKGROUND);
    }
    this.syncBlockSprites(snapshot);
    this.drawBlocks(screen);
    this.drawPowerups(screen, snapshot);
    this.drawBombs(screen, snapshot);
    this.drawExplosions(screen, snapshot);
    this.drawPlayers(screen, snapshot);
    this.drawHud(screen, snapshot);
  }

  private drawBlocks(screen: GameScreen): void {
    const blockBitmap = this.blockBitmap;
    if (!blockBitmap) {
      return;
    }
    for (let i = 0; i < this.blockScreenXs.length; i++) {
      screen.DrawObject(this.blockScreenXs[i], this.blockScreenYs[i], blockBitmap);
    }
  }

  private drawPowerups(screen: GameScreen, snapshot: HosannaBlasterSnapshot): void {
    for (const powerup of snapshot.powerups) {
      const bitmap = this.powerupBitmaps[powerup.kind];
      if (bitmap) {
        screen.DrawObject(this.toScreenX(powerup.x), this.toScreenY(powerup.y), bitmap);
      }
    }
  }

  private drawBombs(screen: GameScreen, snapshot: HosannaBlasterSnapshot): void {
    const bombBitmap = this.bombBitmap;
    if (!bombBitmap) {
      return;
    }
    for (const bomb of snapshot.bombs) {
      const pulse = 1 + Math.sin(snapshot.elapsedMs / 90 + bomb.cellX) * 0.08;
      const drawWidth = bombBitmap.GetWidth() * pulse;
      const x = this.toScreenX(bomb.x) - (drawWidth - bombBitmap.GetWidth()) / 2;
      const y = this.toScreenY(bomb.y - BOMB_FUSE_WORLD_HEIGHT) - (bombBitmap.GetHeight() * (pulse - 1)) / 2;
      screen.DrawScaledObject(Math.round(x), Math.round(y), pulse, pulse, bombBitmap);
    }
  }

  private drawExplosions(screen: GameScreen, snapshot: HosannaBlasterSnapshot): void {
    for (const explosion of snapshot.explosions) {
      this.draw.rect(
        screen,
        this.toScreenX(explosion.x),
        this.toScreenY(explosion.y),
        explosion.width * this.scale,
        explosion.height * this.scale,
        withOpacity(COLOR_BLAST, explosion.opacity)
      );
      this.draw.rect(
        screen,
        this.toScreenX(explosion.x + explosion.width * 0.22),
        this.toScreenY(explosion.y + explosion.height * 0.22),
        explosion.width * 0.56 * this.scale,
        explosion.height * 0.56 * this.scale,
        withOpacity(COLOR_BLAST_CORE, explosion.opacity)
      );
    }
  }

  private drawPlayers(screen: GameScreen, snapshot: HosannaBlasterSnapshot): void {
    for (const player of snapshot.players) {
      if (!player.isAlive) {
        continue;
      }
      const frame = this.playerFrame(Math.floor((snapshot.elapsedMs + player.cellX * 60) / 140) % 4);
      const spriteSize = PLAYER_WORLD_SIZE * this.scale;
      const spriteX = this.toScreenX(player.x - 5);
      const spriteY = this.toScreenY(player.y - 7);
      if (!this.sprites.drawFrameCached(screen, this.spriteSheetUri, frame, spriteX, spriteY, spriteSize, spriteSize)) {
        this.draw.rect(screen, this.toScreenX(player.x), this.toScreenY(player.y), player.width * this.scale, player.height * this.scale, PLAYER_FALLBACK_COLORS[player.id]);
      }
      this.draw.cachedText(
        screen,
        `blaster-label-${player.id}`,
        player.label,
        this.toScreenX(player.x + 15),
        this.toScreenY(player.y + 30),
        COLOR_LABEL,
        this.draw.smallFont
      );
    }
  }

  private drawHud(screen: GameScreen, snapshot: HosannaBlasterSnapshot): void {
    this.draw.cachedText(screen, 'blaster-hud-title', 'Hosanna Blaster', 880, 88, 0xffffffff, this.draw.titleFont);
    this.draw.cachedText(screen, 'blaster-hud-score', `Score ${snapshot.score}`, 880, 130, COLOR_HUD_TEXT, this.draw.hudFont);
    this.draw.cachedText(screen, 'blaster-hud-level', snapshot.levelName, 880, 164, COLOR_HUD_TEXT, this.draw.hudFont);
    this.draw.cachedText(
      screen,
      'blaster-hud-message',
      snapshot.message || 'Arrows move. OK drops bombs. Play pauses.',
      880,
      648,
      COLOR_HUD_TEXT,
      this.draw.smallFont
    );
  }

  getPlayerConfigs(): HosannaBlasterPlayerConfig[] {
    return this.playerConfigs.map(config => ({ ...config }));
  }

  setPlayerConfig(index: number, config: HosannaBlasterPlayerConfig): void {
    this.playerConfigs[index] = { ...config };
    this.game.setPlayerConfigs(this.playerConfigs);
    this.latestSnapshot = this.game.getSnapshot();
  }

  getHs2dDebugSnapshot(): unknown {
    return {
      source: 'HosannaBlasterGameController',
      snapshot: {
        levelIndex: this.latestSnapshot.levelIndex,
        score: this.latestSnapshot.score,
        isPaused: this.latestSnapshot.isPaused,
        isGameOver: this.latestSnapshot.isGameOver,
        isLevelClear: this.latestSnapshot.isLevelClear,
        playerConfigs: this.latestSnapshot.playerConfigs,
        players: this.latestSnapshot.players.map(player => ({
          id: player.id,
          label: player.label,
          isHuman: player.isHuman,
          isAlive: player.isAlive,
          cellX: player.cellX,
          cellY: player.cellY,
        })),
      },
      controllerPairing: this.context.controlManager?.getPairingState(),
    };
  }

  private updateHumanInputs(deltaMs: number, inputs: GameInput[]): void {
    const pressedByPlayer: Partial<Record<HosannaBlasterPlayerId, boolean>> = {};
    for (let i = 0; i < inputs.length; i++) {
      this.applyInput(inputs[i], pressedByPlayer);
    }
    const snapshot = this.game.getRenderSnapshot();
    for (let i = 0; i < this.playerConfigs.length; i++) {
      const config = this.playerConfigs[i];
      if (config.control !== 'human') {
        this.inputsByPlayer[config.id].direction = '';
        this.inputsByPlayer[config.id].placeBomb = false;
        continue;
      }
      const buffer = this.actionBuffers[config.id];
      buffer.update(deltaMs, pressedByPlayer[config.id] === true);
      if (!buffer.isActive) {
        continue;
      }
      if (snapshot.isGameOver || snapshot.isWon) {
        this.game.reset();
        this.consumeActionBuffers();
      } else if (snapshot.isLevelClear) {
        this.game.nextLevel();
        this.consumeActionBuffers();
      } else {
        this.inputsByPlayer[config.id].placeBomb = true;
      }
    }
  }

  private applyInput(input: GameInput, pressedByPlayer: Partial<Record<HosannaBlasterPlayerId, boolean>>): void {
    for (let i = 0; i < this.playerConfigs.length; i++) {
      const config = this.playerConfigs[i];
      if (config.control !== 'human') {
        continue;
      }
      if (!this.isInputForConfig(input, config)) {
        continue;
      }
      const playerInput = this.inputsByPlayer[config.id];
      if (input.axis && input.axis.name === 'leftStick') {
        const axis = getHs2dInputAxisDirection(input);
        playerInput.direction = this.directionFromAxis(axis.x, axis.y);
      } else if (isHs2dInputButton(input, 'left') || isHs2dInputButton(input, 'right') || isHs2dInputButton(input, 'up') || isHs2dInputButton(input, 'down')) {
        const direction = DIRECTIONS[input.button];
        if (input.release) {
          if (direction === playerInput.direction) {
            playerInput.direction = '';
          }
        } else if (direction) {
          playerInput.direction = direction;
        }
      } else if ((input.isControl('bomb') || isHs2dInputButton(input, 'ok')) && !input.release && !input.held) {
        pressedByPlayer[config.id] = true;
      }
      return;
    }
  }

  private isInputForConfig(input: GameInput, config: HosannaBlasterPlayerConfig): boolean {
    const controllerIndex = config.controllerPlayerIndex ?? BLASTER_PLAYER_IDS.indexOf(config.id);
    return isHs2dGameplayInputForPlayer(input, controllerIndex, config.id === 'player');
  }

  private directionFromAxis(x: number, y: number): HosannaBlasterDirection {
    if (Math.abs(x) >= Math.abs(y)) {
      if (x < 0) return 'left';
      if (x > 0) return 'right';
    }
    if (y < 0) return 'up';
    if (y > 0) return 'down';
    return '';
  }

  private consumeActionBuffers(): void {
    for (let i = 0; i < BLASTER_PLAYER_IDS.length; i++) {
      this.actionBuffers[BLASTER_PLAYER_IDS[i]].consume();
    }
  }

  private clearOneShotInputs(): void {
    for (let i = 0; i < BLASTER_PLAYER_IDS.length; i++) {
      this.inputsByPlayer[BLASTER_PLAYER_IDS[i]].placeBomb = false;
    }
  }

  /** Rebuild the block sprite positions only when the sim reports a tile change. */
  private syncBlockSprites(snapshot: HosannaBlasterSnapshot): void {
    if (snapshot.tilesVersion === this.lastTilesVersion) {
      return;
    }
    this.blockScreenXs.length = 0;
    this.blockScreenYs.length = 0;
    for (const tile of snapshot.tiles) {
      if (tile.kind === 'block') {
        this.blockScreenXs.push(this.toScreenX(tile.x));
        this.blockScreenYs.push(this.toScreenY(tile.y));
      }
    }
    this.lastTilesVersion = snapshot.tilesVersion;
  }

  private ensureBakedBitmaps(snapshot: HosannaBlasterSnapshot): void {
    if (this.staticLevelIndex !== snapshot.levelIndex) {
      this.staticSurface = this.bakeStaticArena(snapshot);
      this.staticLevelIndex = snapshot.levelIndex;
    }
    if (!this.blockBitmap) {
      this.blockBitmap = this.bakeBlockBitmap(snapshot);
      this.bombBitmap = this.bakeBombBitmap();
      for (const powerupDef of HOSANNA_BLASTER_POWERUP_DEFS) {
        this.powerupBitmaps[powerupDef.kind] = this.bakePowerupBitmap(powerupDef.glyph, powerupDef.color);
      }
    }
  }

  /** Painted once per level: background, checkerboard floor and walls never change. */
  private bakeStaticArena(snapshot: HosannaBlasterSnapshot): SceneRenderSurface {
    const surface = createBitmapSurface(this.context.screenWidth, this.context.screenHeight, false);
    surface.Clear(COLOR_BACKGROUND);
    for (const tile of snapshot.tiles) {
      const x0 = this.toScreenX(tile.x);
      const y0 = this.toScreenY(tile.y);
      const width = this.toScreenX(tile.x + tile.width) - x0;
      const height = this.toScreenY(tile.y + tile.height) - y0;
      if (tile.kind === 'wall') {
        surface.DrawRect(x0, y0, width, height, COLOR_WALL);
        surface.DrawRect(
          this.toScreenX(tile.x + 8),
          this.toScreenY(tile.y + 8),
          Math.round((tile.width - 16) * this.scale),
          Math.round(7 * this.scale),
          COLOR_WALL_SHADE
        );
      } else {
        const floorColor = (tile.cellX + tile.cellY) % 2 === 0 ? COLOR_FLOOR_A : COLOR_FLOOR_B;
        surface.DrawRect(x0, y0, width, height, floorColor);
      }
    }
    return surface;
  }

  private bakeBlockBitmap(snapshot: HosannaBlasterSnapshot): SceneRenderSurface {
    const tileWorldSize = snapshot.tiles.length > 0 ? snapshot.tiles[0].width : 64;
    const size = Math.ceil(tileWorldSize * this.scale);
    const bitmap = createBitmapSurface(size, size, false);
    bitmap.Clear(COLOR_BLOCK);
    bitmap.DrawRect(
      Math.round(8 * this.scale),
      Math.round(8 * this.scale),
      Math.round((tileWorldSize - 16) * this.scale),
      Math.round(7 * this.scale),
      COLOR_BLOCK_SHADE
    );
    return bitmap;
  }

  private bakeBombBitmap(): SceneRenderSurface {
    const bodySize = Math.ceil(BOMB_WORLD_SIZE * this.scale);
    const fuseHeight = Math.ceil(BOMB_FUSE_WORLD_HEIGHT * this.scale);
    const bitmap = createBitmapSurface(bodySize, bodySize + fuseHeight, true);
    bitmap.Clear(0x00000000);
    bitmap.DrawRect(
      Math.round(bodySize * 0.4),
      0,
      Math.max(2, Math.round(bodySize * 0.2)),
      fuseHeight,
      COLOR_FUSE
    );
    bitmap.DrawRect(0, fuseHeight, bodySize, bodySize, COLOR_BOMB);
    return bitmap;
  }

  private bakePowerupBitmap(label: string, color: number): SceneRenderSurface {
    const size = Math.ceil(POWERUP_WORLD_SIZE * this.scale);
    const bitmap = createBitmapSurface(size, size, false);
    bitmap.Clear(color);
    bitmap.DrawText(label, Math.round(size * 0.3), Math.round(size * 0.18), COLOR_LABEL, this.draw.smallFont);
    return bitmap;
  }

  private toScreenX(worldX: number): number {
    return Math.round(ARENA_OFFSET_X + worldX * this.scale);
  }

  private toScreenY(worldY: number): number {
    return Math.round(ARENA_OFFSET_Y + worldY * this.scale);
  }

  private playSoundEvents(events: HosannaBlasterSound[]): void {
    for (let i = 0; i < events.length; i++) {
      const event = events[i];
      this.context.audioManager.playSfx(`hosanna-blaster.${event}`, SOUND_VOLUME[event], i % 2);
    }
  }

  private playerFrame(index: number): SpriteFrame {
    const ids: HosannaBlasterPlayerFrame[] = ['idle', 'walk1', 'walk2', 'walk3'];
    const offset = HOSANNA_BLASTER_PLAYER_FRAME_OFFSETS[ids[index]];
    return {
      x: offset[0],
      y: offset[1],
      width: HOSANNA_BLASTER_PLAYER_FRAME_WIDTH,
      height: HOSANNA_BLASTER_PLAYER_FRAME_HEIGHT,
    };
  }
}

class HosannaBlasterSetupScene extends Hs2dOverlayScene {
  private menu: Hs2dSceneMenu;
  private selectedSlot = 0;
  private readonly panelX: number;
  private readonly panelY: number;
  private readonly panelWidth = 520;
  private readonly panelHeight = 470;

  constructor(
    private readonly controller: HosannaBlasterGameController,
    private readonly context: GameExampleContext,
  ) {
    super({ pauseBelow: true });
    const screenWidth = context.screenWidth || 1280;
    const screenHeight = context.screenHeight || 720;
    this.panelX = Math.floor((screenWidth - this.panelWidth) / 2);
    this.panelY = Math.floor((screenHeight - this.panelHeight) / 2);
    this.menu = this.createMenu();
  }

  private createMenu(): Hs2dSceneMenu {
    return new Hs2dSceneMenu({
      x: this.panelX + 42,
      y: this.panelY + 26,
      title: 'Blaster Setup',
      items: this.buildItems(),
      itemWidth: 420,
      panel: { x: this.panelX, y: this.panelY, width: this.panelWidth, height: this.panelHeight, color: 0x020617ee },
      footer: 'Left/Right assign controller  OK toggles CPU/Human',
      onSelect: id => this.activate(id),
    });
  }

  override update(_deltaMs: number, inputs: GameInput[]): void {
    for (let i = 0; i < inputs.length; i++) {
      const input = inputs[i];
      if (input.release || input.held) continue;
      if (isHs2dInputButton(input, 'back') || isHs2dInputButton(input, 'play')) {
        this.game?.popScene();
        return;
      }
      if (isHs2dInputButton(input, 'up')) {
        this.selectedSlot = Math.max(0, this.selectedSlot - 1);
        this.menu = this.createMenu();
        return;
      }
      if (isHs2dInputButton(input, 'down')) {
        this.selectedSlot = Math.min(3, this.selectedSlot + 1);
        this.menu = this.createMenu();
        return;
      }
      if (isHs2dInputButton(input, 'left')) {
        this.adjustController(-1);
        return;
      }
      if (isHs2dInputButton(input, 'right')) {
        this.adjustController(1);
        return;
      }
      if (isHs2dInputButton(input, 'ok')) {
        this.toggleSelected();
        return;
      }
      if (this.menu.handleInput(input)) {
        return;
      }
    }
  }

  override render(screen: GameScreen): void {
    this.menu.draw(screen);
  }

  override getHs2dDebugSnapshot(): unknown {
    return {
      source: 'HosannaBlasterSetupScene',
      selectedSlot: this.selectedSlot,
      playerConfigs: this.controller.getPlayerConfigs(),
      controllerPairing: this.context.controlManager?.getPairingState(),
    };
  }

  private buildItems(): { id: string; text: string }[] {
    const configs = this.controller.getPlayerConfigs();
    const items: { id: string; text: string }[] = [];
    for (let i = 0; i < configs.length; i++) {
      const config = configs[i];
      const prefix = i === this.selectedSlot ? '> ' : '  ';
      const controllerText = config.control === 'human' ? ' P' + String((config.controllerPlayerIndex ?? i) + 1) : '';
      items.push({
        id: 'slot-' + String(i),
        text: prefix + 'Slot ' + String(i + 1) + '  ' + config.control.toUpperCase() + controllerText,
      });
    }
    items.push({ id: 'done', text: 'Done' });
    return items;
  }

  private activate(id: string): void {
    if (id === 'done') {
      this.game?.popScene();
      return;
    }
    if (id.indexOf('slot-') === 0) {
      const slot = parseInt(id.substring(5), 10) || 0;
      this.selectedSlot = slot;
      this.toggleSelected();
    }
  }

  private toggleSelected(): void {
    const configs = this.controller.getPlayerConfigs();
    const config = configs[this.selectedSlot];
    if (!config) return;
    this.controller.setPlayerConfig(this.selectedSlot, {
      ...config,
      control: config.control === 'human' ? 'cpu' : 'human',
      label: config.control === 'human' ? 'CPU ' + String(this.selectedSlot + 1) : 'P' + String(this.selectedSlot + 1),
    });
    this.menu = this.createMenu();
  }

  private adjustController(delta: number): void {
    const configs = this.controller.getPlayerConfigs();
    const config = configs[this.selectedSlot];
    if (!config || config.control !== 'human') return;
    const current = config.controllerPlayerIndex ?? this.selectedSlot;
    let nextIndex = current + delta;
    if (nextIndex < 0) nextIndex = 3;
    if (nextIndex > 3) nextIndex = 0;
    this.controller.setPlayerConfig(this.selectedSlot, { ...config, controllerPlayerIndex: nextIndex });
    this.menu = this.createMenu();
  }
}

function createBitmapSurface(width: number, height: number, alphaEnabled: boolean): SceneRenderSurface {
  return CreateObject<SceneRenderSurface>('roBitmap', { width, height, AlphaEnable: alphaEnabled } as unknown as string);
}

/**
 * Pause-menu item that opens the Blaster setup overlay. A real interface-class
 * with an `activate` method (not an arrow-valued field), per the Roku covenant
 * — the shell calls `item.activate(game)` directly.
 */
class BlasterSetupPauseItem implements GameShellPauseItem {
  readonly id = 'blaster-setup';
  readonly text = 'Blaster Setup';

  constructor(private readonly controller: HosannaBlasterGameController) {}

  activate(game: Hs2dGame): void {
    this.controller.openSetupScene(game);
  }
}
