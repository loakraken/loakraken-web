// The simulator's part of WEB_REMOVED_KINDS (lib/removed-kinds, 2부 day): the kinds the update removes are hidden from
// the simulator, their editors gone and their changes refused. An empty list changes nothing; nothing here can reach
// 깨달음 (KARMA_LEVEL is its karma level only, the tree's points stay).
import type { Change } from "./model";
import { parseWebRemovedKinds } from "../removed-kinds";

export const SIM_REMOVABLE = [
  "EQUIPMENT_QUALITY",
  "POLISH",
  "ABILITY_STONE",
  "KARMA_LEVEL",
  "BRACELET_EFFECT",
  "EQUIPMENT_ADVANCED_REFINE",
] as const;
export type SimRemovable = (typeof SIM_REMOVABLE)[number];

/** The simulator's kinds in the list, in its own order (other pages' names are left to them). */
export function parseSimRemovedKinds(raw: string | null | undefined): SimRemovable[] {
  const listed = new Set<string>(parseWebRemovedKinds(raw));
  return SIM_REMOVABLE.filter((kind) => listed.has(kind));
}

/** A change the list removes (the proxy refuses it; the screen never makes one). */
export function isRemovedChange(change: Pick<Change, "kind"> & { karmaLevel?: number | null }, removed: readonly SimRemovable[]) {
  if (!removed.length) return false;
  const has = (kind: SimRemovable) => removed.includes(kind);
  switch (change.kind) {
    case "EQUIPMENT_QUALITY":
      return has("EQUIPMENT_QUALITY");
    case "POLISH":
      return has("POLISH");
    case "STONE_ENGRAVING":
      return has("ABILITY_STONE");
    case "BRACELET_EFFECT":
      return has("BRACELET_EFFECT");
    case "EQUIPMENT_ADVANCED_REFINE":
      return has("EQUIPMENT_ADVANCED_REFINE");
    case "ARK_PASSIVE_POINT":
      // Only the 깨달음 karma level; the tree's own points are never removed here.
      return has("KARMA_LEVEL") && change.karmaLevel != null;
    default:
      return false;
  }
}
