/* eslint-disable @hosanna-eslint/no-large-numeric-literals */
import type { GameScreen } from '../../hosanna-game/core/types';
import type { ISGROFontRegistry } from '@hs-src/hosanna-bridge-core/brs-api';

export interface DiagnosticFonts {
  title: unknown;
  body: unknown;
  small: unknown;
}

export interface DiagnosticLabContext {
  screenWidth: number;
  screenHeight: number;
  targetProfile: string;
  navigateToGame(id: string): void;
  navigateToMenu(message?: string): void;
}

export function createDiagnosticFonts(): DiagnosticFonts {
  const registry = CreateObject<ISGROFontRegistry>('roFontRegistry');
  return {
    title: registry.GetDefaultFont(38, true, false),
    body: registry.GetDefaultFont(23, false, false),
    small: registry.GetDefaultFont(18, false, false),
  };
}

export function drawText(screen: GameScreen, text: string, x: number, y: number, color: number, font: unknown): void {
  screen.DrawText(text, x, y, color, font as never);
}

export function drawPanel(screen: GameScreen, title: string, subtitle: string, fonts: DiagnosticFonts): void {
  screen.DrawRect(44, 38, 1192, 644, 0x0f172aff);
  screen.DrawRect(44, 38, 1192, 4, 0x38bdf8ff);
  screen.DrawRect(44, 678, 1192, 4, 0x1e40afff);
  drawText(screen, title, 78, 84, -1, fonts.title);
  drawText(screen, subtitle, 78, 128, -1076101377, fonts.body);
}
