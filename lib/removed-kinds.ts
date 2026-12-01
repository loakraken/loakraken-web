// 2부 day on the web without a code change (WEB_REMOVED_KINDS, paired with the api's SPEC_UP_REMOVED_KINDS, api #1252):
// one list names what the update removes, and each page hides its part of it. The names are exactly the api's where it
// has one (EQUIPMENT_QUALITY, POLISH, ABILITY_STONE, KARMA_LEVEL, EQUIPMENT_ADVANCED_REFINE), so one 2부-day value can be
// copied to both sides; the rest are web-only (the api has no such kind). An empty list changes nothing; an unknown
// name is ignored (warned about once, lib/tools/flags); nothing here can reach 깨달음.

export const WEB_REMOVABLE = [
  // The api's names.
  "EQUIPMENT_QUALITY",
  "POLISH",
  "ABILITY_STONE",
  "KARMA_LEVEL",
  "EQUIPMENT_ADVANCED_REFINE",
  // Web-only.
  "BRACELET_EFFECT",
  "EVOLUTION",
  "LEAP",
  "CUBE",
  "BLOODSTONE_SHOP",
] as const;
export type WebRemovable = (typeof WEB_REMOVABLE)[number];

const names = (raw: string | null | undefined) =>
  (raw ?? "")
    .split(/[\s,]+/)
    .map((name) => name.trim().toUpperCase())
    .filter(Boolean);

/** The listed names the web knows, in its own order, once each (comma or space separated, any case). */
export function parseWebRemovedKinds(raw: string | null | undefined): WebRemovable[] {
  const asked = new Set(names(raw));
  return WEB_REMOVABLE.filter((kind) => asked.has(kind));
}

/** The listed names the web does not know (ignored; the server warns about them once). */
export function unknownWebRemovedKinds(raw: string | null | undefined): string[] {
  return [...new Set(names(raw))].filter((name) => !(WEB_REMOVABLE as readonly string[]).includes(name));
}
