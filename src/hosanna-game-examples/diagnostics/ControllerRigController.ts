/* eslint-disable @hosanna-eslint/no-large-numeric-literals */
import {
  getHs2dInputAxisDirection,
  isHs2dGameplayInputForPlayer,
  isHs2dInputButton,
  type Hs2dControlPlayer,
} from '@hs-src/hosanna-game/control';
import type { GameInput } from '@hs-src/hosanna-game/core/GameInput';
import { createGameFont } from '@hs-src/hosanna-game/core/GameFont';
import type { GameController, GameScreen } from '@hs-src/hosanna-game/core/types';
import type { GameExampleContext } from '../types';

interface ControllerRigSquare {
  x: number;
  y: number;
  color: number;
  inputX: number;
  inputY: number;
  lastInput: string;
  // Precomputed 'P1'..'P4' badge (constant per square) and the slot label, which
  // is rebuilt only when the paired player label changes — no per-frame string.
  badge: string;
  slotLabel: string;
}

const SQUARE_SIZE = 64;
const SPEED_PIXELS_PER_SECOND = 380;
const COLORS = [0x38bdf8ff, 0xf97316ff, 0x22c55eff, 0xe879f9ff];
// Shared empty fallback so the `?? []` in render() never allocates a fresh array.
const NO_PLAYERS: never[] = [];

export class ControllerRigController implements GameController {
  private readonly titleFont = createGameFont(30, true);
  private readonly bodyFont = createGameFont(18);
  private readonly squares: ControllerRigSquare[] = [];

  constructor(private readonly context: GameExampleContext) {
    const screenWidth = context.screenWidth || 1280;
    const screenHeight = context.screenHeight || 720;
    for (let i = 0; i < 4; i++) {
      const column = i % 2;
      const row = Math.floor(i / 2);
      this.squares.push({
        x: Math.floor(screenWidth * (0.28 + column * 0.36)),
        y: Math.floor(screenHeight * (0.32 + row * 0.30)),
        color: COLORS[i],
        inputX: 0,
        inputY: 0,
        lastInput: 'idle',
        badge: 'P' + String(i + 1),
        slotLabel: 'Open',
      });
    }
  }

  update(deltaMs: number, inputs: GameInput[]): void {
    for (let i = 0; i < inputs.length; i++) {
      this.applyInput(inputs[i]);
    }
    const screenWidth = this.context.screenWidth || 1280;
    const screenHeight = this.context.screenHeight || 720;
    const distance = SPEED_PIXELS_PER_SECOND * Math.max(0, Math.min(deltaMs, 80)) / 1000;
    for (let i = 0; i < this.squares.length; i++) {
      const square = this.squares[i];
      square.x = Math.max(0, Math.min(screenWidth - SQUARE_SIZE, square.x + square.inputX * distance));
      square.y = Math.max(72, Math.min(screenHeight - SQUARE_SIZE, square.y + square.inputY * distance));
    }
  }

  render(screen: GameScreen): void {
    screen.Clear(0x07111fff);
    screen.DrawText('Controller Rig', 52, 36, 0xffffffff, this.titleFont);
    screen.DrawText('P1 accepts keyboard/remote fallback. Paired P1-P4 move their matching square.', 52, 76, 0xcbd5e1ff, this.bodyFont);
    const players = this.context.controlManager?.getPlayers() ?? NO_PLAYERS;
    for (let i = 0; i < this.squares.length; i++) {
      const square = this.squares[i];
      const player = this.findPlayer(players, i);
      const slotLabel = player ? player.label : 'Open';
      if (square.slotLabel !== slotLabel) {
        square.slotLabel = slotLabel;
      }
      screen.DrawRect(Math.round(square.x), Math.round(square.y), SQUARE_SIZE, SQUARE_SIZE, square.color);
      screen.DrawText(square.badge, Math.round(square.x + 17), Math.round(square.y + 21), 0x020617ff, this.titleFont);
      screen.DrawText(square.slotLabel, Math.round(square.x - 20), Math.round(square.y + 78), 0xe2e8f0ff, this.bodyFont);
      screen.DrawText(square.lastInput, Math.round(square.x - 20), Math.round(square.y + 102), 0x94a3b8ff, this.bodyFont);
    }
  }

  getHs2dDebugSnapshot(): unknown {
    return {
      source: 'ControllerRigController',
      squares: this.squares.map((square, playerIndex) => ({
        playerIndex,
        x: Math.round(square.x),
        y: Math.round(square.y),
        inputX: square.inputX,
        inputY: square.inputY,
        lastInput: square.lastInput,
      })),
      controllerPairing: this.context.controlManager?.getPairingState(),
    };
  }

  private findPlayer(players: readonly Hs2dControlPlayer[], index: number): Hs2dControlPlayer | undefined {
    for (let i = 0; i < players.length; i++) {
      if (players[i].playerIndex === index) {
        return players[i];
      }
    }
    return undefined;
  }

  private applyInput(input: GameInput): void {
    for (let playerIndex = 0; playerIndex < this.squares.length; playerIndex++) {
      if (!isHs2dGameplayInputForPlayer(input, playerIndex, playerIndex === 0)) {
        continue;
      }
      this.applyInputToSquare(this.squares[playerIndex], input);
      return;
    }
  }

  private applyInputToSquare(square: ControllerRigSquare, input: GameInput): void {
    const axis = getHs2dInputAxisDirection(input);
    if (input.axis && input.axis.name === 'leftStick') {
      square.inputX = input.release ? 0 : axis.x;
      square.inputY = input.release ? 0 : axis.y;
      square.lastInput = 'stick ' + String(square.inputX) + ',' + String(square.inputY);
      return;
    }
    if (isHs2dInputButton(input, 'left') || isHs2dInputButton(input, 'right')) {
      square.inputX = axis.x;
      square.lastInput = input.release ? 'x release' : input.button;
      return;
    }
    if (isHs2dInputButton(input, 'up') || isHs2dInputButton(input, 'down')) {
      square.inputY = axis.y;
      square.lastInput = input.release ? 'y release' : input.button;
    }
  }
}
