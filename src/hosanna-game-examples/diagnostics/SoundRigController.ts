/* eslint-disable @hosanna-eslint/no-large-numeric-literals */
import { Hs2dCachedTextRenderer } from '@hs-src/hosanna-game/core/Hs2dCachedTextRenderer';
import { Hs2dWorld, type Hs2dTileLayer, type Hs2dWorldUpdateOptions } from '@hs-src/hosanna-game/hosanna2d';
import { createGameFont } from '@hs-src/hosanna-game/core/GameFont';
import { GameInput } from '@hs-src/hosanna-game/core/GameInput';
import type { Hs2dFloatingTextSystem } from '@hs-src/hosanna-game/core';
import type { GameBitmapSource, GameController, GameRegionSource, GameScreen } from '@hs-src/hosanna-game/core/types';
import { Button, GameUiFocusManager, GameUiNode, GameUiStyleResolver, HGroup, Hs2dMenuLayer, Label, VGroup } from '@hs-src/hosanna-game/ui';
import { colorToRgba } from '@hs-src/hosanna-game/ui/color';
import type { GameExampleContext } from '../types';

const BACKGROUND_KEY = 'audio.background';
const SFX_KEYS = [
  'audio.sfx1',
  'audio.sfx2',
  'audio.sfx3',
  'audio.sfx4',
  'audio.sfx5',
  'audio.sfx6',
  'audio.sfx7',
  'audio.sfx8',
  'audio.sfx9',
  'audio.sfx10',
];

type StressRate = 'low' | 'medium' | 'high';
type StressPhase = 'idle' | 'active' | 'silence';

interface StressLabel {
  x: number;
  y: number;
  text: string;
  color: number;
  vy: number;
  ageMs: number;
  lifetimeMs: number;
  active: boolean;
}

interface StressSound {
  ageMs: number;
  lifetimeMs: number;
  active: boolean;
}

type SoundRigSurface = GameBitmapSource & {
  Clear(color?: number): void;
  DrawObject(x: number, y: number, source: unknown): boolean;
  DrawScaledObject(x: number, y: number, scaleX: number, scaleY: number, source: unknown): boolean;
  DrawRotatedObject(x: number, y: number, angle: number, source: unknown): boolean;
  DrawText(text: string, x: number, y: number, color: number, font: unknown): boolean;
  DrawRect(x: number, y: number, width: number, height: number, color: number): boolean;
};

export interface SoundStressSnapshot {
  phase: StressPhase;
  rate: StressRate;
  fps: number;
  maxStreams: number;
  managerActiveSfx: number;
  managerMaxSfx: number;
  activeSounds: number;
  activeLabels: number;
  triggersThisSecond: number;
  labelBounds: {
    left: number;
    top: number;
    right: number;
    bottom: number;
  };
}

const CONTROL_X = 78;
const CONTROL_Y = 230;
const CONTROL_W = 540;
const VISUAL_X = 690;
const VISUAL_Y = 82;
const VISUAL_W = 520;
const MAP_H = 280;
const TILE_SIZE = 40;
const TILE_COLUMNS = 24;
const TILE_ROWS = 8;
const TILE_WORLD_W = TILE_COLUMNS * TILE_SIZE;
const TILE_WORLD_H = TILE_ROWS * TILE_SIZE;
const TILE_LAYER_ID = 'sound-rig-hs2d-tile-layer';
const LABEL_Y = 418;
const LABEL_H = 210;
const STRESS_ACTIVE_MS = 3200;
const STRESS_SILENCE_MS = 1000;
const STRESS_SOUND_LIFETIME_MS = 700;
const STRESS_LABEL_LIFETIME_MS = 920;
const STRESS_LABEL_MAX = 80;
const STRESS_LABEL_TARGET = 16;
const STRESS_SOUND_MAX = 96;
const STRESS_LABEL_TEXTS = ['+100', '+500', 'GOOD', 'KEEP GOING', 'COMBO x4'];
const STRESS_LABEL_COLORS = [0xfef08aff, 0x67e8f9ff, 0x55ff99ff, 0xfca5a5ff, 0xc4b5fdff];
const STRESS_AUDIO_INTERVALS_MS: Record<StressRate, number> = {
  low: 360,
  medium: 180,
  high: 80,
};
const STRESS_RATES: StressRate[] = ['low', 'medium', 'high'];
const STRESS_SOUND_KEYS = [
  'audio.sfx1',
  'audio.sfx2',
  'audio.sfx3',
  'audio.sfx4',
  'audio.sfx5',
];
const STRESS_AUDIO_STREAMS = 8;
const OFFSCREEN = -1000;

export class SoundRigController implements GameController {
  private readonly styles = new GameUiStyleResolver(this.context.appConfig);
  private readonly focus = new GameUiFocusManager();
  private readonly text = new Hs2dCachedTextRenderer();
  private readonly stressScene: Hs2dWorld;
  private readonly titleFont = createGameFont(38, true);
  private readonly bodyFont = createGameFont(22);
  private readonly smallFont = createGameFont(18);
  private readonly root: VGroup;
  private readonly menuLayer: Hs2dMenuLayer;
  private readonly stressLabels: StressLabel[] = [];
  private readonly stressSounds: StressSound[] = [];
  private readonly stressTextPool: Hs2dFloatingTextSystem;
  private readonly tileKinds = createStressTileKinds();
  private readonly tileRegions: GameRegionSource[] = [];
  private stressTileLayer?: Hs2dTileLayer;
  private hasSceneVisuals = false;
  private tileCameraX = 0;
  private tileDirection = 1;
  // Reused per-frame scene update options (no object literal in the frame loop).
  private readonly tileSceneUpdate: Hs2dWorldUpdateOptions = { x: 0, y: 0, scale: 1, viewportWidth: VISUAL_W, viewportHeight: MAP_H, updateSpriteLayers: false };
  private status = 'Ready';
  // Telemetry HUD line, rebuilt once per second (format-into-field) instead of
  // building a fresh template literal every frame in drawHud.
  private stressTelemetryText = '';
  private stressTelemetryRefreshMs = 0;
  private stressPhase: StressPhase = 'idle';
  private stressRateIndex = 0;
  private stressPhaseElapsedMs = 0;
  private stressAudioElapsedMs = 0;
  private stressSequence = 0;
  private visualLabelSequence = 0;
  private stressFpsElapsedMs = 0;
  private stressFrameCount = 0;
  private stressFps = 0;
  private stressTriggersThisSecond = 0;
  private stressTriggersLastSecond = 0;
  private stressPlayedThisSecond = 0;
  private stressPlayedLastSecond = 0;

  constructor(private readonly context: GameExampleContext) {
    this.stressScene = Hs2dWorld.create({
      viewportWidth: VISUAL_W,
      viewportHeight: MAP_H,
      worldWidth: TILE_WORLD_W,
      worldHeight: TILE_WORLD_H,
      x: this.tileCameraX,
      y: 0,
      clearColor: 0x050816ff,
    });
    this.root = this.buildRoot();
    this.menuLayer = new Hs2dMenuLayer({ root: this.root });
    this.focus.setRoot(this.root);
    this.stressTextPool = this.stressScene.textRenderer.createFloatingTextSystem({
      id: 'sound-rig-text-stress',
      capacity: STRESS_LABEL_MAX,
      font: this.bodyFont,
      cacheKeyPrefix: 'sound-rig-label',
      coordinateSpace: 'screen',
      prewarm: [
        { text: STRESS_LABEL_TEXTS[0], color: STRESS_LABEL_COLORS[0] },
        { text: STRESS_LABEL_TEXTS[1], color: STRESS_LABEL_COLORS[1] },
        { text: STRESS_LABEL_TEXTS[2], color: STRESS_LABEL_COLORS[2] },
        { text: STRESS_LABEL_TEXTS[3], color: STRESS_LABEL_COLORS[3] },
        { text: STRESS_LABEL_TEXTS[4], color: STRESS_LABEL_COLORS[4] },
      ],
    });
    this.fillVisualStressLabels();
    // Seed the telemetry line so the first drawHud renders real values before
    // any update() tick has run (matches the old inline-build behavior).
    this.refreshStressTelemetry(0);
  }

  update(deltaMs: number, inputs: GameInput[]): void {
    for (let i = 0; i < inputs.length; i++) {
      const input = inputs[i];
      if (input.release) {
        continue;
      }
      if (input.isButton('back')) {
        this.context.audioManager.stopMusic();
        this.clearSfx();
        this.stopStressTest();
        this.context.navigateToMenu();
        return;
      }
      if (input.isButton('play')) {
        this.toggleStressTest();
        continue;
      }
      if (input.isButton('fastForward')) {
        this.cycleStressRate(1);
        continue;
      }
      if (input.isButton('rewind')) {
        this.cycleStressRate(-1);
        continue;
      }
      const handled = this.focus.handleInput(input);
      if (handled && input.isButton('ok')) {
        this.handleFocusedAction(this.focus.getFocusedNode());
      }
    }
    this.updateStressTest(deltaMs);
  }

  getStressSnapshot(): SoundStressSnapshot {
    return {
      phase: this.stressPhase,
      rate: this.getStressRate(),
      fps: this.stressFps,
      maxStreams: this.getStressMaxStreams(),
      managerActiveSfx: this.context.audioManager.getPlaybackSnapshot().activeSfx,
      managerMaxSfx: this.context.audioManager.getPlaybackSnapshot().maxSfx,
      activeSounds: this.getActiveStressSoundCount(),
      activeLabels: this.getActiveStressLabelCount(),
      triggersThisSecond: this.getStressTriggersDisplay(),
      labelBounds: this.getStressLabelBounds(),
    };
  }

  render(screen: GameScreen): void {
    this.ensureSceneVisuals();
    this.stressScene.render(screen);
    this.stressFrameCount++;
  }

  drawHud(screen: GameScreen): void {
    this.drawControls(screen);
    this.drawStressLabels(screen);
  }

  private buildRoot(): VGroup {
    const uiContext = { styles: this.styles };
    const sfxRowA: GameUiNode[] = [];
    const sfxRowB: GameUiNode[] = [];
    const sfxRowC: GameUiNode[] = [];
    for (let i = 0; i < SFX_KEYS.length; i++) {
      const targetRow = i < 4 ? sfxRowA : i < 8 ? sfxRowB : sfxRowC;
      targetRow.push(new Button({
        id: `sfx:${i}`,
        text: `SFX ${i + 1}`,
        styleKey: 'game.menu.Button.default',
        width: 118,
        height: 44,
        fontSize: 17,
      }, uiContext));
    }

    const root = new VGroup({
      x: CONTROL_X,
      y: CONTROL_Y,
      spacing: 10,
      children: [
        new Label({
          text: 'Shooter sound stress',
          styleKey: 'game.ui.Label.body',
          width: CONTROL_W,
          height: 30,
          fontSize: 23,
        }, uiContext),
        new HGroup({
          spacing: 14,
          children: [
            new Button({ id: 'stress:toggle', text: 'Start / Stop', styleKey: 'game.menu.Button.default', width: 190, height: 46, fontSize: 18 }, uiContext),
            new Button({ id: 'stress:rate', text: 'Rate', styleKey: 'game.menu.Button.default', width: 136, height: 46, fontSize: 18 }, uiContext),
          ],
        }, uiContext),
        new Label({
          text: 'Background audio',
          styleKey: 'game.ui.Label.body',
          width: CONTROL_W,
          height: 30,
          fontSize: 23,
        }, uiContext),
        new HGroup({
          spacing: 14,
          children: [
            new Button({ id: 'background:play', text: 'Play', styleKey: 'game.menu.Button.default', width: 130, height: 46, fontSize: 18 }, uiContext),
            new Button({ id: 'background:pause', text: 'Pause', styleKey: 'game.menu.Button.default', width: 130, height: 46, fontSize: 18 }, uiContext),
            new Button({ id: 'background:restart', text: 'Restart', styleKey: 'game.menu.Button.default', width: 150, height: 46, fontSize: 18 }, uiContext),
          ],
        }, uiContext),
        new Label({
          text: 'Sound effects',
          styleKey: 'game.ui.Label.body',
          width: CONTROL_W,
          height: 30,
          fontSize: 23,
        }, uiContext),
        new HGroup({ spacing: 12, children: sfxRowA }, uiContext),
        new HGroup({ spacing: 12, children: sfxRowB }, uiContext),
        new HGroup({ spacing: 12, children: sfxRowC }, uiContext),
        new Button({ id: 'sfx:clear', text: 'Clear SFX', styleKey: 'game.menu.Button.default', width: 184, height: 46, fontSize: 18 }, uiContext),
      ],
    }, uiContext);
    root.measure();
    root.layout();
    return root;
  }

  private handleFocusedAction(focused?: GameUiNode): void {
    const id = focused && focused.id ? focused.id : '';
    if (id === 'background:play') {
      this.playBackground();
      return;
    }
    if (id === 'background:pause') {
      this.pauseBackground();
      return;
    }
    if (id === 'background:restart') {
      this.restartBackground();
      return;
    }
    if (id === 'sfx:clear') {
      this.clearSfx();
      this.setStatus('SFX cleared');
      return;
    }
    if (id === 'stress:toggle') {
      this.toggleStressTest();
      return;
    }
    if (id === 'stress:rate') {
      this.cycleStressRate(1);
      return;
    }
    if (id.startsWith('sfx:')) {
      const index = this.findSfxIndex(id);
      if (index >= 0) {
        this.playSfx(index);
      }
    }
  }

  private playBackground(): void {
    const didPlay = this.context.audioManager.playMusic(BACKGROUND_KEY, 0.28);
    this.setStatus(didPlay ? 'Background playing' : 'Background unavailable');
  }

  private pauseBackground(): void {
    const didPause = this.context.audioManager.pauseMusic();
    this.setStatus(didPause ? 'Background paused' : 'Pause unavailable for this audio resource');
  }

  private restartBackground(): void {
    this.context.audioManager.stopMusic();
    const didPlay = this.context.audioManager.playMusic(BACKGROUND_KEY, 0.28);
    this.setStatus(didPlay ? 'Background restarted' : 'Background unavailable');
  }

  private playSfx(index: number): void {
    const key = SFX_KEYS[index];
    const didPlay = key ? this.context.audioManager.playSfx(key, 0.75, index % 2) : false;
    this.setStatus(didPlay ? `Played SFX ${index + 1}` : `SFX ${index + 1} unavailable`);
  }

  private clearSfx(): void {
    for (let i = 0; i < SFX_KEYS.length; i++) {
      this.context.audioManager.stopSfx(SFX_KEYS[i]);
    }
    this.stopStressSounds();
  }

  private toggleStressTest(): void {
    if (this.stressPhase === 'idle') {
      this.startStressTest();
      return;
    }
    this.stopStressTest();
  }

  private startStressTest(): void {
    this.stressPhase = 'active';
    this.stressPhaseElapsedMs = 0;
    this.stressAudioElapsedMs = 0;
    this.stressTriggersThisSecond = 0;
    this.stressTriggersLastSecond = 0;
    this.stressPlayedThisSecond = 0;
    this.stressPlayedLastSecond = 0;
    this.setStatus('Shooter sound stress running');
  }

  private stopStressTest(): void {
    this.stressPhase = 'idle';
    this.stressPhaseElapsedMs = 0;
    this.stressAudioElapsedMs = 0;
    this.stressTriggersThisSecond = 0;
    this.stressTriggersLastSecond = 0;
    this.stressPlayedThisSecond = 0;
    this.stressPlayedLastSecond = 0;
    this.stopStressSounds();
    this.clearStressLabels();
    this.setStatus('Shooter sound stress stopped');
  }

  private cycleStressRate(direction: number): void {
    this.stressRateIndex += direction;
    if (this.stressRateIndex < 0) {
      this.stressRateIndex = STRESS_RATES.length - 1;
    } else if (this.stressRateIndex >= STRESS_RATES.length) {
      this.stressRateIndex = 0;
    }
    this.setStatus(`Shooter sound stress rate ${this.getStressRate()}`);
  }

  private updateStressTest(deltaMs: number): void {
    this.updateTileCamera(deltaMs);
    this.updateStressFps(deltaMs);
    this.updateStressSounds(deltaMs);
    this.updateStressLabels(deltaMs);
    this.stressTextPool.update(deltaMs);
    this.updateVisualStressLabels(deltaMs);
    this.refreshStressTelemetry(deltaMs);
    if (this.stressPhase === 'idle') {
      return;
    }

    this.stressPhaseElapsedMs += deltaMs;
    if (this.stressPhase === 'silence') {
      if (this.stressPhaseElapsedMs >= STRESS_SILENCE_MS) {
        this.stressPhase = 'active';
        this.stressPhaseElapsedMs = 0;
        this.stressAudioElapsedMs = 0;
        this.setStatus('Shooter sound stress running');
      }
      return;
    }

    this.stressAudioElapsedMs += deltaMs;
    const audioIntervalMs = this.getStressAudioIntervalMs();
    while (this.stressAudioElapsedMs >= audioIntervalMs) {
      this.stressAudioElapsedMs -= audioIntervalMs;
      this.playStressSound();
    }
    if (this.stressPhaseElapsedMs >= STRESS_ACTIVE_MS) {
      this.stressPhase = 'silence';
      this.stressPhaseElapsedMs = 0;
      this.stressAudioElapsedMs = 0;
      this.stopStressSounds();
      this.setStatus('Shooter sound stress silence');
    }
  }

  private updateStressFps(deltaMs: number): void {
    this.stressFpsElapsedMs += deltaMs;
    if (this.stressFpsElapsedMs < 1000) return;
    this.stressFps = Math.floor(this.stressFrameCount * 1000 / this.stressFpsElapsedMs);
    this.stressFrameCount = 0;
    this.stressFpsElapsedMs = 0;
    this.stressTriggersLastSecond = this.stressTriggersThisSecond;
    this.stressTriggersThisSecond = 0;
    this.stressPlayedLastSecond = this.stressPlayedThisSecond;
    this.stressPlayedThisSecond = 0;
  }

  private playStressSound(): void {
    const key = STRESS_SOUND_KEYS[this.stressSequence % STRESS_SOUND_KEYS.length];
    const streamIndex = this.stressSequence % STRESS_AUDIO_STREAMS;
    const volume = this.stressSequence % 3 === 0 ? 0.48 : 0.32;
    const didPlay = this.context.audioManager.playSfx(key, volume, streamIndex);
    this.stressTriggersThisSecond++;
    if (didPlay) {
      this.stressPlayedThisSecond++;
      this.trackStressSound();
    }
    this.stressSequence++;
  }

  private trackStressSound(): void {
    for (let i = 0; i < this.stressSounds.length; i++) {
      const sound = this.stressSounds[i];
      if (!sound.active) {
        sound.ageMs = 0;
        sound.lifetimeMs = STRESS_SOUND_LIFETIME_MS;
        sound.active = true;
        return;
      }
    }
    if (this.stressSounds.length < STRESS_SOUND_MAX) {
      this.stressSounds.push({ ageMs: 0, lifetimeMs: STRESS_SOUND_LIFETIME_MS, active: true });
    }
  }

  private updateStressSounds(deltaMs: number): void {
    for (let i = 0; i < this.stressSounds.length; i++) {
      const sound = this.stressSounds[i];
      if (!sound.active) continue;
      sound.ageMs += deltaMs;
      if (sound.ageMs >= sound.lifetimeMs) {
        sound.active = false;
      }
    }
  }

  private stopStressSounds(): void {
    for (let i = 0; i < STRESS_SOUND_KEYS.length; i++) {
      this.context.audioManager.stopSfx(STRESS_SOUND_KEYS[i]);
    }
    for (let i = 0; i < this.stressSounds.length; i++) {
      this.stressSounds[i].active = false;
    }
  }

  private emitStressLabel(): void {
    const seq = this.visualLabelSequence;
    const text = STRESS_LABEL_TEXTS[seq % STRESS_LABEL_TEXTS.length];
    const color = STRESS_LABEL_COLORS[seq % STRESS_LABEL_COLORS.length];
    const xRange = Math.max(1, VISUAL_W - 120);
    const x = VISUAL_X + 30 + ((seq * 149) % xRange);
    const y = LABEL_Y + 28 + ((seq * 53) % Math.max(1, LABEL_H - 72));
    const vy = -70 - (seq % 4) * 18;
    this.stressTextPool.emitText({
      text,
      x,
      y,
      color,
      velocityY: vy,
      lifetimeMs: STRESS_LABEL_LIFETIME_MS + (seq % 4) * 160,
    });
    const label: StressLabel = {
      x,
      y,
      text,
      color,
      vy,
      ageMs: 0,
      lifetimeMs: STRESS_LABEL_LIFETIME_MS,
      active: true,
    };
    if (this.stressLabels.length < STRESS_LABEL_MAX) {
      this.stressLabels.push(label);
      this.visualLabelSequence++;
      return;
    }
    const index = seq % STRESS_LABEL_MAX;
    this.stressLabels[index] = label;
    this.visualLabelSequence++;
  }

  private updateStressLabels(deltaMs: number): void {
    for (let i = 0; i < this.stressLabels.length; i++) {
      const label = this.stressLabels[i];
      if (!label.active) continue;
      label.ageMs += deltaMs;
      if (label.ageMs >= label.lifetimeMs) {
        label.active = false;
        continue;
      }
      label.y += label.vy * deltaMs / 1000;
    }
  }

  private clearStressLabels(): void {
    for (let i = 0; i < this.stressLabels.length; i++) {
      const label = this.stressLabels[i];
      label.active = false;
    }
    this.stressTextPool.clearAllText();
  }

  private fillVisualStressLabels(): void {
    while (this.getActiveStressLabelCount() < STRESS_LABEL_TARGET) {
      this.emitStressLabel();
    }
  }

  private updateVisualStressLabels(_deltaMs: number): void {
    if (this.getActiveStressLabelCount() >= STRESS_LABEL_TARGET) {
      return;
    }
    while (this.getActiveStressLabelCount() < STRESS_LABEL_TARGET) {
      this.emitStressLabel();
    }
  }

  private drawStressLabels(screen: GameScreen): void {
    this.stressTextPool.draw(screen);
  }

  private refreshStressTelemetry(deltaMs: number): void {
    this.stressTelemetryRefreshMs += deltaMs;
    if (this.stressTelemetryText !== '' && this.stressTelemetryRefreshMs < 1000) {
      return;
    }
    this.stressTelemetryRefreshMs = 0;
    const playback = this.context.audioManager.getPlaybackSnapshot();
    this.stressTelemetryText = `stress ${this.stressPhase}  rate ${this.getStressRate()}  fps ${this.stressFps}  playing ${playback.activeSfx}/${playback.maxSfx}  streams ${this.getStressMaxStreams()}  labels ${this.formatTwoDigits(this.getActiveStressLabelCount())}  req/s ${this.getStressTriggersDisplay()}  play/s ${this.getStressPlayedDisplay()}  sounds ${this.getActiveStressSoundCount()}`;
  }

  private drawStressTelemetry(screen: GameScreen): void {
    this.text.draw(screen, 'sound-rig-stress-telemetry', this.stressTelemetryText, CONTROL_X, 214, colorToRgba('#fef08a'), this.smallFont);
  }

  private getStressMaxStreams(): number {
    let maxStreams = 0;
    for (let i = 0; i < STRESS_SOUND_KEYS.length; i++) {
      const streams = this.context.audioManager.getSfxMaxStreams(STRESS_SOUND_KEYS[i]);
      if (streams > maxStreams) {
        maxStreams = streams;
      }
    }
    return maxStreams;
  }

  private getStressRate(): StressRate {
    return STRESS_RATES[this.stressRateIndex];
  }

  private getStressAudioIntervalMs(): number {
    return STRESS_AUDIO_INTERVALS_MS[this.getStressRate()];
  }

  private getActiveStressSoundCount(): number {
    let count = 0;
    for (let i = 0; i < this.stressSounds.length; i++) {
      if (this.stressSounds[i].active) count++;
    }
    return count;
  }

  private getActiveStressLabelCount(): number {
    return this.stressTextPool.getActiveCount();
  }

  private getStressLabelBounds(): SoundStressSnapshot['labelBounds'] {
    let left = 999999;
    let top = 999999;
    let right = 0;
    let bottom = 0;
    let hasActive = false;
    for (let i = 0; i < this.stressLabels.length; i++) {
      const label = this.stressLabels[i];
      if (!label.active) continue;
      hasActive = true;
      if (label.x < left) left = label.x;
      if (label.y < top) top = label.y;
      if (label.x + 130 > right) right = label.x + 130;
      if (label.y + 34 > bottom) bottom = label.y + 34;
    }
    if (!hasActive) {
      return { left: 0, top: 0, right: 0, bottom: 0 };
    }
    return { left, top, right, bottom };
  }

  private formatTwoDigits(value: number): string {
    if (value < 10) {
      return `0${value}`;
    }
    return `${value}`;
  }

  private getStressTriggersDisplay(): number {
    return this.stressTriggersLastSecond > 0 ? this.stressTriggersLastSecond : this.stressTriggersThisSecond;
  }

  private getStressPlayedDisplay(): number {
    return this.stressPlayedLastSecond > 0 ? this.stressPlayedLastSecond : this.stressPlayedThisSecond;
  }

  private setStatus(status: string): void {
    if (this.status === status) {
      return;
    }
    this.status = status;
  }

  private drawControls(screen: GameScreen): void {
    screen.DrawRect(66, 66, 4, 540, colorToRgba('#38bdf8'));
    screen.DrawRect(78, 152, 492, 2, colorToRgba('#334155'));
    this.text.draw(screen, 'sound-rig-title', 'Audio Rig', CONTROL_X, 88, colorToRgba('#f8fafc'), this.titleFont);
    this.text.draw(screen, 'sound-rig-status', this.status, CONTROL_X, 184, colorToRgba('#a7f3d0'), this.bodyFont);
    this.drawStressTelemetry(screen);
    this.menuLayer.draw(screen, this.focus.getFocusedNode());
  }

  private createSurface(width: number, height: number, alphaEnable: boolean): SoundRigSurface | undefined {
    return CreateObject<SoundRigSurface>('roBitmap', {
      width,
      height,
      AlphaEnable: alphaEnable,
    } as unknown as string);
  }

  private ensureSceneVisuals(): void {
    if (this.hasSceneVisuals) {
      return;
    }
    this.createTileRegions();
    this.stressScene.addHs2dSpriteLayer({
      id: TILE_LAYER_ID,
      width: VISUAL_W,
      height: MAP_H,
      clearColor: 0x020617ff,
      drawX: VISUAL_X,
      drawY: VISUAL_Y,
      zoomScaleRatio: 0,
      minScale: 1,
      maxScale: 1,
      cullPadding: TILE_SIZE,
      offscreenX: OFFSCREEN,
      offscreenY: OFFSCREEN,
    });
    this.stressTileLayer = this.stressScene.addTileLayer({
      id: TILE_LAYER_ID,
      mode: 'auto',
      layer: TILE_LAYER_ID,
      tileWidth: TILE_SIZE,
      tileHeight: TILE_SIZE,
      worldColumns: TILE_COLUMNS,
      worldRows: TILE_ROWS,
      tileKinds: this.tileKinds,
      regions: this.tileRegions,
      poolPadding: 2,
      zIndex: 0,
      offscreenX: OFFSCREEN,
      offscreenY: OFFSCREEN,
    });
    this.stressScene.addHud(this);
    this.updateTileScene();
    this.hasSceneVisuals = true;
  }

  private createTileRegions(): void {
    if (this.tileRegions.length > 0) {
      return;
    }
    const atlas = this.createSurface(TILE_SIZE * 4, TILE_SIZE, false);
    if (!atlas) {
      return;
    }
    atlas.Clear(0x020617ff);
    const colors = [0x38bdf8ff, 0xf97316ff, 0x22c55eff, 0xa855f7ff];
    for (let i = 0; i < colors.length; i++) {
      atlas.DrawRect(i * TILE_SIZE, 0, TILE_SIZE, TILE_SIZE, colors[i]);
      atlas.DrawRect(i * TILE_SIZE + 4, 4, TILE_SIZE - 8, TILE_SIZE - 8, 0x111827ff);
    }
    for (let i = 0; i < colors.length; i++) {
      // @ts-expect-error - Roku accepts roRegion bitmap region args, but the shared global overload is narrower.
      this.tileRegions.push(CreateObject<GameRegionSource>('roRegion', atlas, i * TILE_SIZE, 0, TILE_SIZE, TILE_SIZE));
    }
  }

  private updateTileCamera(deltaMs: number): void {
    this.tileCameraX += this.tileDirection * deltaMs * 0.07;
    const maxX = TILE_WORLD_W - VISUAL_W;
    if (this.tileCameraX >= maxX) {
      this.tileCameraX = maxX;
      this.tileDirection = -1;
    } else if (this.tileCameraX <= 0) {
      this.tileCameraX = 0;
      this.tileDirection = 1;
    }
    this.updateTileScene();
  }

  private updateTileScene(): void {
    this.tileSceneUpdate.x = this.tileCameraX;
    this.stressScene.update(this.tileSceneUpdate);
  }

  private findSfxIndex(id: string): number {
    for (let i = 0; i < SFX_KEYS.length; i++) {
      if (id === `sfx:${i}`) {
        return i;
      }
    }
    return -1;
  }

}

function createStressTileKinds(): number[] {
  const kinds: number[] = [];
  for (let row = 0; row < TILE_ROWS; row++) {
    for (let column = 0; column < TILE_COLUMNS; column++) {
      kinds.push((row + column) % 4);
    }
  }
  return kinds;
}
