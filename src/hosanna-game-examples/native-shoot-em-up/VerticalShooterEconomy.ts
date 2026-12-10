/**
 * Wires the vertical shooter to the reusable engine economy: builds the
 * Hs2dProgressStore over the game-samples settings persistence, and resolves
 * the active ship's loadout from its owned upgrade levels.
 *
 * The store persists to the same registry-backed settings key from any scene,
 * so a purchase made in the title-menu shop is reflected when the level scene
 * constructs its own store at run start.
 */
import { Hs2dProgressStore, Hs2dUpgradeCatalog } from '@hs-src/hosanna-game/economy';
import { GameProgressPersistence, type GameProgressContext } from '../GameProgressPersistence';
import {
  resolveVerticalShooterLoadout,
  VERTICAL_SHOOTER_DEFAULT_SHIP_ID,
  VERTICAL_SHOOTER_GAME_ID,
  VERTICAL_SHOOTER_UPGRADE_TRACKS,
  type VerticalShooterShipLoadout,
} from './VerticalShooterUpgradeDefs';

export function createVerticalShooterProgressStore(context: GameProgressContext): Hs2dProgressStore {
  const catalog = new Hs2dUpgradeCatalog(VERTICAL_SHOOTER_UPGRADE_TRACKS);
  const persistence = new GameProgressPersistence(context);
  return new Hs2dProgressStore(VERTICAL_SHOOTER_GAME_ID, catalog, persistence);
}

export function resolveShipLoadoutFromStore(store: Hs2dProgressStore, entityId = VERTICAL_SHOOTER_DEFAULT_SHIP_ID): VerticalShooterShipLoadout {
  return resolveVerticalShooterLoadout(store.getUpgradeLevels(entityId));
}
