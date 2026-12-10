/* eslint-disable @hosanna-eslint/no-large-numeric-literals */
import { blendColors, colorToRgba, withAlpha } from '@hs-src/hosanna-game/color';
import { createGameFont } from '@hs-src/hosanna-game/core/GameFont';
import { GameInput } from '@hs-src/hosanna-game/core/GameInput';
import type { GameController, GameScreen } from '@hs-src/hosanna-game/core/types';
import { GameDrawHelpers } from '../GameDrawHelpers';
import type { GameExampleContext } from '../types';

const SPRITE_BASE_COLOR = 0x38bdf8ff;
const DAMAGE_COLOR = 0xff2d2dff;
const SHIELD_COLOR = 0x22c55eff;
const WHITE_COLOR = 0xffffffff;
// Display strings for the '#rrggbb' inputs shown in the "Selected" HUD line.
const SPRITE_BASE_COLOR_LABEL = '#38bdf8';
const DAMAGE_COLOR_LABEL = '#ff2d2d';
const DAMAGE_FLASH_MS = 720;
const SHIELD_FLASH_MS = 900;
// The alpha-sample line blends two fully-constant 8-digit hex inputs. The
// engine reads 8-digit '#rrggbbaa' strings literally as RGBA, so these are the
// exact numeric equivalents of the original '#8038bdf8' / '#ffff2d2d' inputs.
const ALPHA_SAMPLE_FROM = 0x8038bdf8;
const ALPHA_SAMPLE_TARGET = 0xffff2d2d;
const BLEND_RAMP_AMOUNTS = [0, 0.2, 0.4, 0.6, 0.8, 1];

export class ColorBlendGameController implements GameController {
  private readonly draw = new GameDrawHelpers();
  private readonly titleFont = createGameFont(34, true);
  private readonly bodyFont = createGameFont(20);
  private readonly smallFont = createGameFont(17);
  private damageFlashMs = 0;
  private shieldFlashMs = 0;
  private idlePulseMs = 0;
  private selectedSampleIndex = 3;
  // Precomputed damage ramp swatch colors (one per BLEND_RAMP_AMOUNTS entry).
  private readonly rampColors: number[] = [];
  // Precomputed fully-constant alpha-sample reference line.
  private readonly alphaSampleText: string;
  // Cached dynamic HUD strings, rebuilt only when their inputs change.
  private spritePreviewAmountText = '';
  private spritePreviewHexText = '';
  private lastSpritePreviewEffectAmount = -1;
  private lastSpritePreviewColor = 0;
  private selectedBlendText = '';
  private selectedResultText = '';
  private lastSelectedSampleIndex = -1;

  constructor(private readonly context: GameExampleContext) {
    for (let i = 0; i < BLEND_RAMP_AMOUNTS.length; i++) {
      this.rampColors.push(blendColors(SPRITE_BASE_COLOR, DAMAGE_COLOR, BLEND_RAMP_AMOUNTS[i]));
    }
    const alphaSampleHex = this.toHex(blendColors(ALPHA_SAMPLE_FROM, ALPHA_SAMPLE_TARGET, 0.5));
    this.alphaSampleText = `Alpha sample: blendColors('#8038bdf8', '#ffff2d2d', 0.5) = ${alphaSampleHex}`;
  }

  update(deltaMs: number, inputs: GameInput[]): void {
    this.idlePulseMs = (this.idlePulseMs + Math.max(0, deltaMs)) % 1800;
    this.damageFlashMs = Math.max(0, this.damageFlashMs - Math.max(0, deltaMs));
    this.shieldFlashMs = Math.max(0, this.shieldFlashMs - Math.max(0, deltaMs));

    for (const input of inputs) {
      if (input.release) {
        continue;
      }
      if (input.isButton('back')) {
        this.context.navigateToMenu();
        return;
      }
      if (input.isButton('ok')) {
        this.takeDamage();
      } else if (input.isButton('play')) {
        this.applyShield();
      } else if (input.isButton('left')) {
        this.selectedSampleIndex = Math.max(0, this.selectedSampleIndex - 1);
      } else if (input.isButton('right')) {
        this.selectedSampleIndex = Math.min(5, this.selectedSampleIndex + 1);
      }
    }
  }

  render(screen: GameScreen): void {
    screen.Clear(this.draw.color('#07111f'));
    this.drawBackdrop(screen);
    this.drawSpritePreview(screen);
    this.drawBlendSamples(screen);
    this.drawReferencePanel(screen);
  }

  private takeDamage(): void {
    this.damageFlashMs = DAMAGE_FLASH_MS;
    this.shieldFlashMs = 0;
    this.context.audioManager.playSfx('menuClick', 0.75, 0);
  }

  private applyShield(): void {
    this.shieldFlashMs = SHIELD_FLASH_MS;
    this.damageFlashMs = 0;
    this.context.audioManager.playSfx('menuFocus', 0.45, 1);
  }

  private drawBackdrop(screen: GameScreen): void {
    this.draw.rect(screen, 44, 38, 1192, 644, this.draw.color('#0f172a'));
    this.draw.rect(screen, 44, 38, 1192, 4, this.draw.color('#38bdf8'));
    this.draw.rect(screen, 44, 678, 1192, 4, this.draw.color('#1e40af'));
    this.draw.text(screen, 'Color Blend Utility', 78, 92, this.draw.color('#f8fafc'), this.titleFont);
    this.draw.text(screen, 'Press Enter for damage, Play for shield, Left/Right to inspect blend amounts, Back to return.', 78, 128, this.draw.color('#bfdbfe'), this.bodyFont);
  }

  private drawSpritePreview(screen: GameScreen): void {
    const spriteX = 170;
    const spriteY = 214;
    const damageAmount = this.damageFlashMs / DAMAGE_FLASH_MS;
    const shieldAmount = this.shieldFlashMs / SHIELD_FLASH_MS;
    const idleAmount = Math.sin((this.idlePulseMs / 1800) * Math.PI) * 0.18;
    const idleColor = blendColors(SPRITE_BASE_COLOR, WHITE_COLOR, idleAmount);
    const effectTarget = shieldAmount > 0 ? SHIELD_COLOR : DAMAGE_COLOR;
    const effectAmount = shieldAmount > 0 ? shieldAmount : damageAmount;
    const spriteColor = blendColors(idleColor, effectTarget, effectAmount);
    const shadowColor = withAlpha(colorToRgba('#000000'), 0.38);
    const glowColor = withAlpha(spriteColor, 0.24 + effectAmount * 0.3);

    this.draw.rect(screen, spriteX - 32, spriteY + 184, 304, 28, shadowColor);
    this.draw.rect(screen, spriteX - 26, spriteY - 26, 292, 292, glowColor);
    this.draw.rect(screen, spriteX, spriteY, 240, 240, spriteColor);
    this.draw.rect(screen, spriteX + 34, spriteY + 38, 172, 44, withAlpha(colorToRgba('#ffffff'), 0.2));
    this.draw.rect(screen, spriteX + 52, spriteY + 116, 48, 48, this.draw.color('#0f172a'));
    this.draw.rect(screen, spriteX + 140, spriteY + 116, 48, 48, this.draw.color('#0f172a'));
    this.draw.rect(screen, spriteX + 76, spriteY + 190, 88, 18, this.draw.color('#0f172a'));

    if (effectAmount !== this.lastSpritePreviewEffectAmount) {
      this.lastSpritePreviewEffectAmount = effectAmount;
      this.spritePreviewAmountText = `blendColors(base, effect, ${this.formatAmount(effectAmount, 2)})`;
    }
    if (spriteColor !== this.lastSpritePreviewColor) {
      this.lastSpritePreviewColor = spriteColor;
      this.spritePreviewHexText = `ARGB: ${this.toHex(spriteColor)}`;
    }

    this.draw.text(screen, 'Sprite preview', 170, 488, this.draw.color('#f8fafc'), this.bodyFont);
    this.draw.cachedText(screen, 'cb-preview-amount', this.spritePreviewAmountText, 170, 520, this.draw.color('#93c5fd'), this.smallFont);
    this.draw.cachedText(screen, 'cb-preview-hex', this.spritePreviewHexText, 170, 548, this.draw.color('#bfdbfe'), this.smallFont);
  }

  private drawBlendSamples(screen: GameScreen): void {
    const startX = 504;
    const startY = 228;
    this.draw.text(screen, 'Damage blend ramp', startX, 190, this.draw.color('#f8fafc'), this.bodyFont);

    for (let i = 0; i < BLEND_RAMP_AMOUNTS.length; i++) {
      const amount = BLEND_RAMP_AMOUNTS[i];
      const x = startX + i * 112;
      const color = this.rampColors[i];
      if (i === this.selectedSampleIndex) {
        this.draw.rect(screen, x - 8, startY - 8, 94, 132, this.draw.color('#facc15'));
      }
      this.draw.rect(screen, x, startY, 78, 78, color);
      this.draw.text(screen, this.formatAmount(amount, 1), x + 18, startY + 108, this.draw.color('#dbeafe'), this.smallFont);
    }

    if (this.selectedSampleIndex !== this.lastSelectedSampleIndex) {
      this.lastSelectedSampleIndex = this.selectedSampleIndex;
      const selectedAmount = BLEND_RAMP_AMOUNTS[this.selectedSampleIndex];
      const selectedColor = this.rampColors[this.selectedSampleIndex];
      this.selectedBlendText = `Selected: blendColors('${SPRITE_BASE_COLOR_LABEL}', '${DAMAGE_COLOR_LABEL}', ${this.formatAmount(selectedAmount, 1)})`;
      this.selectedResultText = `Result: ${this.toHex(selectedColor)}`;
    }
    this.draw.cachedText(screen, 'cb-selected-blend', this.selectedBlendText, startX, 398, this.draw.color('#bfdbfe'), this.smallFont);
    this.draw.cachedText(screen, 'cb-selected-result', this.selectedResultText, startX, 428, this.draw.color('#bfdbfe'), this.smallFont);
  }

  private drawReferencePanel(screen: GameScreen): void {
    const panelX = 504;
    const panelY = 496;
    this.draw.rect(screen, panelX, panelY, 660, 112, this.draw.color('#111827'));
    this.draw.rect(screen, panelX, panelY, 660, 3, this.draw.color('#22c55e'));
    this.draw.text(screen, 'API behavior', panelX + 24, panelY + 34, this.draw.color('#f8fafc'), this.bodyFont);
    this.draw.text(screen, 'Inputs can be #rrggbb, #aarrggbb, or ARGB numbers. Amount clamps from 0 to 1.', panelX + 24, panelY + 66, this.draw.color('#bfdbfe'), this.smallFont);
    this.draw.cachedText(screen, 'cb-alpha-sample', this.alphaSampleText, panelX + 24, panelY + 94, this.draw.color('#bfdbfe'), this.smallFont);
  }

  private toHex(color: number): string {
    const normalized = color < 0 ? color + 0x10000 * 0x10000 : color;
    const hex = normalized.toString(16);
    return `#${'00000000'.slice(hex.length)}${hex}`;
  }

  private formatAmount(value: number, digits: 1 | 2): string {
    const scale = digits === 1 ? 10 : 100;
    const clamped = Math.max(0, Math.min(1, value));
    const scaled = Math.round(clamped * scale);
    const whole = Math.floor(scaled / scale);
    const fraction = String(scaled % scale);
    const zeros = digits === 1 ? '0' : '00';
    return `${whole}.${zeros.slice(fraction.length)}${fraction}`;
  }
}
