// 스펙업 '재화 가치' (backlog row 8, api #1162 freeCurrencies): materials the player already has, counted as 0 gold in
// the costs and in 1만 골드당 전투력. Eight groups, in the api's own order; gold is never free and silver is not part of
// spec-up costs (PM 총괄 11-29), so neither is offered. The api may add groups later: the web sends only these, and
// reads the list's echo as an open list (an unknown group is ignored, never an error).
import type { UrlCodec } from "../tools/url-state";

export const FREE_CURRENCIES = [
  { id: "SHARD", label: "운명의 파편" },
  { id: "LAVA_BREATH", label: "용암의 숨결" },
  { id: "GLACIER_BREATH", label: "빙하의 숨결" },
  { id: "BOOK", label: "재련 책" },
  { id: "FUSION", label: "융화 재료" },
  { id: "DESTRUCTION", label: "파괴석" },
  { id: "GUARDIAN", label: "수호석" },
  { id: "LEAPSTONE", label: "돌파석" },
] as const;

export type FreeCurrency = (typeof FREE_CURRENCIES)[number]["id"];
const KNOWN: readonly string[] = FREE_CURRENCIES.map((c) => c.id);

/** The known groups among `values`, once each, in the api's order (anything else is dropped). */
export function knownFree(values: Iterable<unknown>): FreeCurrency[] {
  const asked = new Set<unknown>(values);
  return FREE_CURRENCIES.map((c) => c.id).filter((id) => asked.has(id));
}

/** A comma list (the address, a request) read the same way: known groups only, in order. */
export const parseFree = (raw: string | null | undefined): FreeCurrency[] => (raw ? knownFree(raw.split(",")) : []);

/** The request value: the groups in the api's order, comma-joined without spaces; none chosen = no param (null). */
export const freeParam = (free: readonly string[]): string | null => {
  const known = knownFree(free);
  return known.length ? known.join(",") : null;
};

/** The list's echo (`freeCurrencies`, open list): the groups this screen knows, in order. */
export const freeEcho = (echo: unknown): FreeCurrency[] => (Array.isArray(echo) ? knownFree(echo) : []);

/** The address codec: an empty choice leaves the address (the default), an unknown group in a link is dropped. */
export const freeCodec: UrlCodec<FreeCurrency[]> = {
  parse: (raw) => parseFree(raw),
  format: (free) => freeParam(free) ?? "",
};

/**
 * The chosen groups by name, in order, with the object particle the last name takes: "운명의 파편, 융화 재료를"
 * (read out when the list re-sorts, #2033: naming them tells two choices apart).
 */
export function freeNames(free: readonly string[]): string {
  const known = new Set(knownFree(free));
  const names = FREE_CURRENCIES.filter((c) => known.has(c.id)).map((c) => c.label);
  const last = names.at(-1) ?? "";
  const code = last.charCodeAt(last.length - 1) - 0xac00;
  // A final consonant (받침) takes 을, an open syllable 를.
  const particle = code >= 0 && code < 11172 && code % 28 !== 0 ? "을" : "를";
  return names.length ? `${names.join(", ")}${particle}` : "";
}

export const isKnownFree =(value: string): value is FreeCurrency => KNOWN.includes(value);
