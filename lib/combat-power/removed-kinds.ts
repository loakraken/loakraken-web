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
  // The 진화 / 도약 trees' point editors (web-only names, as on the statistics pages); 깨달음 is not one of them.
  "EVOLUTION",
  "LEAP",
  // 2부 extension (PM 총괄 12-04, the api's names): 재련 per item, the 팔 보호구 card, the 각인 levels (stones stay).
  "EQUIPMENT_REFINE",
  "ARM_GUARD",
  "ENGRAVING_LEVEL",
] as const;
export type SimRemovable = (typeof SIM_REMOVABLE)[number];

/** The ark passive tree a name removes (진화 / 도약); 깨달음 has none. */
export const REMOVED_TREE: Readonly<Record<string, SimRemovable>> = { 진화: "EVOLUTION", 도약: "LEAP" };

/** The simulator's kinds in the list, in its own order (other pages' names are left to them). */
export function parseSimRemovedKinds(raw: string | null | undefined): SimRemovable[] {
  const listed = new Set<string>(parseWebRemovedKinds(raw));
  return SIM_REMOVABLE.filter((kind) => listed.has(kind));
}

type PartsRows = {
  gear: readonly { refine: number | null; quality: number | null; advanced?: number | null }[];
  engravings?: readonly unknown[];
  armGuard?: unknown;
};

/**
 * The editable parts without what EQUIPMENT_REFINE / ARM_GUARD / ENGRAVING_LEVEL remove (2부 extension): no 재련 on a
 * gear row (a row with nothing else to edit goes: no '재련 —' left behind), no 팔 보호구, no 각인 levels (the stones
 * stay). None of the three listed: the very same object, so nothing changes.
 */
export function withoutRemovedParts<T extends PartsRows>(current: T, removed: readonly SimRemovable[]): T {
  const refine = removed.includes("EQUIPMENT_REFINE");
  const guard = removed.includes("ARM_GUARD");
  const engraving = removed.includes("ENGRAVING_LEVEL");
  if (!refine && !guard && !engraving) return current;
  return {
    ...current,
    gear: refine
      ? current.gear.flatMap((item) => (item.quality != null || item.advanced != null ? [{ ...item, refine: null }] : []))
      : current.gear,
    engravings: engraving ? [] : current.engravings,
    armGuard: guard ? null : current.armGuard,
  } as T;
}

/** A change the list removes (the proxy refuses it; the screen never makes one). */
export function isRemovedChange(
  change: Pick<Change, "kind"> & { karmaLevel?: number | null; tree?: string | null },
  removed: readonly SimRemovable[],
) {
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
    case "EQUIPMENT_REFINE":
      return has("EQUIPMENT_REFINE");
    case "ARM_GUARD":
      return has("ARM_GUARD");
    case "ENGRAVING_LEVEL":
      return has("ENGRAVING_LEVEL");
    case "ARK_PASSIVE_POINT": {
      // The 깨달음 karma level (KARMA_LEVEL), or a removed tree's points (진화 / 도약); 깨달음's points never.
      if (change.karmaLevel != null) return has("KARMA_LEVEL");
      const tree = change.tree ? REMOVED_TREE[change.tree] : undefined;
      return tree != null && has(tree);
    }
    default:
      return false;
  }
}
