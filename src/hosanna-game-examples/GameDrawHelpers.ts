/* eslint-disable @hosanna-eslint/no-large-numeric-literals */
import { createGameFont } from '@hs-src/hosanna-game/core/GameFont';
import type { GameInput } from '@hs-src/hosanna-game/core/GameInput';
import { Hs2dTextCache } from '@hs-src/hosanna-game/core/Hs2dTextCache';
import type { GameScreen } from '@hs-src/hosanna-game/core/types';

export interface GameRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export class GameDrawHelpers {
  readonly titleFont = createGameFont(34, true);
  readonly hudFont = createGameFont(22, true);
  readonly smallFont = createGameFont(17);
  private readonly colorCache: Record<string, number> = {};
  private readonly textCache = new Hs2dTextCache();

  rect(screen: GameScreen, x: number, y: number, width: number, height: number, color: number): void {
    screen.DrawRect(Math.round(x), Math.round(y), Math.round(width), Math.round(height), color);
  }

  rectWorld(screen: GameScreen, rect: GameRect, cameraX: number, cameraY: number, scale: number, color: number): void {
    this.rect(
      screen,
      (rect.x - cameraX) * scale,
      (rect.y - cameraY) * scale,
      rect.width * scale,
      rect.height * scale,
      color,
    );
  }

  text(screen: GameScreen, text: string, x: number, y: number, color: number, font = this.hudFont): void {
    screen.DrawText(text, Math.round(x), Math.round(y), color, font);
  }

  cachedText(screen: GameScreen, key: string, text: string, x: number, y: number, color: number, font = this.hudFont): void {
    this.textCache.draw(screen, key, text, x, y, color, font);
  }

  color(value: string, fallback = 0xffffffff): number {
    const cached = this.colorCache[value];
    if (cached !== undefined) {
      return cached;
    }
    if (!value.startsWith('#')) {
      return fallback;
    }
    // GameScreen colors are RGBA (roScreen convention): 0xRRGGBBAA.
    const hex = value.slice(1);
    if (hex.length === 3) {
      const r = hex[0];
      const g = hex[1];
      const b = hex[2];
      const color = parseHexColor(`${r}${r}${g}${g}${b}${b}ff`, fallback);
      this.colorCache[value] = color;
      return color;
    }
    if (hex.length === 6) {
      const color = parseHexColor(`${hex}ff`, fallback);
      this.colorCache[value] = color;
      return color;
    }
    return fallback;
  }

  /** Scale an RGBA color's alpha (low byte) by opacity. */
  alpha(color: number, opacity: number): number {
    // Arithmetic instead of bitwise ops: colors are unsigned 0xRRGGBBAA values,
    // and Roku lowers JS bitwise operators through slow ToInt32 polyfills.
    const currentAlpha = color % 256;
    const alpha = Math.max(0, Math.min(255, Math.round(currentAlpha * opacity)));
    return color - currentAlpha + alpha;
  }
}

function parseHexColor(hex: string, fallback: number): number {
  // hs:disable-next-line HS-1105
  const color = Number.parseInt(hex, 16);
  return isNaN(color) ? fallback : color;
}

export function directionFromInputs<T extends string>(
  inputs: GameInput[],
  current: T,
  directions: Record<string, T>,
): T {
  let nextDirection = current;
  for (const input of inputs) {
    if (input.release) {
      if (directions[input.button] === nextDirection) {
        nextDirection = '' as T;
      }
      continue;
    }
    const direction = directions[input.button];
    if (direction) {
      nextDirection = direction;
    }
  }
  return nextDirection;
}

export function wasPressed(inputs: GameInput[], button: string): boolean {
  // Hot path: called from game update() loops every frame — indexed loop, no closure.
  for (let i = 0; i < inputs.length; i++) {
    const input = inputs[i];
    if (input.button === button && !input.release && !input.held) {
      return true;
    }
  }
  return false;
}

export class ButtonPressBuffer {
  private remainingMs = 0;

  constructor(private readonly durationMs = 180) {
  }

  update(deltaMs: number, didPress: boolean): void {
    if (didPress) {
      this.remainingMs = this.durationMs;
      return;
    }
    this.remainingMs = Math.max(0, this.remainingMs - Math.max(0, deltaMs));
  }

  consume(): void {
    this.remainingMs = 0;
  }

  get isActive(): boolean {
    return this.remainingMs > 0;
  }
}
