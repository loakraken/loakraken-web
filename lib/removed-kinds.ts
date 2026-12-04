// 2부 day on the web without a code change (WEB_REMOVED_KINDS, paired with the api's SPEC_UP_REMOVED_KINDS, api #1252):
// one list names what the update removes, and each page hides its part of it. The names are exactly the api's where it
// has one (EQUIPMENT_QUALITY, POLISH, ABILITY_STONE, KARMA_LEVEL, EQUIPMENT_ADVANCED_REFINE, EQUIPMENT_REFINE, ARM_GUARD,
// ENGRAVING_LEVEL), so one 2부-day value can be
// copied to both sides; the rest are web-only (the api has no such kind). An empty list changes nothing; an unknown
// name is ignored (warned about once, lib/tools/flags); nothing here can reach 깨달음.

export const WEB_REMOVABLE = [
  // The api's names.
  "EQUIPMENT_QUALITY",
  "POLISH",
  "ABILITY_STONE",
  "KARMA_LEVEL",
  "EQUIPMENT_ADVANCED_REFINE",
  // The api's names added for 2부 (PM 총괄 12-04): listed only if the update note removes them.
  "EQUIPMENT_REFINE",
  "ARM_GUARD",
  "ENGRAVING_LEVEL",
  // Web-only.
  "BRACELET_EFFECT",
  "EVOLUTION",
  "LEAP",
  "CUBE",
  "BLOODSTONE_SHOP",
  // 스킬 룬 (notice 13608): the 룬 part of 직업 통계's skill card; the tripods stay.
  "SKILL_RUNE",
  // 2부 extension (PM 총괄 12-04), listed only if the update note removes them. 에스더 무기: the rankings' 에스더 무기
  // column. 카드: 직업 통계's 카드 세트 section, its fix and its 대세 빌드 비교 row (the character page's own cards stay:
  // they are what the official API returns).
  "ESTHER_WEAPON",
  "CARD",
] as const;
export type WebRemovable = (typeof WEB_REMOVABLE)[number];

// The api's form (#1252): comma separated, exact upper-case names, spaces around a comma allowed. Anything else (a
// lower-case name, names split by spaces) is an unknown name, so one value behaves the same on both sides.
const names = (raw: string | null | undefined) =>
  (raw ?? "")
    .split(",")
    .map((name) => name.trim())
    .filter(Boolean);

/** The listed names the web knows, in its own order, once each. */
export function parseWebRemovedKinds(raw: string | null | undefined): WebRemovable[] {
  const asked = new Set(names(raw));
  return WEB_REMOVABLE.filter((kind) => asked.has(kind));
}

/** The listed names the web does not know (ignored; the server warns about them once). */
export function unknownWebRemovedKinds(raw: string | null | undefined): string[] {
  return [...new Set(names(raw))].filter((name) => !(WEB_REMOVABLE as readonly string[]).includes(name));
}
