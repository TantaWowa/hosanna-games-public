import type { HosanaptorPlayerLoadoutSnapshot } from './game/HosanaptorGame';

export function hosanaptorPlayerVariantIndex(loadout: HosanaptorPlayerLoadoutSnapshot): number {
  const weapon = loadout.weapon > 0 || loadout.rocketPods > 0 || loadout.laser > 0;
  const defensive = loadout.shield > 0 || loadout.hull >= 2;
  const power = loadout.engine > 0;
  if (defensive && weapon && power) return 7;
  if (loadout.shield > 0 && weapon) return 3;
  if (loadout.shield > 0) return 2;
  if (loadout.laser > 0) return 6;
  if (loadout.weapon > 0) return 1;
  if (loadout.hull >= 2) return 4;
  if (loadout.engine > 0) return 5;
  return 0;
}
