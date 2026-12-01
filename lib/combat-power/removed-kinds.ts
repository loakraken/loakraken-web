// 2부 day for the simulator without a code change (SIM_REMOVED_KINDS, paired with the api's SPEC_UP_REMOVED_KINDS,
// api #1252): the kinds the update removes are hidden from the simulator, their editors gone and their changes
// refused. The names are exactly the api's (EQUIPMENT_QUALITY, POLISH, ABILITY_STONE, KARMA_LEVEL,
// EQUIPMENT_ADVANCED_REFINE), so one 2부-day value can be copied to both sides, plus BRACELET_EFFECT, which the api has
// no name for. An empty list changes nothing; an unknown name is ignored (and warned about once, lib/tools/flags);
// nothing here can reach 깨달음 (KARMA_LEVEL is its karma level only, the tree's points stay).
import type { Change } from "./model";

export const SIM_REMOVABLE = [
  "EQUIPMENT_QUALITY",
  "POLISH",
  "ABILITY_STONE",
  "KARMA_LEVEL",
  "BRACELET_EFFECT",
  "EQUIPMENT_ADVANCED_REFINE",
] as const;
export type SimRemovable = (typeof SIM_REMOVABLE)[number];

const names = (raw: string | null | undefined) =>
  (raw ?? "")
    .split(/[\s,]+/)
    .map((name) => name.trim().toUpperCase())
    .filter(Boolean);

/** The listed names this simulator knows, in its own order, once each (comma or space separated, any case). */
export function parseSimRemovedKinds(raw: string | null | undefined): SimRemovable[] {
  const asked = new Set(names(raw));
  return SIM_REMOVABLE.filter((kind) => asked.has(kind));
}

/** The listed names it does not know (ignored; the server warns about them once). */
export function unknownSimRemovedKinds(raw: string | null | undefined): string[] {
  return [...new Set(names(raw))].filter((name) => !(SIM_REMOVABLE as readonly string[]).includes(name));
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
