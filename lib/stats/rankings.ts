// Character ranking list (backend #100 /rankings): 랭킹 over the
// characters LOAKraken has observed. Hidden characters are never listed.

import type { components } from "../api/rankings-schema";
import { isGameUpdate } from "../api/game-update";

import { conditionsKey, parseStatsQuery, statsSearch, type Metric, type StatsQuery } from "./model";
import { classesOfGroup, isClassGroup, type CLASS_GROUPS } from "./class-groups";

type Schemas = components["schemas"];
export type RankingEnvelope = Schemas["ApiResponseStatsRankingResponse"];
export type Ranking = Schemas["StatsRankingResponse"];
export type RankedCharacter = Schemas["StatsRankedCharacterResponse"];
export type EfficiencyEnvelope = Schemas["ApiResponseStatsEfficiencyRankingResponse"];
export type EfficiencyRanking = Schemas["StatsEfficiencyRankingResponse"];
export type EfficiencyRow = Schemas["StatsEfficiencyRankedCharacterResponse"];

/**
 * A 팔찌 · 젬 효율 랭킹 the 2부 hold emptied (CP_KILL_CARD, api #1333: unavailableReasonCode GAME_UPDATE_UNSUPPORTED,
 * rows empty, population 0). Only that exact code; a missing field (an api before #1333, or the switch off) is
 * today's answer, so the screen is unchanged.
 */
export const efficiencyHeld = (ranking: Pick<EfficiencyRanking, "unavailableReasonCode"> | null | undefined) =>
  isGameUpdate(ranking?.unavailableReasonCode);

export const PAGE_SIZE = 50;
export const MAX_PAGE = 200;
/**
 * 직업 or 직업군 (M19, PM 총괄 12-01), never both: a group goes to the api as its classes, className repeated. In the
 * address it stays the group's name (classGroup=전사).
 */
export type RankingQuery = StatsQuery & {
  metric: Metric;
  page: number;
  className?: string;
  classGroup?: (typeof CLASS_GROUPS)[number];
  /**
   * 길드 (M19, api #1271): its exact name, never without a server (a guild name is unique per server; the api answers
   * 400 without one). The rows then carry guildName.
   */
  guild?: string;
};

const NAME = /^[\p{L}\p{N}]{1,32}$/u;

/** Filters plus metric (default combat power), page and class; null when invalid. */
export function parseRankingQuery(input: URLSearchParams): RankingQuery | null {
  const filters = new URLSearchParams(input);
  for (const key of ["metric", "page", "className", "classGroup", "guild", "width", "percentileOf"]) filters.delete(key);
  const base = parseStatsQuery(filters);
  if (!base) return null;
  const metric = input.get("metric") ?? "COMBAT_POWER";
  if (metric !== "COMBAT_POWER" && metric !== "ITEM_LEVEL") return null;
  const pageText = input.get("page") ?? "1";
  const page = /^\d{1,3}$/.test(pageText) ? Number(pageText) : NaN;
  if (!(page >= 1 && page <= MAX_PAGE)) return null;
  const className = input.get("className") || undefined;
  if (className && !NAME.test(className)) return null;
  // A group name we do not know is invalid; with a class too (a hand-made link), the class wins.
  const group = input.get("classGroup") || undefined;
  if (group && !isClassGroup(group)) return null;
  const classGroup = className ? undefined : (group as RankingQuery["classGroup"]);
  // A guild only with a server (a link without one drops it rather than asking the api for a 400).
  const guildText = input.get("guild")?.trim() || undefined;
  if (guildText && !NAME.test(guildText)) return null;
  const guild = base.server ? guildText : undefined;
  return { ...base, metric, page, ...(className && { className }), ...(classGroup && { classGroup }), ...(guild && { guild }) };
}

/** The api's parameters for a query: the page's own, with a 직업군 sent as its classes (className repeated). */
export function rankingApiSearch(query: RankingQuery) {
  const out = rankingSearch(query);
  if (query.classGroup) {
    out.delete("classGroup");
    for (const name of classesOfGroup(query.classGroup)) out.append("className", name);
  }
  return out;
}

export function rankingSearch(query: RankingQuery) {
  const { page, metric, className, classGroup, guild, ...filters } = query;
  const out = statsSearch(filters);
  if (metric !== "COMBAT_POWER") out.set("metric", metric);
  if (className) out.set("className", className);
  if (classGroup) out.set("classGroup", classGroup);
  if (guild) out.set("guild", guild);
  if (page > 1) out.set("page", String(page));
  return out;
}

/** The api's default conditions (StatsConditions.defaults): 30 days, item level from 1640. */
const DEFAULT_DAYS = 30;
const DEFAULT_ITEM_LEVEL_MIN = 1640;

/**
 * Whether the api compares this ranking view with yesterday's daily snapshot (api #1287, StatsQueryService.
 * snapshotColumn): every condition at its default, or only one server, or only one class changed. Decided from the
 * request at input time, so the rank-change slot is held (or not) before the answer and a filter change never widens
 * the table afterwards (PM 총괄 12-02). The api still decides whether yesterday exists (meta.previousSnapshotDate).
 */
export function comparesWithYesterday(query: RankingQuery): boolean {
  const { server, className, classGroup, guild, role, activeDays, itemLevelMin, itemLevelMax, combatPowerMin, combatPowerMax, representativeOnly } =
    query;
  if (classGroup || guild || role || representativeOnly) return false;
  if (activeDays != null && activeDays !== DEFAULT_DAYS) return false;
  if (itemLevelMin != null && itemLevelMin !== DEFAULT_ITEM_LEVEL_MIN) return false;
  if (itemLevelMax != null || combatPowerMin != null || combatPowerMax != null) return false;
  return !(server && className);
}

/**
 * A row's change since yesterday (api #1287: previousRank − rank, up positive), or what to say instead: 'new' when the
 * view compares and the row was not ranked yesterday. null when nothing is said (the view does not compare, or the
 * answer has no yesterday).
 */
export function rankChange(
  row: { rank: number; previousRank?: number | null },
  previousSnapshotDate: string | null | undefined,
): number | "new" | null {
  if (!previousSnapshotDate) return null;
  return row.previousRank == null ? "new" : row.previousRank - row.rank;
}

/** "12월 1일": the day a ranking was compared with (meta.previousSnapshotDate, a KST yyyy-MM-dd), as said under the table. */
export function compareDayText(day: string): string {
  const [, month, date] = day.split("-").map(Number);
  return `${month}월 ${date}일`;
}

/** 팔찌 효율 · 젬 효율 랭킹 (api #444, checklist L38·L39). */
export const EFFICIENCY_KINDS = {
  bracelets: { path: "/api/v1/rankings/bracelets", label: "팔찌", value: "팔찌 효율" },
  gems: { path: "/api/v1/rankings/ark-grid-gems", label: "젬", value: "젬 효율" },
} as const;
export type EfficiencyKind = keyof typeof EFFICIENCY_KINDS;

/** The efficiency ranking's query key: the page fills it on the server, the view reads it. */
export const efficiencyKey = (kind: EfficiencyKind, query: EfficiencyQuery) =>
  ["efficiency-ranking", kind, conditionsKey(efficiencySearch(kind, query))] as const;

/**
 * What the ranked value means, by the answer's ruleVersion (api #647): the
 * real definition (bracelet-real-* / ark-grid-real-*) is the character
 * screen's own efficiency; any other version is the combat power one.
 */
export function efficiencyDefinition(kind: EfficiencyKind, ruleVersion: string) {
  const real = /^(bracelet|ark-grid)-real-/.test(ruleVersion);
  if (kind === "bracelets")
    return real
      ? "팔찌 효율은 팔찌가 딜을 몇 % 올려 주는지예요. 캐릭터 화면의 팔찌 효율과 같은 값이에요."
      : "팔찌 효율은 팔찌가 전투력을 몇 % 올려 주는지예요. 팔찌를 뺀 전투력과 비교했어요.";
  return real
    ? "젬 효율은 아크 그리드 젬(옵션·코어 포인트)이 딜을 몇 % 올려 주는지예요. 캐릭터 화면의 아크 그리드 효율과 같은 값이에요."
    : "젬 효율은 아크 그리드 젬 옵션이 전투력을 몇 % 올려 주는지예요(코어 제외). 젬 옵션을 뺀 전투력과 비교했어요.";
}
/** The character ranking's filters without its metric (efficiency is the order). */
export type EfficiencyQuery = Omit<RankingQuery, "metric">;

/** From a shared link; invalid values fall back to the defaults. */
export function parseEfficiencyQuery(input: URLSearchParams): EfficiencyQuery {
  const params = new URLSearchParams(input);
  params.delete("type");
  params.delete("metric");
  // 직업군 is the character board's (its api takes className repeated); the efficiency boards keep one class.
  params.delete("classGroup");
  params.delete("guild");
  const parsed = parseRankingQuery(params);
  if (!parsed) return { page: 1 };
  const { metric: _metric, ...rest } = parsed;
  void _metric;
  return rest;
}

/** The screen's own parameters (type kept), defaults left out. */
export function efficiencySearch(kind: EfficiencyKind, query: EfficiencyQuery) {
  const out = rankingSearch({ ...query, metric: "COMBAT_POWER" });
  out.set("type", kind);
  return out;
}

/** "+25 · 엘라 2단계", "+25", "엘라 2단계" or null (shown as '-'). */
export function estherText(weapon: RankedCharacter["estherWeapon"] | undefined) {
  if (!weapon) return null;
  const parts = [
    weapon.refineLevel != null ? `+${weapon.refineLevel}` : null,
    weapon.ellaStage != null ? `엘라 ${weapon.ellaStage}단계` : null,
  ].filter(Boolean);
  return parts.length ? parts.join(" · ") : null;
}

// The ranking table's 아크 패시브 column (#1138, PM 총괄 11-19): its header says 진화·깨달음·도약 and every cell
// shows the three numbers in that order, so a 12-character name and every other value fit at 1280 without a
// scroll. The names stay in the header (touch has no hover); the cell's label and title say them in full.
const ARK_PASSIVE_SLOTS = [
  ["evolution", "진화"],
  ["enlightenment", "깨달음"],
  ["leap", "도약"],
] as const;

/**
 * The slots shown: all three, or on 2부 day (WEB_REMOVED_KINDS EVOLUTION / LEAP) without the trees the update removes.
 * 깨달음 is always there.
 */
export function arkPassiveSlots(removed: readonly string[] = []) {
  if (!removed.includes("EVOLUTION") && !removed.includes("LEAP")) return ARK_PASSIVE_SLOTS;
  return ARK_PASSIVE_SLOTS.filter(
    ([key]) => !(key === "evolution" && removed.includes("EVOLUTION")) && !(key === "leap" && removed.includes("LEAP")),
  );
}

/** Where the 에스더 무기 column sits among the table's eleven (순위 … 직업 각인, 에스더 무기, 상위). */
const ESTHER_COLUMN = 9;

/** The 에스더 무기 column is drawn unless WEB_REMOVED_KINDS lists ESTHER_WEAPON (2부 day, only if the update note says so). */
export const showsEstherColumn = (removed: readonly string[] = []) => !removed.includes("ESTHER_WEAPON");

/** The table's column widths without the columns 2부 day removes (ESTHER_WEAPON: the 에스더 무기 one); none: as given. */
export function rankingWidths(widths: readonly number[], removed: readonly string[] = []) {
  return showsEstherColumn(removed) ? widths : widths.filter((_, i) => i !== ESTHER_COLUMN);
}

/** The column's header: "진화·깨달음·도약", or the slots left on 2부 day. */
export function arkPassiveHeader(removed: readonly string[] = []) {
  return arkPassiveSlots(removed)
    .map(([, name]) => name)
    .join("·");
}

/** "140 · 101 · 70": the shown slots in 진화·깨달음·도약 order, "-" for a missing one; null when none is known. */
export function arkPassiveNumbers(points: RankedCharacter["arkPassivePoints"] | undefined, removed: readonly string[] = []) {
  const slots = arkPassiveSlots(removed);
  if (!points || slots.every(([key]) => points[key] == null)) return null;
  return slots.map(([key]) => (points[key] == null ? "-" : String(points[key]))).join(" · ");
}

/** The same in words for the cell's label and title: "진화 140, 깨달음 101, 도약 70" ("정보 없음" for a missing one). */
export function arkPassiveLabel(points: RankedCharacter["arkPassivePoints"] | undefined, removed: readonly string[] = []) {
  const slots = arkPassiveSlots(removed);
  if (!points || slots.every(([key]) => points[key] == null)) return null;
  return slots.map(([key, name]) => `${name} ${points[key] == null ? "정보 없음" : points[key]}`).join(", ");
}
