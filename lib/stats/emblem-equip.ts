// 휘장 장착 통계 (api #697 · #1291, PM 총괄 12-02 Wave C #19): of the public characters whose profile (with its 휘장)
// LOAKraken saw in the window, how many wear each 휘장. The official profile has no 휘장 name, only its official icon
// address, which is the key; only worn 휘장 are known. A character can wear several, so the shares can add up past
// 100%. The api hides 휘장 worn by fewer than 5 characters (their sum in `hidden`, character-휘장 pairs, not people) and
// lists at most `limit`. The screen follows EMBLEM_STATS (lib/tools/flags.ts).

import type { components } from "../api/emblem-equip-schema";

type Schemas = components["schemas"];
export type EmblemEquipEnvelope = Schemas["ApiResponseEmblemEquipResponse"];
export type EmblemEquip = Schemas["EmblemEquipResponse"];
export type EquippedEmblem = Schemas["EquippedEmblemResponse"];

/** Only the server and the window apply (the api has no other condition); the api's default limit (20). */
export type EmblemEquipQuery = { server?: string; activeDays?: 7 | 30 | 90 };

const SERVER = /^[\p{L}\p{N}]+$/u;

/** From the stats screen's own filters: the server and the window only. */
export function emblemEquipQuery(input: { server?: string; activeDays?: number }): EmblemEquipQuery {
  const server = input.server?.trim();
  const days = input.activeDays;
  return {
    server: server && server.length <= 16 && SERVER.test(server) ? server : undefined,
    activeDays: days === 7 || days === 30 || days === 90 ? days : undefined,
  };
}

export function emblemEquipSearch(query: EmblemEquipQuery) {
  const out = new URLSearchParams();
  if (query.server) out.set("server", query.server);
  if (query.activeDays) out.set("activeDays", String(query.activeDays));
  return out;
}

/** The 휘장 listed (the api's kinds over the minimum, up to its limit) and the hidden ones' share, as one line's numbers. */
export function emblemSummary(data: EmblemEquip) {
  return {
    kinds: data.emblems.length,
    population: data.meta.population,
    without: data.withoutEmblem,
    hidden: data.hidden?.characters ? data.hidden : null,
  };
}
