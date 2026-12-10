/* eslint-disable @hosanna-eslint/no-large-numeric-literals */
import { Hs2dWorld } from '@hs-src/hosanna-game/hosanna2d';
import { createGameFont } from '@hs-src/hosanna-game/core/GameFont';
import { GameInput } from '@hs-src/hosanna-game/core/GameInput';
import type { Hs2dTextRenderer, Hs2dTextRendererStats, Hs2dTextSprite } from '@hs-src/hosanna-game/core';
import type { GameController, GameScreen } from '@hs-src/hosanna-game/core/types';
import { CompositorSurfaceLayer } from '@hs-src/hosanna-game/scene';
import type { GameExampleContext } from '../types';

interface FeedbackLabel {
  sprite: Hs2dTextSprite;
  x: number;
  y: number;
  vy: number;
  ageMs: number;
  lifetimeMs: number;
  active: boolean;
}

const MAX_LABELS = 80;
const DEFAULT_LABEL_TARGET = 40;
const LABEL_TEXTS = ['+100', '+500', 'GOOD', 'KEEP GOING', 'COMBO x4'];
const LABEL_COLORS = [0xfef08aff, 0x67e8f9ff, 0x55ff99ff, 0xfca5a5ff, 0xc4b5fdff];

export class TextRigController implements GameController {
  private readonly titleFont = createGameFont(34, true);
  private readonly bodyFont = createGameFont(21);
  private readonly smallFont = createGameFont(17);
  private readonly scene: Hs2dWorld;
  private readonly labels: FeedbackLabel[] = [];
  private statsText = 'direct 0  bitmap 0  hits 0  redraws 0';
  private fpsText = 'fps 0';
  private frameCount = 0;
  private fpsElapsedMs = 0;
  private emitMs = 0;
  private sequence = 0;
  private labelTarget = DEFAULT_LABEL_TARGET;
  private isAutoSpawnEnabled = true;
  // Controls HUD line, rebuilt only when auto-spawn or the label target changes
  // (both on button press), never per frame in drawHud.
  private controlsText = '';
  private controlsAutoSpawn = true;
  private controlsLabelTarget = -1;

  constructor(private readonly context: GameExampleContext) {
    this.scene = Hs2dWorld.create({
      viewportWidth: context.screenWidth,
      viewportHeight: context.screenHeight,
      worldWidth: context.screenWidth,
      worldHeight: context.screenHeight,
      clearColor: 0x07111fff,
    });
    this.scene.addSceneLayer(new TextRigStaticPanelLayer(this.scene.textRenderer));
    this.scene.addHud(this);
  }

  update(deltaMs: number, inputs: GameInput[]): void {
    for (let i = 0; i < inputs.length; i++) {
      const input = inputs[i];
      if (input.release) continue;
      if (input.isButton('back')) {
        this.context.navigateToMenu();
        return;
      }
      if (input.isButton('ok')) {
        this.emitBurst(8);
      } else if (input.isButton('play')) {
        this.isAutoSpawnEnabled = !this.isAutoSpawnEnabled;
      } else if (input.isButton('fastForward')) {
        this.labelTarget = Math.min(MAX_LABELS, this.labelTarget + 10);
      } else if (input.isButton('rewind')) {
        this.labelTarget = Math.max(10, this.labelTarget - 10);
      }
    }
    this.refreshControlsText();
    this.updateLabels(deltaMs);
    if (this.isAutoSpawnEnabled) {
      this.emitMs += deltaMs;
      while (this.emitMs >= 160 && this.getActiveLabelCount() < this.labelTarget) {
        this.emitMs -= 160;
        this.emitLabel();
      }
    }
    this.updateStats(deltaMs);
  }

  private refreshControlsText(): void {
    if (this.controlsText !== '' && this.controlsAutoSpawn === this.isAutoSpawnEnabled && this.controlsLabelTarget === this.labelTarget) {
      return;
    }
    this.controlsAutoSpawn = this.isAutoSpawnEnabled;
    this.controlsLabelTarget = this.labelTarget;
    this.controlsText = `OK burst  Play auto ${this.isAutoSpawnEnabled ? 'on' : 'off'}  FF/RW labels ${this.labelTarget}`;
  }

  render(screen: GameScreen): void {
    this.scene.render(screen);
    this.frameCount++;
  }

  drawHud(screen: GameScreen): void {
    const text = this.scene.textRenderer;
    screen.DrawRect(44, 38, this.context.screenWidth - 88, this.context.screenHeight - 76, 0x0f172aff);
    text.drawText(screen, { text: 'Text Rig', x: 78, y: 84, color: 0xffffffff, font: this.titleFont });
    text.drawText(screen, { text: this.fpsText, x: 78, y: 126, color: 0x55ff99ff, font: this.bodyFont });
    text.drawText(screen, { text: this.statsText, x: 78, y: 158, color: 0xfef08aff, font: this.smallFont });
    text.drawText(screen, {
      text: this.controlsText,
      x: 78,
      y: this.context.screenHeight - 72,
      color: 0xcbd5e1ff,
      font: this.smallFont,
    });
    this.drawRepeatedBitmapSamples(screen);
    this.drawLabels(screen);
  }

  private drawRepeatedBitmapSamples(screen: GameScreen): void {
    const text = this.scene.textRenderer;
    const labels = ['+100', '+500', 'GOOD', 'KEEP GOING', '+100', '+500', 'GOOD'];
    for (let i = 0; i < labels.length; i++) {
      const label = labels[i];
      const color = LABEL_COLORS[i % LABEL_COLORS.length];
      text.drawBitmapText(screen, {
        cacheKey: `sample:${label}:${color}`,
        text: label,
        x: 78 + i * 142,
        y: 220,
        color,
        font: this.bodyFont,
      });
    }
  }

  private drawLabels(screen: GameScreen): void {
    for (let i = 0; i < this.labels.length; i++) {
      const label = this.labels[i];
      if (!label.active) continue;
      label.sprite.draw(screen);
    }
  }

  private updateLabels(deltaMs: number): void {
    for (let i = 0; i < this.labels.length; i++) {
      const label = this.labels[i];
      if (!label.active) continue;
      label.ageMs += deltaMs;
      if (label.ageMs >= label.lifetimeMs) {
        label.active = false;
        label.sprite.setVisible(false);
        continue;
      }
      label.y += label.vy * deltaMs / 1000;
      label.sprite.setPosition(label.x, label.y);
    }
  }

  private emitBurst(count: number): void {
    for (let i = 0; i < count; i++) {
      this.emitLabel();
    }
  }

  private emitLabel(): void {
    const seq = this.sequence;
    this.sequence++;
    const text = LABEL_TEXTS[seq % LABEL_TEXTS.length];
    const color = LABEL_COLORS[seq % LABEL_COLORS.length];
    const xRange = Math.max(240, this.context.screenWidth - 360);
    const x = 140 + ((seq * 137) % xRange);
    const y = this.context.screenHeight - 130 - ((seq * 47) % 240);
    const label: FeedbackLabel = {
      sprite: this.scene.textRenderer.createSpriteText({
        cacheKey: `sprite:${text}:${color}`,
        text,
        x,
        y,
        color,
        font: this.bodyFont,
      }),
      x,
      y,
      vy: -64 - (seq % 5) * 14,
      ageMs: 0,
      lifetimeMs: 900 + (seq % 4) * 160,
      active: true,
    };
    if (this.labels.length < MAX_LABELS) {
      this.labels.push(label);
      return;
    }
    this.labels[seq % MAX_LABELS].sprite.dispose();
    this.labels[seq % MAX_LABELS] = label;
  }

  private updateStats(deltaMs: number): void {
    this.fpsElapsedMs += deltaMs;
    if (this.fpsElapsedMs < 1000) return;
    const stats = this.scene.textRenderer.getStats();
    this.fpsText = `fps ${Math.floor(this.frameCount * 1000 / this.fpsElapsedMs)}  active sprites ${this.getActiveLabelCount()}`;
    this.statsText = formatStats(stats);
    this.frameCount = 0;
    this.fpsElapsedMs = 0;
    this.scene.textRenderer.resetStats();
  }

  private getActiveLabelCount(): number {
    let count = 0;
    for (let i = 0; i < this.labels.length; i++) {
      if (this.labels[i].active) count++;
    }
    return count;
  }
}

class TextRigStaticPanelLayer extends CompositorSurfaceLayer {
  private readonly font = createGameFont(20);

  constructor(private readonly textRenderer: Hs2dTextRenderer) {
    super('text-rig-static-panel', 620, 116, true, 0x00000000);
    this.drawX = 78;
    this.drawY = 270;
  }

  override render(): void {
    if (!this.isDirty) return;
    this.surface.Clear(0x111827ff);
    this.surface.DrawRect(0, 0, 620, 116, 0x1f2937ff);
    this.surface.DrawRect(0, 0, 620, 3, 0x38bdf8ff);
    this.textRenderer.drawBitmapText(this.surface, {
      cacheKey: 'layer:static:title',
      text: 'Layer-local static bitmap text',
      x: 22,
      y: 36,
      color: 0xffffffff,
      font: this.font,
    });
    this.textRenderer.drawBitmapText(this.surface, {
      cacheKey: 'layer:static:note',
      text: 'Baked into this panel; moving labels do not dirty layers.',
      x: 22,
      y: 72,
      color: 0xa7f3d0ff,
      font: this.font,
    });
    this.isDirty = false;
  }
}

function formatStats(stats: Hs2dTextRendererStats): string {
  return `direct ${stats.directDraws}  bitmap ${stats.bitmapDraws}  hits ${stats.cacheHits}  redraws ${stats.cacheRedraws}  fallback ${stats.fallbackDraws}`;
}
