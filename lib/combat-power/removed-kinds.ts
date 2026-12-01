// 2부 day for the simulator without a code change (SIM_REMOVED_KINDS, paired with the api's SPEC_UP_REMOVED_KINDS):
// the kinds the update removes are hidden from the simulator, their editors gone and their changes refused. The names
// are the api's where they overlap (QUALITY, POLISH, ABILITY_STONE, KARMA) plus the simulator's own two. An empty
// list changes nothing; an unknown name is ignored; nothing here can reach 깨달음 (KARMA is its karma level only, the
// tree's points stay).
import type { Change } from "./model";

export const SIM_REMOVABLE = ["QUALITY", "POLISH", "ABILITY_STONE", "KARMA", "BRACELET_EFFECT", "ADVANCED_REFINE"] as const;
export type SimRemovable = (typeof SIM_REMOVABLE)[number];

/** The listed names this simulator knows, in its own order, once each (comma or space separated, any case). */
export function parseSimRemovedKinds(raw: string | null | undefined): SimRemovable[] {
  const asked = new Set((raw ?? "").split(/[\s,]+/).map((name) => name.trim().toUpperCase()));
  return SIM_REMOVABLE.filter((kind) => asked.has(kind));
}

/** A change the list removes (the proxy refuses it; the screen never makes one). */
export function isRemovedChange(change: Pick<Change, "kind"> & { karmaLevel?: number | null }, removed: readonly SimRemovable[]) {
  if (!removed.length) return false;
  const has = (kind: SimRemovable) => removed.includes(kind);
  switch (change.kind) {
    case "EQUIPMENT_QUALITY":
      return has("QUALITY");
    case "POLISH":
      return has("POLISH");
    case "STONE_ENGRAVING":
      return has("ABILITY_STONE");
    case "BRACELET_EFFECT":
      return has("BRACELET_EFFECT");
    case "EQUIPMENT_ADVANCED_REFINE":
      return has("ADVANCED_REFINE");
    case "ARK_PASSIVE_POINT":
      // Only the 깨달음 karma level; the tree's own points are never removed here.
      return has("KARMA") && change.karmaLevel != null;
    default:
      return false;
  }
}
