/* eslint-disable @hosanna-eslint/no-large-numeric-literals */
import { GameInput } from '@hs-src/hosanna-game/core/GameInput';
import type { GameController, GameScreen } from '@hs-src/hosanna-game/core/types';
import type { Hs2dGame } from '@hs-src/hosanna-game/hosanna2d';
import type { SpriteFrame } from '@hs-src/hosanna-game/sprite/Sprite';
import {
  SwingTennisGame,
  SwingTennisInputState,
  SwingTennisPlayerSnapshot,
  SWING_TENNIS_PARTNER_REACH_FACTOR,
  SWING_TENNIS_PLAYER_REACH,
  SWING_TENNIS_WORLD_HEIGHT,
  SWING_TENNIS_WORLD_WIDTH,
} from './SwingTennisGame';
import { TENNIS_PERFECT_ZONE } from './TennisSwingControl';
import { resolveGameAssetBundleUri } from '../assetBundles';
import { GameDrawHelpers } from '../GameDrawHelpers';
import type { GameShellPauseItem } from '../GameShell';
import { SpriteSheetDrawHelper } from '../SpriteSheetDrawHelper';
import type { GameExampleContext } from '../types';
import { TennisBallRig } from './TennisBallRig';
import { TennisCameraRig } from './TennisCameraRig';
import { TennisCourtView } from './TennisCourtView';
import { TennisImpactParticles } from './TennisImpactParticles';
import { TennisPlayerRig } from './TennisPlayerRig';

const COURT_BACKGROUND = 'pkg:/asset-bundles/swing-tennis/images/tennis-court.png';
const PLAYER_NEAR_SHEET = 'pkg:/asset-bundles/swing-tennis/images/tennis-player-near.png';
const PLAYER_PARTNER_SHEET = 'pkg:/asset-bundles/swing-tennis/images/tennis-player-partner.png';
const PLAYER_FAR_SHEET = 'pkg:/asset-bundles/swing-tennis/images/tennis-player-far.png';
const BALL_SHEET = 'pkg:/asset-bundles/swing-tennis/images/tennis-ball.png';
const ZONE_SHEET = 'pkg:/asset-bundles/swing-tennis/images/tennis-zone.png';

// tennis-zone.png frames (scripts/repack-swing-tennis.mjs): five discs of
// rising opacity — picked by the live swing charge, faint at rest up to ~0.5
// alpha fully charged.
const ZONE_CHARGE_FRAMES: SpriteFrame[] = [
  { x: 0, y: 0, width: 160, height: 160 },
  { x: 160, y: 0, width: 160, height: 160 },
  { x: 320, y: 0, width: 160, height: 160 },
  { x: 480, y: 0, width: 160, height: 160 },
  { x: 640, y: 0, width: 160, height: 160 },
];
/** Ground ellipses are squashed to this y/x ratio for the 2.5D look. */
const ZONE_FLATTEN = 0.42;

/** Floating timing verdict above the hitter. */
const JUDGMENT_SHOW_MS = 900;
const JUDGMENT_RISE = 64;
const JUDGMENT_RGB: Record<string, number> = {
  perfect: 0x4ade80,
  early: 0xfbbf24,
  late: 0xf87171,
};
const JUDGMENT_LABEL: Record<string, string> = {
  perfect: 'PERFECT!',
  early: 'EARLY',
  late: 'LATE',
};
const JUDGMENT_BURST_COUNT: Record<string, number> = {
  perfect: 26,
  early: 12,
  late: 12,
};

export class SwingTennisGameController implements GameController {
  private readonly game = new SwingTennisGame();
  private readonly draw = new GameDrawHelpers();
  private readonly sprites = new SpriteSheetDrawHelper();
  private readonly input: SwingTennisInputState = {
    left: false,
    right: false,
    swing: false,
    lob: false,
    slice: false,
    shotHoldMs: 0,
    swingHeld: false,
    lobHeld: false,
    sliceHeld: false,
    heldShotMs: 0,
    restart: false,
  };
  private okHeld = false;
  private upHeld = false;
  private downHeld = false;
  private okHeldMs = 0;
  private upHeldMs = 0;
  private downHeldMs = 0;
  private latestSnapshot = this.game.getSnapshot();
  private readonly view: TennisCourtView;
  private readonly camera: TennisCameraRig;
  private readonly playerRig: TennisPlayerRig;
  private readonly partnerRig: TennisPlayerRig;
  private readonly opponentARig: TennisPlayerRig;
  private readonly opponentBRig: TennisPlayerRig;
  private readonly ballRig: TennisBallRig;
  private readonly particles = new TennisImpactParticles();
  private lastJudgmentAtMs = 0;
  private readonly courtUri: string;
  private readonly zoneUri: string;

  constructor(private readonly context: GameExampleContext) {
    this.view = new TennisCourtView(this.latestSnapshot.court, SWING_TENNIS_WORLD_WIDTH, SWING_TENNIS_WORLD_HEIGHT);
    this.camera = new TennisCameraRig(context.screenWidth, context.screenHeight, SWING_TENNIS_WORLD_WIDTH, SWING_TENNIS_WORLD_HEIGHT);
    this.courtUri = resolveGameAssetBundleUri(context, 'swing-tennis', 'court.background', COURT_BACKGROUND);
    this.playerRig = new TennisPlayerRig(resolveGameAssetBundleUri(context, 'swing-tennis', 'player.near', PLAYER_NEAR_SHEET));
    this.partnerRig = new TennisPlayerRig(resolveGameAssetBundleUri(context, 'swing-tennis', 'player.partner', PLAYER_PARTNER_SHEET));
    this.opponentARig = new TennisPlayerRig(resolveGameAssetBundleUri(context, 'swing-tennis', 'player.far', PLAYER_FAR_SHEET));
    this.opponentBRig = new TennisPlayerRig(resolveGameAssetBundleUri(context, 'swing-tennis', 'player.far', PLAYER_FAR_SHEET));
    this.ballRig = new TennisBallRig(resolveGameAssetBundleUri(context, 'swing-tennis', 'ball.spritesheet', BALL_SHEET));
    this.zoneUri = resolveGameAssetBundleUri(context, 'swing-tennis', 'zone.spritesheet', ZONE_SHEET);
  }

  /** Shell hook: the pause overlay can restart in place. */
  reset(): void {
    this.game.reset();
  }

  /** Pause-menu entry to flip between 1v1 and 2v2 (restarts the match). */
  getShellPauseItems(): GameShellPauseItem[] {
    const doubles = this.game.getMatchMode() === 'doubles';
    const text = doubles ? 'Switch to Singles (1v1)' : 'Switch to Doubles (2v2)';
    return [new TennisModePauseItem(this, text)];
  }

  /** Pause-item action: flip 1v1 <-> 2v2, which restarts the match. */
  toggleMatchMode(): void {
    this.game.setMatchMode(this.game.getMatchMode() === 'doubles' ? 'singles' : 'doubles');
  }

  update(deltaMs: number, inputs: GameInput[]): void {
    for (const input of inputs) {
      if (input.isButton('back') && !input.release) {
        this.context.navigateToMenu();
        return;
      }
      if (input.isButton('left')) this.input.left = !input.release;
      if (input.isButton('right')) this.input.right = !input.release;
      if (input.isButton('ok')) {
        this.updateShotButton(input, 'ok');
      }
      if (input.isButton('up')) {
        this.updateShotButton(input, 'up');
      }
      if (input.isButton('down')) {
        this.updateShotButton(input, 'down');
      }
      if (input.isButton('play') && !input.release) {
        this.input.restart = true;
      }
    }
    this.advanceShotHolds(deltaMs);
    this.input.swingHeld = this.okHeld;
    this.input.lobHeld = this.upHeld;
    this.input.sliceHeld = this.downHeld;
    this.input.heldShotMs = Math.max(
      this.okHeld ? this.okHeldMs : 0,
      this.upHeld ? this.upHeldMs : 0,
      this.downHeld ? this.downHeldMs : 0,
    );
    this.latestSnapshot = this.game.tick(deltaMs, this.input);
    this.input.swing = false;
    this.input.lob = false;
    this.input.slice = false;
    this.input.shotHoldMs = 0;
    this.input.restart = false;
    this.camera.update(deltaMs, this.latestSnapshot, this.view);
    this.particles.update(deltaMs);
    // A fresh contact verdict sprays quality-colored sparks at the ball.
    const snapshot = this.latestSnapshot;
    if (snapshot.judgment !== 'none' && snapshot.judgmentAtMs !== this.lastJudgmentAtMs) {
      this.lastJudgmentAtMs = snapshot.judgmentAtMs;
      this.particles.burst(
        snapshot.judgmentBallX,
        snapshot.judgmentBallY,
        snapshot.judgmentBallZ,
        JUDGMENT_BURST_COUNT[snapshot.judgment],
        JUDGMENT_RGB[snapshot.judgment],
      );
    }
    this.playerRig.update(deltaMs, this.latestSnapshot.player);
    this.partnerRig.update(deltaMs, this.latestSnapshot.partner);
    this.opponentARig.update(deltaMs, this.latestSnapshot.opponentA);
    this.opponentBRig.update(deltaMs, this.latestSnapshot.opponentB);
  }

  private updateShotButton(input: GameInput, button: 'ok' | 'up' | 'down'): void {
    if (input.release) {
      const heldMs = Math.max(input.heldTimeMs, this.getHeldMs(button));
      if (button === 'ok') {
        this.input.swing = true;
      } else if (button === 'up') {
        this.input.lob = true;
      } else {
        this.input.slice = true;
      }
      this.input.shotHoldMs = heldMs;
      this.setHeld(button, false);
      return;
    }
    this.setHeld(button, true);
    if (input.heldTimeMs > 0) {
      this.setHeldMs(button, input.heldTimeMs);
    }
  }

  private advanceShotHolds(deltaMs: number): void {
    if (this.okHeld) this.okHeldMs += deltaMs;
    if (this.upHeld) this.upHeldMs += deltaMs;
    if (this.downHeld) this.downHeldMs += deltaMs;
  }

  private getHeldMs(button: 'ok' | 'up' | 'down'): number {
    if (button === 'ok') return this.okHeldMs;
    if (button === 'up') return this.upHeldMs;
    return this.downHeldMs;
  }

  private setHeld(button: 'ok' | 'up' | 'down', isHeld: boolean): void {
    if (button === 'ok') {
      const wasHeld = this.okHeld;
      this.okHeld = isHeld;
      if (isHeld && !wasHeld) this.okHeldMs = 0;
    } else if (button === 'up') {
      const wasHeld = this.upHeld;
      this.upHeld = isHeld;
      if (isHeld && !wasHeld) this.upHeldMs = 0;
    } else {
      const wasHeld = this.downHeld;
      this.downHeld = isHeld;
      if (isHeld && !wasHeld) this.downHeldMs = 0;
    }
  }

  private setHeldMs(button: 'ok' | 'up' | 'down', heldMs: number): void {
    if (button === 'ok') {
      this.okHeldMs = heldMs;
    } else if (button === 'up') {
      this.upHeldMs = heldMs;
    } else {
      this.downHeldMs = heldMs;
    }
  }

  render(screen: GameScreen): void {
    const snapshot = this.latestSnapshot;
    const camera = this.camera;
    this.view.drawBackground(screen, this.sprites, this.courtUri, camera);
    this.drawTarget(screen);
    // Ground decals under the near team: the swing's hit zones, glowing with
    // the current power charge.
    this.drawHitZone(screen, snapshot.player, SWING_TENNIS_PLAYER_REACH, snapshot.swingCharge);
    if (snapshot.partner.onCourt) {
      this.drawHitZone(screen, snapshot.partner, SWING_TENNIS_PLAYER_REACH * SWING_TENNIS_PARTNER_REACH_FACTOR, snapshot.swingCharge);
    }
    // Painter's order, back to front: far opponents, net, near team, then the
    // ball on whichever side of the net it currently occupies. Benched
    // athletes (singles mode) skip entirely.
    this.opponentARig.draw(screen, this.sprites, this.view, camera, snapshot.opponentA, snapshot.lastShot);
    if (snapshot.opponentB.onCourt) {
      this.opponentBRig.draw(screen, this.sprites, this.view, camera, snapshot.opponentB, snapshot.lastShot);
    }
    const ballOnFarSide = snapshot.ball.y < this.view.netY;
    if (ballOnFarSide) {
      this.ballRig.draw(screen, this.sprites, this.view, camera, snapshot.ball);
    }
    this.view.drawNet(screen, camera);
    if (snapshot.partner.onCourt) {
      this.partnerRig.draw(screen, this.sprites, this.view, camera, snapshot.partner, snapshot.lastShot);
    }
    this.playerRig.draw(screen, this.sprites, this.view, camera, snapshot.player, snapshot.lastShot);
    if (!ballOnFarSide) {
      this.ballRig.draw(screen, this.sprites, this.view, camera, snapshot.ball);
    }
    this.particles.draw(screen, this.view, camera);
    this.drawShotDirectionIndicator(screen, snapshot.player);
    this.drawJudgment(screen);
    this.drawHud(screen);
  }

  /**
   * 2.5D hit-zone ellipse at the athlete's feet showing the clean-contact
   * zone. Opacity tracks the live power charge: very faint at rest, up to
   * ~0.5 fully charged (five baked alpha steps on the zone sheet).
   */
  private drawHitZone(screen: GameScreen, athlete: SwingTennisPlayerSnapshot, reach: number, charge: number): void {
    const camera = this.camera;
    const zoom = camera.zoom;
    const centerYWorld = athlete.y + athlete.height / 2;
    const depthScale = this.view.scaleAt(centerYWorld);
    const centerX = (this.view.projectX(athlete.x + athlete.width / 2, centerYWorld) - camera.x) * zoom;
    const centerY = (centerYWorld - camera.y) * zoom;
    const discRadius = reach * TENNIS_PERFECT_ZONE * depthScale * zoom;
    const frameIndex = Math.min(ZONE_CHARGE_FRAMES.length - 1, Math.floor(charge * ZONE_CHARGE_FRAMES.length));
    this.sprites.drawFrame(screen, this.zoneUri, ZONE_CHARGE_FRAMES[frameIndex], centerX - discRadius, centerY - discRadius * ZONE_FLATTEN, discRadius * 2, discRadius * 2 * ZONE_FLATTEN);
  }

  /** Floating EARLY/LATE/PERFECT verdict rising off the hitter's head. */
  private drawJudgment(screen: GameScreen): void {
    const snapshot = this.latestSnapshot;
    if (snapshot.judgment === 'none') {
      return;
    }
    const age = snapshot.elapsedMs - snapshot.judgmentAtMs;
    if (age < 0 || age >= JUDGMENT_SHOW_MS) {
      return;
    }
    const progress = age / JUDGMENT_SHOW_MS;
    const camera = this.camera;
    const zoom = camera.zoom;
    const depthScale = this.view.scaleAt(snapshot.judgmentY);
    const x = (this.view.projectX(snapshot.judgmentX, snapshot.judgmentY) - camera.x) * zoom;
    const headOffset = 132 * depthScale * zoom;
    const y = (snapshot.judgmentY - camera.y) * zoom - headOffset - progress * JUDGMENT_RISE * depthScale * zoom;
    const alpha = Math.round(255 * (1 - progress * progress));
    const color = JUDGMENT_RGB[snapshot.judgment] * 256 + alpha;
    const label = JUDGMENT_LABEL[snapshot.judgment];
    // Rough centering: title font runs ~15px per character.
    this.draw.text(screen, label, x - label.length * 7.5, y, color, this.draw.titleFont);
  }

  /** Landing crosshair for the incoming ball, projected onto the court. */
  private drawTarget(screen: GameScreen): void {
    const ball = this.latestSnapshot.ball;
    if (ball.vx === 0 && ball.vy === 0) {
      return;
    }
    const camera = this.camera;
    const zoom = camera.zoom;
    const x = (this.view.projectX(ball.targetX, ball.targetY) - camera.x) * zoom;
    const y = (ball.targetY - camera.y) * zoom;
    const arm = 18 * this.view.scaleAt(ball.targetY) * zoom;
    const thickness = Math.max(2, 3 * zoom);
    this.draw.rect(screen, x - arm, y, arm * 2, thickness, 0xfef08a88);
    this.draw.rect(screen, x, y - arm, thickness, arm * 2, 0xfef08a88);
  }

  private drawShotDirectionIndicator(screen: GameScreen, player: SwingTennisPlayerSnapshot): void {
    const camera = this.camera;
    const zoom = camera.zoom;
    const scale = this.view.scaleAt(player.y + player.height) * zoom;
    const centerX = (this.view.projectX(player.x + player.width / 2, player.y + player.height) - camera.x) * zoom;
    const y = (player.y - camera.y) * zoom - 46 * scale;
    const color = player.shotDirection === 'center' ? 0xffffff99 : 0xfff7adff;
    this.draw.rect(screen, centerX - 22 * scale, y + 8 * scale, 44 * scale, 5 * scale, 0x0f172a77);
    this.draw.rect(screen, centerX - 3 * scale, y, 6 * scale, 21 * scale, color);
    const level = player.shotDirection === 'left3' || player.shotDirection === 'right3'
      ? 3
      : player.shotDirection === 'left2' || player.shotDirection === 'right2'
        ? 2
        : player.shotDirection === 'center'
          ? 0
          : 1;
    if (player.shotDirection.indexOf('left') === 0) {
      for (let i = 0; i < level; i++) {
        this.draw.rect(screen, centerX - (14 + i * 10) * scale, y + 4 * scale, 7 * scale, 13 * scale, color);
      }
    } else if (player.shotDirection.indexOf('right') === 0) {
      for (let i = 0; i < level; i++) {
        this.draw.rect(screen, centerX + (7 + i * 10) * scale, y + 4 * scale, 7 * scale, 13 * scale, color);
      }
    } else {
      this.draw.rect(screen, centerX - 10 * scale, y + 4 * scale, 20 * scale, 13 * scale, color);
    }
    this.draw.rect(screen, centerX - 20 * scale, y + 25 * scale, 40 * scale * player.shotPower, 4 * scale, 0xfef08aff);
  }

  /** HUD stays in screen space so camera moves never disturb it. */
  private drawHud(screen: GameScreen): void {
    const scale = Math.min(this.context.screenWidth / SWING_TENNIS_WORLD_WIDTH, this.context.screenHeight / SWING_TENNIS_WORLD_HEIGHT);
    const snapshot = this.latestSnapshot;
    this.draw.rect(screen, 28 * scale, 68 * scale, 250 * scale, 84 * scale, 0x0f172aaa);
    this.draw.rect(screen, 1002 * scale, 68 * scale, 250 * scale, 84 * scale, 0x0f172aaa);
    this.draw.text(screen, 'Swing Tennis', 44 * scale, 82 * scale, 0xffffffff, this.draw.titleFont);
    this.draw.text(screen, `Games ${snapshot.playerGames}  Point ${snapshot.playerPoint}`, 44 * scale, 124 * scale, 0xdbeafeff);
    this.draw.text(screen, 'Opponents', 1020 * scale, 82 * scale, 0xffffffff, this.draw.titleFont);
    this.draw.text(screen, `Games ${snapshot.opponentGames}  Point ${snapshot.opponentPoint}`, 1020 * scale, 124 * scale, 0xffedd5ff);
    const modeLabel = snapshot.mode === 'singles' ? '1V1' : '2V2';
    this.draw.text(screen, `${modeLabel}  Rally ${snapshot.rally}  Best ${snapshot.streak}  Shot ${snapshot.lastShot}`, 454 * scale, 82 * scale, 0xffffffff, this.draw.hudFont);
    this.draw.text(screen, snapshot.message, 394 * scale, 646 * scale, 0xf8fafcff, this.draw.hudFont);
    this.draw.text(screen, 'HOLD OK/UP/DOWN TO CHARGE - RELEASE ON THE CIRCLE TO SWING  LEFT/RIGHT AIM  PLAY: MENU', 230 * scale, 684 * scale, 0xcbd5e1ff, this.draw.smallFont);
  }
}

/**
 * Pause-menu item for the 1v1/2v2 switch. A real interface-class with an
 * `activate` method (not an arrow-valued field), per the Roku covenant — the
 * shell calls `item.activate(game)` directly.
 */
class TennisModePauseItem implements GameShellPauseItem {
  readonly id = 'tennis-mode';

  constructor(
    private readonly controller: SwingTennisGameController,
    readonly text: string,
  ) {}

  activate(game: Hs2dGame): void {
    this.controller.toggleMatchMode();
    game.popScene();
  }
}
