// Statistics (B-3, backend #100): class and server statistics over the
// characters LOAKraken has observed — never the whole game population.

import type { components } from "../api/stats-schema";

type Schemas = components["schemas"];
export type StatsMeta = Schemas["StatsMetaResponse"];
export type SummaryEnvelope = Schemas["ApiResponseStatsSummaryResponse"];
export type ClassesEnvelope = Schemas["ApiResponseStatsClassesResponse"];
export type ServersEnvelope = Schemas["ApiResponseStatsServersResponse"];
export type DistributionEnvelope = Schemas["ApiResponseStatsDistributionResponse"];
export type Summary = Schemas["StatsSummaryResponse"];
export type ClassRow = Schemas["StatsClassRowResponse"];
/** Role split of the class sample (api #779; optional until that api ships). */
export type Composition = Schemas["StatsCompositionResponse"];
export type ServerRow = Schemas["StatsServerRowResponse"];
export type Distribution = Schemas["StatsDistributionResponse"];
export type Metric = Distribution["metric"];

/** The api's lowest item level when a request sends none (StatsConditions: no itemLevelMin is read as 1640). */
export const API_ITEM_LEVEL_MIN = 1640;

/**
 * The range pairs as the api checks them (min ≤ max), each with what the api reads for a missing minimum: an item-level
 * maximum alone under 1640 is inverted too (a hand-edited `?itemLevelMax=1600` answered 400).
 */
export const RANGE_PAIRS = [
  ["itemLevelMin", "itemLevelMax", API_ITEM_LEVEL_MIN],
  ["combatPowerMin", "combatPowerMax", undefined],
] as const;

/** Min above max, with the api's reading of a missing minimum already put in. */
export const rangeInverted = (min: number | undefined, max: number | undefined) => min != null && max != null && min > max;

export const STATS_VIEWS = ["summary", "classes", "servers", "distribution"] as const;
export type StatsView = (typeof STATS_VIEWS)[number];
export type StatsEnvelopes = {
  summary: SummaryEnvelope;
  classes: ClassesEnvelope;
  servers: ServersEnvelope;
  distribution: DistributionEnvelope;
};

/** Filters shared by every view, as the URL query of /stats and of the proxy. */
export type StatsQuery = {
  server?: string;
  role?: "DEALER" | "SUPPORT";
  activeDays?: 7 | 30 | 90;
  itemLevelMin?: number;
  itemLevelMax?: number;
  combatPowerMin?: number;
  combatPowerMax?: number;
  representativeOnly?: true;
  metric?: Metric;
  width?: number;
  percentileOf?: number;
};

const NAME = /^[\p{L}\p{N}]{1,32}$/u;
const number = (value: string | null, min: number, max: number) => {
  if (value == null || value.trim() === "") return undefined;
  const n = Number(value);
  return Number.isFinite(n) && n >= min && n <= max ? n : null;
};

/**
 * Parses and allow-lists the filters; null when any given value is invalid
 * (the proxy answers 400 without calling the backend). Unknown keys are dropped.
 */
export function parseStatsQuery(input: URLSearchParams): StatsQuery | null {
  const out: StatsQuery = {};
  const server = input.get("server");
  if (server) {
    if (!NAME.test(server)) return null;
    out.server = server;
  }
  const role = input.get("role");
  if (role) {
    if (role !== "DEALER" && role !== "SUPPORT") return null;
    out.role = role;
  }
  const days = input.get("activeDays");
  if (days) {
    if (!["7", "30", "90"].includes(days)) return null;
    out.activeDays = Number(days) as 7 | 30 | 90;
  }
  for (const [key, max] of [
    ["itemLevelMin", 2000],
    ["itemLevelMax", 2000],
    ["combatPowerMin", 100000],
    ["combatPowerMax", 100000],
  ] as const) {
    const value = number(input.get(key), 0, max);
    if (value === null) return null;
    if (value !== undefined) out[key] = value;
  }
  // An inverted range (a shared link, a hand-edited address) answers 400 on every
  // view: that pair is dropped, the other filters stay. A missing minimum is what the api reads for it (1640 for the
  // item level), so a maximum alone under it is inverted too.
  for (const [lo, hi, floor] of RANGE_PAIRS)
    if (rangeInverted(out[lo] ?? floor, out[hi])) {
      delete out[lo];
      delete out[hi];
    }
  if (input.get("representativeOnly") === "true") out.representativeOnly = true;
  const metric = input.get("metric");
  if (metric) {
    if (metric !== "COMBAT_POWER" && metric !== "ITEM_LEVEL") return null;
    out.metric = metric;
  }
  const width = number(input.get("width"), 0.01, 100000);
  if (width === null) return null;
  if (width !== undefined) out.width = width;
  const percentile = number(input.get("percentileOf"), 0, 100000);
  if (percentile === null) return null;
  if (percentile !== undefined) out.percentileOf = percentile;
  return out;
}

/**
 * A choice on the condition bar against a range left from the address (#2415): the bound just picked stays and the
 * other one of its pair is dropped, so the bar, the address and the request say the same thing. Without it the proxy
 * dropped the whole pair while the bar kept showing the pick, or the api answered 400 (a minimum cleared under a
 * maximum below 1640). A pair whose both bounds changed, or that still inverts against the api's default minimum, is
 * dropped whole, as on parseStatsQuery. The rankings boards keep their own keys around it (#2419).
 */
export function settleRanges<Q extends StatsQuery>(next: Q, prev: StatsQuery): Q {
  let out = next;
  for (const [lo, hi, floor] of RANGE_PAIRS) {
    if (!rangeInverted(out[lo] ?? floor, out[hi])) continue;
    out = { ...out };
    const loMoved = out[lo] !== prev[lo];
    const hiMoved = out[hi] !== prev[hi];
    if (loMoved && !hiMoved) delete out[hi];
    else if (hiMoved && !loMoved) delete out[lo];
    if (rangeInverted(out[lo] ?? floor, out[hi])) {
      delete out[lo];
      delete out[hi];
    }
  }
  return out;
}

export function statsSearch(query: StatsQuery) {
  const out = new URLSearchParams();
  for (const [key, value] of Object.entries(query))
    if (value !== undefined && value !== null) out.set(key, String(value));
  return out;
}

/**
 * Cache key for a set of conditions: the same conditions are one entry
 * however they were reached. Leaving 30 days (the backend default) out makes
 * the first screen (no activeDays) and "30일" picked again the same entry, so
 * going back shows the cached numbers at once (PM-프론트 #540 P2).
 */
export function conditionsKey(params: URLSearchParams) {
  const out = new URLSearchParams(params);
  if (out.get("activeDays") === "30") out.delete("activeDays");
  out.sort();
  return out.toString();
}
export const statsKey = (query: StatsQuery) => conditionsKey(statsSearch(query));

/**
 * The distribution tab's own choices, kept in the address so a reload or a
 * shared link shows the same screen: ?metric=ITEM_LEVEL (combat power is the
 * default), ?percentileOf=3200 (the typed value), ?view=table.
 */
export type DistributionView = { metric: Metric; percentileOf?: number; asTable: boolean };
const DISTRIBUTION_KEYS = ["metric", "percentileOf", "view"] as const;

/** Anything invalid falls back to the default for that choice only. */
export function parseDistributionView(input: URLSearchParams): DistributionView {
  const percentileOf = number(input.get("percentileOf"), 0, 100000);
  return {
    metric: input.get("metric") === "ITEM_LEVEL" ? "ITEM_LEVEL" : "COMBAT_POWER",
    ...(percentileOf != null ? { percentileOf } : {}),
    asTable: input.get("view") === "table",
  };
}

/** Writes the choices into `params` (defaults left out); other keys stay. */
export function writeDistributionView(view: DistributionView, params: URLSearchParams) {
  for (const key of DISTRIBUTION_KEYS) params.delete(key);
  if (view.metric !== "COMBAT_POWER") params.set("metric", view.metric);
  if (view.percentileOf != null) params.set("percentileOf", String(view.percentileOf));
  if (view.asTable) params.set("view", "table");
  return params;
}

/** The filter part of an address: the distribution tab's choices taken out. */
export function withoutDistributionView(params: URLSearchParams) {
  const out = new URLSearchParams(params);
  for (const key of [...DISTRIBUTION_KEYS, "width"]) out.delete(key);
  return out;
}

/** Bin width per metric on the distribution tab. */
export const DISTRIBUTION_WIDTH: Record<Metric, number> = { ITEM_LEVEL: 5, COMBAT_POWER: 100 };
/** The distribution tab's query key (the page fills the default one in the first HTML). */
export const distributionKey = (query: StatsQuery, metric: Metric, percentileOf?: number) =>
  ["stats", "distribution", statsKey(query), metric, percentileOf] as const;

const count = (n: number) => n.toLocaleString("ko-KR");
export const fixed = (n: number | null | undefined, digits = 2) =>
  n == null ? "-" : n.toLocaleString("ko-KR", { minimumFractionDigits: digits, maximumFractionDigits: digits });
export const whole = (n: number | null | undefined) =>
  n == null ? "-" : n.toLocaleString("ko-KR", { maximumFractionDigits: 0 });
export const percent = (n: number | null | undefined) =>
  n == null ? "-" : `${n.toLocaleString("ko-KR", { maximumFractionDigits: 1 })}%`;

/**
 * A population share, always one decimal so a column lines up ("8.7%",
 * "5.0%"); a small but non-zero share is "<0.1%", never a false "0%".
 */
export function share(n: number | null | undefined) {
  if (n == null) return "-";
  if (n > 0 && n < 0.05) return "<0.1%";
  return `${n.toLocaleString("ko-KR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;
}

/** The filters alone ("최근 30일 안에 확인 · 아이템 레벨 1,640 이상"), for under the basis line. */
export function sampleConditions(meta: StatsMeta) {
  return conditionsText(meta.conditions);
}

/** The filters in words, from any stats or rank response conditions. */
export function conditionsText(c: StatsMeta["conditions"]) {
  return conditionParts(c, "확인").join(" · ");
}

function conditionParts(c: StatsMeta["conditions"], seen: string) {
  const parts = [`최근 ${c.activeDays}일 안에 ${seen}`];
  if (c.itemLevelMin > 0) parts.push(`아이템 레벨 ${count(c.itemLevelMin)} 이상`);
  if (c.itemLevelMax != null) parts.push(`${count(c.itemLevelMax)} 이하`);
  if (c.server) parts.push(c.server);
  if (c.role) parts.push(c.role === "SUPPORT" ? "서포터" : "딜러");
  if (c.representativeOnly) parts.push("원정대 대표 캐릭터만");
  return parts;
}

/** The sample in words: who is counted, and that it is not the whole game. */
export function sampleText(meta: StatsMeta, unit: "character" | "roster" | "guild" = "character", tail = " 기준") {
  const seen = { character: "LOAKraken이 확인한 캐릭터", roster: "LOAKraken이 확인한 원정대", guild: "LOAKraken이 확인한 캐릭터로 묶은 길드" }[unit];
  const parts = conditionParts(meta.conditions, seen);
  // Right after '…원정대' / '…길드' the count needs no noun of its own ('원정대 1,240개', never '원정대 1,240개 원정대');
  // after a condition ('… · 루페온 1,240개 원정대') it keeps it, or the count would read as the server's.
  const counted = { character: "명", roster: parts.length > 1 ? "개 원정대" : "개", guild: parts.length > 1 ? "개 길드" : "개" }[unit];
  return `${parts.join(" · ")} ${count(meta.population)}${counted}${tail}`;
}

/** Shared scale for the class quantile bars: the widest p10…p90 span. */
/** A row with a combat power spread: a class row, or a best combat power row (L5). */
export type QuantileRow = { combatPower: ClassRow["combatPower"]; sampleStatus: ClassRow["sampleStatus"]; count: number };

export function quantileScale(rows: QuantileRow[]) {
  // Only full samples set the scale; a short row (median dot only) cannot stretch it.
  const ready = rows.flatMap((row) => (row.combatPower && row.sampleStatus === "READY" ? [row.combatPower] : []));
  if (!ready.length) return null;
  const min = Math.min(...ready.map((p) => p.p10));
  const max = Math.max(...ready.map((p) => p.p90));
  const span = max - min || 1;
  return (value: number) => ((value - min) / span) * 100;
}
