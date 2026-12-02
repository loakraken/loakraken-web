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

/** The 5-wearer minimum of a shown 휘장 (api #1291's minCell, the class builds' rule). */
export const EMBLEM_MIN_CELL = 5;

/** Rows the tab's box is held for: the api's default limit (the web never asks for another). */
export const EMBLEM_LIMIT = 20;

/**
 * The rows to show. An api with #1291 already hides 휘장 worn by fewer than 5 (minCell present): its list as sent. An
 * api before it (prod until that release) lists them all, so the web drops those rows itself (PM-프론트 #2264 guard,
 * defence in depth) and says only that some were hidden: no sum or share of its own (the web counts nothing).
 */
export function shownEmblems(data: EmblemEquip): { rows: EquippedEmblem[]; droppedHere: boolean } {
  if ((data as Partial<EmblemEquip>).minCell != null) return { rows: data.emblems.slice(0, EMBLEM_LIMIT), droppedHere: false };
  const rows = data.emblems.filter((row) => row.characters >= EMBLEM_MIN_CELL);
  // Uncapped there too: the api's own default limit, so the reserved box (EMBLEM_LIMIT rows) always holds the list.
  return { rows: rows.slice(0, EMBLEM_LIMIT), droppedHere: rows.length < data.emblems.length };
}
