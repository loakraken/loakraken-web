// 휘장 장착 통계 (api #697 · #1291, PM 총괄 12-02 Wave C #19): of the public characters whose profile (with its 휘장)
// LOAKraken saw in the window, how many wear each 휘장. The official profile has no 휘장 name, only its official icon
// address, which is the key; only worn 휘장 are known. A character can wear several, so the shares can add up past
// 100%. The api hides 휘장 worn by fewer than 5 characters (their sum in `hidden`, character-휘장 pairs, not people) and
// lists at most `limit`; an answer without that minimum fails validation (emblem-equip.backend.ts). The screen follows EMBLEM_STATS (lib/tools/flags.ts).

import type { components } from "../api/emblem-equip-schema";
import { RANGE_PAIRS, rangeInverted } from "./model";

type Schemas = components["schemas"];
export type EmblemEquipEnvelope = Schemas["ApiResponseEmblemEquipResponse"];
export type EmblemEquip = Schemas["EmblemEquipResponse"];
export type EquippedEmblem = Schemas["EquippedEmblemResponse"];

/**
 * The stats bar's filters (api #1343 uses them all; an api before it reads the server and the window and leaves the
 * rest, which its answer says by sending no `appliedFilters`); the api's default limit (20).
 */
export type EmblemEquipQuery = {
  server?: string;
  activeDays?: 7 | 30 | 90;
  role?: "DEALER" | "SUPPORT";
  itemLevelMin?: number;
  itemLevelMax?: number;
  combatPowerMin?: number;
  combatPowerMax?: number;
  representativeOnly?: true;
};

const SERVER = /^[\p{L}\p{N}]+$/u;
const within = (value: number | undefined, max: number) =>
  value != null && Number.isFinite(value) && value >= 0 && value <= max ? value : undefined;

/** From the stats screen's own filters (anything out of range left out; an inverted range drops that pair, as the bar). */
export function emblemEquipQuery(input: {
  server?: string;
  activeDays?: number;
  role?: string;
  itemLevelMin?: number;
  itemLevelMax?: number;
  combatPowerMin?: number;
  combatPowerMax?: number;
  representativeOnly?: boolean;
}): EmblemEquipQuery {
  const server = input.server?.trim();
  const days = input.activeDays;
  const out: EmblemEquipQuery = {
    server: server && server.length <= 16 && SERVER.test(server) ? server : undefined,
    activeDays: days === 7 || days === 30 || days === 90 ? days : undefined,
    role: input.role === "DEALER" || input.role === "SUPPORT" ? input.role : undefined,
    itemLevelMin: within(input.itemLevelMin, 2000),
    itemLevelMax: within(input.itemLevelMax, 2000),
    combatPowerMin: within(input.combatPowerMin, 100_000),
    combatPowerMax: within(input.combatPowerMax, 100_000),
    representativeOnly: input.representativeOnly === true ? true : undefined,
  };
  // As the api checks it: a missing item-level minimum is its 1640, so a maximum alone under it drops too.
  for (const [lo, hi, floor] of RANGE_PAIRS)
    if (rangeInverted(out[lo] ?? floor, out[hi])) out[lo] = out[hi] = undefined;
  return out;
}

/** Search parameters in one fixed order (the server and the window first, as before). */
export function emblemEquipSearch(query: EmblemEquipQuery) {
  const out = new URLSearchParams();
  if (query.server) out.set("server", query.server);
  if (query.activeDays) out.set("activeDays", String(query.activeDays));
  if (query.role) out.set("role", query.role);
  for (const key of ["itemLevelMin", "itemLevelMax", "combatPowerMin", "combatPowerMax"] as const)
    if (query[key] != null) out.set(key, String(query[key]));
  if (query.representativeOnly) out.set("representativeOnly", "true");
  return out;
}

/**
 * An answer the contract refuses (an api before #1291: no minimum fields) reads as 'not yet' — its own sentence, no
 * retry (pressing again cannot help, #2243) — while a network or 5xx failure keeps the stats problem with 다시 시도.
 */
export const emblemsNotYet = (code: string | undefined) => code === "INVALID_API_RESPONSE";

/** Rows the tab's box is held for: the api's default limit (the web never asks for another, and shows no more). */
export const EMBLEM_LIMIT = 20;
