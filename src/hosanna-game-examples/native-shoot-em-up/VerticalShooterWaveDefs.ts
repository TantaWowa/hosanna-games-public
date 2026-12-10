/* eslint-disable @hosanna-eslint/no-large-numeric-literals */
/**
 * Data-only definition tables for vertical-shooter wave attacks. Definitions
 * never contain functions or behaviour fields; movement dispatch lives in
 * VerticalShooterWaveMovers and orchestration lives in VerticalShooterWaveDirector.
 */

// Mover ids (index into VERTICAL_SHOOTER_WAVE_MOVERS)
export const WAVE_MOVER_LINEAR = 0;
export const WAVE_MOVER_SINE = 1;
export const WAVE_MOVER_ARC = 2;
export const WAVE_MOVER_LOOP = 3;
export const WAVE_MOVER_DIVE = 4;
export const WAVE_MOVER_HOLD = 5;
export const WAVE_MOVER_DASH_PAUSE = 6;

// Formation ids (slot-offset layout baked at spawn)
export const WAVE_FORMATION_COLUMN = 0;
export const WAVE_FORMATION_ROW = 1;
export const WAVE_FORMATION_VEE = 2;
export const WAVE_FORMATION_INVERTED_VEE = 3;
export const WAVE_FORMATION_ECHELON = 4;
export const WAVE_FORMATION_GRID = 5;
export const WAVE_FORMATION_DIAMOND = 6;
export const WAVE_FORMATION_RING = 7;
export const WAVE_FORMATION_SCATTER = 8;

// Spawn edges
export const WAVE_EDGE_TOP = 0;
export const WAVE_EDGE_LEFT = 1;
export const WAVE_EDGE_RIGHT = 2;
export const WAVE_EDGE_BOTTOM_LEFT = 3;
export const WAVE_EDGE_BOTTOM_RIGHT = 4;

export interface VerticalShooterWaveDef {
  id: number;
  moverId: number;
  formationId: number;
  variant: number;
  leadVariant: number;
  count: number;
  spawnEdge: number;
  spawnStaggerMs: number;
  speed: number;
  headingDeg: number;
  amplitude: number;
  frequencyHz: number;
  holdMs: number;
  spacingPx: number;
  lateralPx: number;
  anchorFractionX: number;
  gridColumns: number;
  mirrorSplit: boolean;
  seed: number;
  clearBonus: number;
}

export interface VerticalShooterWaveScheduleEntry {
  /** 0..1 fraction of total level scroll at which the wave triggers. */
  triggerFraction: number;
  waveId: number;
}

export const VERTICAL_SHOOTER_WAVE_LIBRARY: VerticalShooterWaveDef[] = [
  // column drop
  { id: 1, moverId: WAVE_MOVER_LINEAR, formationId: WAVE_FORMATION_COLUMN, variant: 0, leadVariant: -1, count: 5, spawnEdge: WAVE_EDGE_TOP, spawnStaggerMs: 280, speed: 320, headingDeg: 90, amplitude: 0, frequencyHz: 0, holdMs: 0, spacingPx: 150, lateralPx: 0, anchorFractionX: 0.5, gridColumns: 0, mirrorSplit: false, seed: 0, clearBonus: 300 },
  // spaced column
  { id: 2, moverId: WAVE_MOVER_LINEAR, formationId: WAVE_FORMATION_COLUMN, variant: 0, leadVariant: -1, count: 4, spawnEdge: WAVE_EDGE_TOP, spawnStaggerMs: 700, speed: 300, headingDeg: 90, amplitude: 0, frequencyHz: 0, holdMs: 0, spacingPx: 260, lateralPx: 0, anchorFractionX: 0.35, gridColumns: 0, mirrorSplit: false, seed: 0, clearBonus: 300 },
  // twin rails
  { id: 3, moverId: WAVE_MOVER_LINEAR, formationId: WAVE_FORMATION_GRID, variant: 1, leadVariant: -1, count: 8, spawnEdge: WAVE_EDGE_TOP, spawnStaggerMs: 0, speed: 340, headingDeg: 90, amplitude: 0, frequencyHz: 0, holdMs: 0, spacingPx: 170, lateralPx: 900, anchorFractionX: 0.5, gridColumns: 2, mirrorSplit: false, seed: 0, clearBonus: 500 },
  // V wedge
  { id: 4, moverId: WAVE_MOVER_LINEAR, formationId: WAVE_FORMATION_VEE, variant: 1, leadVariant: -1, count: 5, spawnEdge: WAVE_EDGE_TOP, spawnStaggerMs: 0, speed: 340, headingDeg: 90, amplitude: 0, frequencyHz: 0, holdMs: 0, spacingPx: 120, lateralPx: 170, anchorFractionX: 0.5, gridColumns: 0, mirrorSplit: false, seed: 0, clearBonus: 600 },
  // inverted V
  { id: 5, moverId: WAVE_MOVER_LINEAR, formationId: WAVE_FORMATION_INVERTED_VEE, variant: 1, leadVariant: -1, count: 5, spawnEdge: WAVE_EDGE_TOP, spawnStaggerMs: 0, speed: 340, headingDeg: 90, amplitude: 0, frequencyHz: 0, holdMs: 0, spacingPx: 120, lateralPx: 170, anchorFractionX: 0.5, gridColumns: 0, mirrorSplit: false, seed: 0, clearBonus: 600 },
  // echelon slash
  { id: 6, moverId: WAVE_MOVER_LINEAR, formationId: WAVE_FORMATION_ECHELON, variant: 0, leadVariant: -1, count: 6, spawnEdge: WAVE_EDGE_TOP, spawnStaggerMs: 180, speed: 360, headingDeg: 65, amplitude: 0, frequencyHz: 0, holdMs: 0, spacingPx: 90, lateralPx: 130, anchorFractionX: 0.2, gridColumns: 0, mirrorSplit: false, seed: 0, clearBonus: 500 },
  // cross-cut
  { id: 7, moverId: WAVE_MOVER_LINEAR, formationId: WAVE_FORMATION_ECHELON, variant: 0, leadVariant: -1, count: 8, spawnEdge: WAVE_EDGE_TOP, spawnStaggerMs: 180, speed: 360, headingDeg: 65, amplitude: 0, frequencyHz: 0, holdMs: 0, spacingPx: 90, lateralPx: 130, anchorFractionX: 0.5, gridColumns: 0, mirrorSplit: true, seed: 0, clearBonus: 800 },
  // side swoop L
  { id: 8, moverId: WAVE_MOVER_ARC, formationId: WAVE_FORMATION_COLUMN, variant: 1, leadVariant: -1, count: 5, spawnEdge: WAVE_EDGE_LEFT, spawnStaggerMs: 260, speed: 420, headingDeg: 0, amplitude: 420, frequencyHz: 0, holdMs: 0, spacingPx: 140, lateralPx: 0, anchorFractionX: 0.5, gridColumns: 0, mirrorSplit: false, seed: 0, clearBonus: 600 },
  // side swoop R
  { id: 9, moverId: WAVE_MOVER_ARC, formationId: WAVE_FORMATION_COLUMN, variant: 1, leadVariant: -1, count: 5, spawnEdge: WAVE_EDGE_RIGHT, spawnStaggerMs: 260, speed: 420, headingDeg: 0, amplitude: 420, frequencyHz: 0, holdMs: 0, spacingPx: 140, lateralPx: 0, anchorFractionX: 0.5, gridColumns: 0, mirrorSplit: false, seed: 0, clearBonus: 600 },
  // rear skimmers
  { id: 10, moverId: WAVE_MOVER_LINEAR, formationId: WAVE_FORMATION_COLUMN, variant: 0, leadVariant: -1, count: 4, spawnEdge: WAVE_EDGE_BOTTOM_LEFT, spawnStaggerMs: 320, speed: 460, headingDeg: 325, amplitude: 0, frequencyHz: 0, holdMs: 0, spacingPx: 120, lateralPx: 0, anchorFractionX: 0.5, gridColumns: 0, mirrorSplit: false, seed: 0, clearBonus: 700 },
  // serpentine chain
  { id: 11, moverId: WAVE_MOVER_SINE, formationId: WAVE_FORMATION_COLUMN, variant: 1, leadVariant: -1, count: 6, spawnEdge: WAVE_EDGE_TOP, spawnStaggerMs: 240, speed: 300, headingDeg: 90, amplitude: 260, frequencyHz: 0.35, holdMs: 0, spacingPx: 130, lateralPx: 0, anchorFractionX: 0.5, gridColumns: 0, mirrorSplit: false, seed: 0, clearBonus: 700 },
  // weaving wall
  { id: 12, moverId: WAVE_MOVER_SINE, formationId: WAVE_FORMATION_ROW, variant: 0, leadVariant: -1, count: 6, spawnEdge: WAVE_EDGE_TOP, spawnStaggerMs: 0, speed: 240, headingDeg: 90, amplitude: 200, frequencyHz: 0.3, holdMs: 0, spacingPx: 0, lateralPx: 190, anchorFractionX: 0.5, gridColumns: 0, mirrorSplit: false, seed: 0, clearBonus: 800 },
  // loop-de-loop
  { id: 13, moverId: WAVE_MOVER_LOOP, formationId: WAVE_FORMATION_COLUMN, variant: 1, leadVariant: -1, count: 4, spawnEdge: WAVE_EDGE_TOP, spawnStaggerMs: 450, speed: 360, headingDeg: 90, amplitude: 190, frequencyHz: 0, holdMs: 900, spacingPx: 150, lateralPx: 0, anchorFractionX: 0.4, gridColumns: 0, mirrorSplit: false, seed: 0, clearBonus: 800 },
  // pincer
  { id: 14, moverId: WAVE_MOVER_ARC, formationId: WAVE_FORMATION_COLUMN, variant: 1, leadVariant: -1, count: 8, spawnEdge: WAVE_EDGE_LEFT, spawnStaggerMs: 120, speed: 500, headingDeg: 0, amplitude: 380, frequencyHz: 0, holdMs: 0, spacingPx: 130, lateralPx: 0, anchorFractionX: 0.5, gridColumns: 0, mirrorSplit: true, seed: 0, clearBonus: 900 },
  // kamikaze dive
  { id: 15, moverId: WAVE_MOVER_DIVE, formationId: WAVE_FORMATION_SCATTER, variant: 3, leadVariant: -1, count: 5, spawnEdge: WAVE_EDGE_TOP, spawnStaggerMs: 600, speed: 520, headingDeg: 90, amplitude: 0, frequencyHz: 0, holdMs: 650, spacingPx: 0, lateralPx: 0, anchorFractionX: 0.5, gridColumns: 0, mirrorSplit: false, seed: 0xBEEF11, clearBonus: 900 },
  // scatter rain
  { id: 16, moverId: WAVE_MOVER_LINEAR, formationId: WAVE_FORMATION_SCATTER, variant: 0, leadVariant: -1, count: 8, spawnEdge: WAVE_EDGE_TOP, spawnStaggerMs: 450, speed: 300, headingDeg: 90, amplitude: 0, frequencyHz: 0, holdMs: 0, spacingPx: 0, lateralPx: 0, anchorFractionX: 0.5, gridColumns: 0, mirrorSplit: false, seed: 0xA11CE5, clearBonus: 400 },
  // firing squad
  { id: 17, moverId: WAVE_MOVER_HOLD, formationId: WAVE_FORMATION_GRID, variant: 2, leadVariant: -1, count: 6, spawnEdge: WAVE_EDGE_TOP, spawnStaggerMs: 150, speed: 340, headingDeg: 90, amplitude: 0, frequencyHz: 0, holdMs: 4200, spacingPx: 150, lateralPx: 220, anchorFractionX: 0.5, gridColumns: 3, mirrorSplit: false, seed: 0, clearBonus: 1200 },
  // carousel
  { id: 18, moverId: WAVE_MOVER_LOOP, formationId: WAVE_FORMATION_RING, variant: 1, leadVariant: -1, count: 6, spawnEdge: WAVE_EDGE_TOP, spawnStaggerMs: 0, speed: 340, headingDeg: 90, amplitude: 240, frequencyHz: 0, holdMs: 0, spacingPx: 0, lateralPx: 0, anchorFractionX: 0.5, gridColumns: 0, mirrorSplit: false, seed: 0, clearBonus: 1000 },
  // leapfrog
  { id: 19, moverId: WAVE_MOVER_DASH_PAUSE, formationId: WAVE_FORMATION_GRID, variant: 0, leadVariant: -1, count: 8, spawnEdge: WAVE_EDGE_TOP, spawnStaggerMs: 0, speed: 340, headingDeg: 90, amplitude: 0, frequencyHz: 0.8, holdMs: 0, spacingPx: 170, lateralPx: 520, anchorFractionX: 0.5, gridColumns: 2, mirrorSplit: false, seed: 0, clearBonus: 800 },
  // shielded convoy
  { id: 20, moverId: WAVE_MOVER_LINEAR, formationId: WAVE_FORMATION_DIAMOND, variant: 0, leadVariant: 2, count: 5, spawnEdge: WAVE_EDGE_TOP, spawnStaggerMs: 0, speed: 240, headingDeg: 90, amplitude: 0, frequencyHz: 0, holdMs: 0, spacingPx: 170, lateralPx: 170, anchorFractionX: 0.5, gridColumns: 0, mirrorSplit: false, seed: 0, clearBonus: 1500 },
];

export const VERTICAL_SHOOTER_LEVEL_1_WAVE_SCHEDULE: VerticalShooterWaveScheduleEntry[] = [
  { triggerFraction: 0.02, waveId: 1 },
  { triggerFraction: 0.06, waveId: 2 },
  { triggerFraction: 0.10, waveId: 3 },
  { triggerFraction: 0.14, waveId: 4 },
  { triggerFraction: 0.18, waveId: 8 },
  { triggerFraction: 0.22, waveId: 5 },
  { triggerFraction: 0.26, waveId: 9 },
  { triggerFraction: 0.30, waveId: 6 },
  { triggerFraction: 0.34, waveId: 16 },
  { triggerFraction: 0.38, waveId: 11 },
  { triggerFraction: 0.42, waveId: 7 },
  { triggerFraction: 0.46, waveId: 10 },
  { triggerFraction: 0.50, waveId: 12 },
  { triggerFraction: 0.54, waveId: 13 },
  { triggerFraction: 0.58, waveId: 16 },
  { triggerFraction: 0.62, waveId: 14 },
  { triggerFraction: 0.66, waveId: 15 },
  { triggerFraction: 0.70, waveId: 17 },
  { triggerFraction: 0.74, waveId: 19 },
  { triggerFraction: 0.78, waveId: 18 },
  { triggerFraction: 0.82, waveId: 15 },
  { triggerFraction: 0.86, waveId: 14 },
  { triggerFraction: 0.90, waveId: 20 },
];

export function getVerticalShooterWaveDef(id: number): VerticalShooterWaveDef | undefined {
  for (let i = 0; i < VERTICAL_SHOOTER_WAVE_LIBRARY.length; i++) {
    if (VERTICAL_SHOOTER_WAVE_LIBRARY[i].id === id) return VERTICAL_SHOOTER_WAVE_LIBRARY[i];
  }
  return undefined;
}
