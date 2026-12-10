/* eslint-disable @hosanna-eslint/no-large-numeric-literals */
import { HosannaBlasterPowerupKind } from './HosannaBlasterLevel';

/**
 * Data-only power-up definitions — the single source the level parser, the
 * collection logic, and the sample renderer all read. Adding a power-up is
 * one record here (plus a player stat if it needs a new one); no scattered
 * conditionals, and no function-valued fields (closure tables are the slow
 * path on Roku — dispatch happens in HosannaBlasterGame.collectPowerups()).
 */
export type HosannaBlasterPowerupStat = 'bombCapacity' | 'blastRadius';

export interface HosannaBlasterPowerupDef {
  kind: HosannaBlasterPowerupKind;
  stat: HosannaBlasterPowerupStat;
  delta: number;
  max: number;
  /** ASCII token in level sources. */
  levelToken: string;
  /** Glyph + RGBA color the sample renderer bakes for the pickup tile. */
  glyph: string;
  color: number;
}

export const HOSANNA_BLASTER_POWERUP_DEFS: HosannaBlasterPowerupDef[] = [
  { kind: 'bomb', stat: 'bombCapacity', delta: 1, max: 4, levelToken: 'B', glyph: 'B', color: 0x55ddffff },
  { kind: 'flame', stat: 'blastRadius', delta: 1, max: 5, levelToken: 'F', glyph: 'F', color: 0xff6a3dff },
];

export function getHosannaBlasterPowerupDef(kind: HosannaBlasterPowerupKind): HosannaBlasterPowerupDef {
  for (let i = 0; i < HOSANNA_BLASTER_POWERUP_DEFS.length; i++) {
    if (HOSANNA_BLASTER_POWERUP_DEFS[i].kind === kind) {
      return HOSANNA_BLASTER_POWERUP_DEFS[i];
    }
  }
  return HOSANNA_BLASTER_POWERUP_DEFS[0];
}

export function getHosannaBlasterPowerupByToken(token: string): HosannaBlasterPowerupDef | undefined {
  for (let i = 0; i < HOSANNA_BLASTER_POWERUP_DEFS.length; i++) {
    if (HOSANNA_BLASTER_POWERUP_DEFS[i].levelToken === token) {
      return HOSANNA_BLASTER_POWERUP_DEFS[i];
    }
  }
  return undefined;
}
