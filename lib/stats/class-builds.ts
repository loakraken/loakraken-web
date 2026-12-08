// Class builds (backend #468·#470, checklist M12 직업 통계): for one class,
// what its observed characters wear by their last equipment summary — class
// engravings, engraving sets and single engravings, ark passive points, tier 4
// gem levels, card sets, the main combat stat and the bracelet stats. Counts are
// over LOAKraken's sample (processing-stop characters excluded), never the game.

import type { components } from "../api/class-builds-schema";

type Schemas = components["schemas"];
export type ClassBuildsEnvelope = Schemas["ApiResponseClassBuildsResponse"];
export type ClassBuilds = Schemas["ClassBuildsResponse"];
export type ClassBuildHidden = Schemas["ClassBuildHidden"];
export type ClassBuildDetails = Schemas["ClassBuildDetails"];

/** A core's own name: what follows '<kind>의 <slot> 코어 : ' in the official name (the slot is the section's title). */
export const coreOwnName = (name: string) => name.replace(/^.*?:\s*/, "");

/** "질서의 해 코어": a core slot's section title, from the api's kind and position (api #1283, details.arkGridCores). */
export const coreSlotTitle = (slot: { kind: string; position: string }) => `${slot.kind}의 ${slot.position} 코어`;

/**
 * One core combination (api #1283 arkGridCoreCombos.cells[].cores: the 6 slots in 질서 해·달·별, 혼돈 해·달·별 order,
 * null = an empty slot) as one line: "질서 A · B · C / 혼돈 D · 없음 · F"; every slot empty → "코어 없음".
 */
export function coreComboLabel(cores: readonly (string | null)[]): string {
  if (cores.every((core) => core == null)) return "코어 없음";
  const part = (from: number) =>
    cores
      .slice(from, from + 3)
      .map((core) => (core == null ? "없음" : coreOwnName(core)))
      .join(" · ");
  return `질서 ${part(0)} / 혼돈 ${part(3)}`;
}
// --- 스킬 (PM 총괄 12-02 (c)): details.skills · skillDetails -----------------------------------------

export type ClassBuildSkillDetail = Schemas["ClassBuildSkillDetail"];
type TripodCell = Schemas["ClassBuildTripodCell"];

/** The skill named in the address (`?skill=`): only compared with the answer's skill names, never sent to the api. */
export function parseSkillParam(value: string | null | undefined): string | undefined {
  const skill = value?.trim();
  return skill && skill.length <= 40 ? skill : undefined;
}

/** The skill to show: the address's when this answer has it, else the first (the most picked, skills.cells order). */
export const pickSkill = (details: readonly ClassBuildSkillDetail[], wanted: string | undefined) =>
  details.find((detail) => detail.skill === wanted) ?? details[0];

/**
 * A skill's tripods grouped by tier as the api sends them, in tier order ('1단계', '2단계', …; any tier number the api
 * adds reads the same way), a cell with no tier last as '단계 정보 없음'. Each group keeps the api's cell order.
 */
export function tripodTiers(cells: readonly TripodCell[]): { title: string; cells: TripodCell[] }[] {
  const tiers = [...new Set(cells.map((cell) => cell.tier))].sort((a, b) => (a == null ? 1 : b == null ? -1 : a - b));
  return tiers.map((tier) => ({
    title: tier == null ? "단계 정보 없음" : `${tier}단계`,
    cells: cells.filter((cell) => cell.tier === tier),
  }));
}

/** One character's cells in the statistics (api #498): the same item names and keys. */
export type ClassBuildCellsEnvelope = Schemas["ApiResponseClassBuildCellsResponse"];
export type ClassBuildCellsResult = Schemas["ClassBuildCellsResponse"];
export type ClassBuildCells = Schemas["ClassBuildCells"];

export const BUILD_DAYS = [7, 30, 90] as const;
export type BuildDays = (typeof BUILD_DAYS)[number];

/** The six combat stats, in the statistics' fixed order. */
export const COMBAT_STATS = ["치명", "특화", "신속", "제압", "인내", "숙련"] as const;
const isCombatStat = (value: string) => (COMBAT_STATS as readonly string[]).includes(value);

/**
 * The combat stats an answer counts, in its order (api `combatStats`): from the 2부 data on 치명·특화·신속 only. An older
 * api sends none: the six, as before.
 */
export const statsInPlay = (data: { combatStats?: string[] } | null | undefined): readonly string[] =>
  data?.combatStats ?? COMBAT_STATS;

/**
 * A stat fix the answer no longer has (an old link's 제압 after 2부): taken out of the fix, so the page asks again without
 * it rather than showing an empty count, and named for the page's line. With no list (an older api) nothing goes.
 */
export function dropGoneStats(
  fix: BuildFix | undefined,
  combatStats: readonly string[] | undefined,
): { fix: BuildFix | undefined; gone: string[] } {
  if (!fix || !combatStats) return { fix, gone: [] };
  const gone = [...(fix.topStat ? [fix.topStat] : []), ...fix.bracelet].filter((stat) => !combatStats.includes(stat));
  if (!gone.length) return { fix, gone };
  const next: BuildFix = {
    ...fix,
    topStat: fix.topStat && combatStats.includes(fix.topStat) ? fix.topStat : undefined,
    bracelet: fix.bracelet.filter((stat) => combatStats.includes(stat)),
  };
  return { fix: fixCount(next) ? next : undefined, gone: [...new Set(gone)] };
}

/** The page's line for the stat fixes it took out. */
export const goneStatsText = (gone: readonly string[]) =>
  `게임 업데이트로 없어진 ${gone.join("·")} 고정은 뺐어요`;

/**
 * 고정 (M26 stage 2, api #503): keep only the characters that use these
 * settings and count every section again. Engravings and bracelet stats may
 * be several (each one a fix); the rest one each. Three fixes at most.
 */
export type BuildFix = {
  engravings: string[];
  cardSet?: string;
  topStat?: string;
  evolution?: number;
  enlightenment?: number;
  leap?: number;
  bracelet: string[];
};
export const MAX_FIXES = 3;
export type FixPoint = "evolution" | "enlightenment" | "leap";
/** One fix as the sections offer it: which item, which value. */
export type FixItem =
  | { kind: "engraving" | "bracelet"; value: string }
  | { kind: "cardSet" | "topStat"; value: string }
  | { kind: FixPoint; value: number };

export const NO_FIX: BuildFix = { engravings: [], bracelet: [] };
export const fixCount = (fix: BuildFix | undefined) =>
  !fix
    ? 0
    : fix.engravings.length +
      fix.bracelet.length +
      [fix.cardSet, fix.topStat, fix.evolution, fix.enlightenment, fix.leap].filter((value) => value != null).length;

export function hasFix(fix: BuildFix | undefined, item: FixItem) {
  if (!fix) return false;
  if (item.kind === "engraving") return fix.engravings.includes(item.value);
  if (item.kind === "bracelet") return fix.bracelet.includes(item.value);
  return fix[item.kind] === item.value;
}

/** Fixed or freed; adding past three changes nothing (the page says why). */
export function toggleFix(fix: BuildFix | undefined, item: FixItem): BuildFix {
  const base = fix ?? NO_FIX;
  const on = hasFix(base, item);
  if (!on && fixCount(base) >= MAX_FIXES) return base;
  if (item.kind === "engraving" || item.kind === "bracelet") {
    const key = item.kind === "engraving" ? "engravings" : "bracelet";
    return { ...base, [key]: on ? base[key].filter((v) => v !== item.value) : [...base[key], item.value] };
  }
  return { ...base, [item.kind]: on ? undefined : item.value };
}

/** Each fix in words, in the order the sections show them. */
export function fixItems(fix: BuildFix | undefined): (FixItem & { label: string })[] {
  if (!fix) return [];
  const points = { evolution: "진화", enlightenment: "깨달음", leap: "도약" } as const;
  return [
    ...fix.engravings.map((value) => ({ kind: "engraving" as const, value, label: value })),
    ...(fix.topStat ? [{ kind: "topStat" as const, value: fix.topStat, label: `주력 ${fix.topStat}` }] : []),
    ...(["evolution", "enlightenment", "leap"] as const).flatMap((kind) =>
      fix[kind] != null ? [{ kind, value: fix[kind]!, label: `${points[kind]} ${fix[kind]}` }] : [],
    ),
    ...(fix.cardSet ? [{ kind: "cardSet" as const, value: fix.cardSet, label: fix.cardSet }] : []),
    ...fix.bracelet.map((value) => ({ kind: "bracelet" as const, value, label: `팔찌 ${value}` })),
  ];
}

export type ClassBuildsQuery = { className: string; classEngraving?: string; activeDays: BuildDays; fix?: BuildFix };

/** Official class names are letters only (backend: 1~16). */
export const isClassName = (value: string) => value.length >= 1 && value.length <= 16 && /^\p{L}+$/u.test(value);
const isEngraving = (value: string) => value.length >= 1 && value.length <= 32 && /^[\p{L}\p{N} ]+$/u.test(value);
const isCardSet = (value: string) => value.length >= 1 && value.length <= 40 && /^[\p{L}\p{N} ]+$/u.test(value);
const point = (value: string | null) => {
  if (value == null || !/^\d{1,3}$/.test(value.trim())) return undefined;
  const n = Number(value);
  return n <= 300 ? n : undefined;
};

/**
 * The fixes in an address: the ones the backend takes, unique, the first three. On 2부 day (WEB_REMOVED_KINDS
 * EVOLUTION / LEAP) an old link's 진화 / 도약 point fix is dropped with its section; 깨달음's always stays. CARD (2부
 * extension) drops a 카드 세트 fix the same way.
 */
function parseFix(input: URLSearchParams, removed: readonly string[]): BuildFix | undefined {
  const gone = (kind: FixPoint) =>
    (kind === "evolution" && removed.includes("EVOLUTION")) || (kind === "leap" && removed.includes("LEAP"));
  const all = (key: string, valid: (value: string) => boolean) => [
    ...new Set(input.getAll(key).map((value) => value.trim()).filter(valid)),
  ];
  const one = (key: string, valid: (value: string) => boolean) => {
    const value = input.get(key)?.trim();
    return value && valid(value) ? value : undefined;
  };
  let fix: BuildFix = NO_FIX;
  const items: FixItem[] = [
    ...all("fixEngraving", isEngraving).map((value) => ({ kind: "engraving" as const, value })),
    ...[one("fixTopStat", isCombatStat)].flatMap((value) => (value ? [{ kind: "topStat" as const, value }] : [])),
    ...(["evolution", "enlightenment", "leap"] as const).flatMap((kind) => {
      if (gone(kind)) return [];
      const value = point(input.get(`fix${kind[0].toUpperCase()}${kind.slice(1)}`));
      return value != null ? [{ kind, value }] : [];
    }),
    ...[removed.includes("CARD") ? undefined : one("fixCardSet", isCardSet)].flatMap((value) =>
      value ? [{ kind: "cardSet" as const, value }] : [],
    ),
    ...all("fixBracelet", isCombatStat).map((value) => ({ kind: "bracelet" as const, value })),
  ];
  for (const item of items) fix = toggleFix(fix, item);
  return fixCount(fix) ? fix : undefined;
}

/** The page's description; with CARD listed (2부 extension) it no longer names 카드 세트. */
export function classStatsDescription(className: string, removed: readonly string[] = []) {
  const cards = removed.includes("CARD") ? "" : "카드 세트, ";
  return `LOAKraken이 확인한 로스트아크 ${className} 캐릭터의 직업 각인, 각인 조합, 아크 패시브 포인트, 보석, ${cards}주력 특성과 팔찌 특성 통계예요.`;
}

/** The fixes as address (and backend) parameters, in a stable order. */
export function setFix(out: URLSearchParams, fix: BuildFix | undefined) {
  if (!fix) return;
  for (const name of fix.engravings) out.append("fixEngraving", name);
  if (fix.cardSet) out.set("fixCardSet", fix.cardSet);
  if (fix.topStat) out.set("fixTopStat", fix.topStat);
  if (fix.evolution != null) out.set("fixEvolution", String(fix.evolution));
  if (fix.enlightenment != null) out.set("fixEnlightenment", String(fix.enlightenment));
  if (fix.leap != null) out.set("fixLeap", String(fix.leap));
  for (const stat of fix.bracelet) out.append("fixBracelet", stat);
}

/**
 * From the page address; unknown values fall back to every class engraving, 30 days and no fix. `removed` is
 * WEB_REMOVED_KINDS (empty: as before).
 */
export function parseClassBuildsQuery(
  className: string,
  input: URLSearchParams,
  removed: readonly string[] = [],
): ClassBuildsQuery | null {
  if (!isClassName(className)) return null;
  const engraving = input.get("classEngraving")?.trim();
  const days = Number(input.get("activeDays") ?? 30);
  const fix = parseFix(input, removed);
  return {
    className,
    classEngraving: engraving && isEngraving(engraving) ? engraving : undefined,
    activeDays: (BUILD_DAYS as readonly number[]).includes(days) ? (days as BuildDays) : 30,
    ...(fix ? { fix } : {}),
  };
}

/** The page's own parameters (the class is in the path); defaults left out. */
export function classBuildsSearch(query: ClassBuildsQuery) {
  const out = new URLSearchParams();
  if (query.classEngraving) out.set("classEngraving", query.classEngraving);
  if (query.activeDays !== 30) out.set("activeDays", String(query.activeDays));
  setFix(out, query.fix);
  return out;
}

export const classBuildsPath = (className: string, query?: Partial<ClassBuildsQuery>) => {
  const search = query ? classBuildsSearch({ className, activeDays: 30, ...query }).toString() : "";
  return `/stats/classes/${encodeURIComponent(className)}${search ? `?${search}` : ""}`;
};

/**
 * Sections where one character counts in several cells (engravings, bracelet
 * stats) and the gems (counted per gem) hide cells whose sum is not people:
 * those say only that small cells are hidden (PM-프론트 10-13).
 */
export function hiddenText(hidden: ClassBuildHidden | null | undefined, people: boolean) {
  if (!hidden || hidden.count <= 0) return null;
  return people ? `표본이 적은 항목 ${hidden.count.toLocaleString("ko-KR")}명은 숨김` : "표본이 적은 항목은 숨김";
}
export type RequestOptions = { fetcher?: typeof fetch; signal?: AbortSignal; timeoutMs?: number };

const fixKey = (fix: BuildFix | undefined) => {
  const out = new URLSearchParams();
  setFix(out, fix);
  return out.toString() || null;
};

export const classBuildsKey = (query: ClassBuildsQuery) =>
  ["class-builds", query.className, query.classEngraving ?? null, query.activeDays, fixKey(query.fix)] as const;

// --- 이 세팅을 쓰는 상위 30명 (api #503) ----------------------------------------

export type ClassBuildTopEnvelope = Schemas["ApiResponseClassBuildTopResponse"];
export type ClassBuildTop = Schemas["ClassBuildTopResponse"];

export const classBuildTopKey = (query: ClassBuildsQuery) => ["class-build-top", ...classBuildsKey(query).slice(1)] as const;

/** One character's cells: the class, the character and the recent-check days (the rest at the statistics' defaults). */
export type ClassBuildCellsQuery = { className: string; characterName: string; activeDays: BuildDays };

/** From the web route's address; null when the class, the name or the days are not ones the page sends. */
export function parseClassBuildCellsQuery(className: string, input: URLSearchParams): ClassBuildCellsQuery | null {
  const characterName = input.get("characterName")?.trim().normalize("NFC") ?? "";
  const days = Number(input.get("activeDays") ?? 30);
  if (!isClassName(className) || !/^[\p{L}\p{N}]{1,16}$/u.test(characterName)) return null;
  if (!(BUILD_DAYS as readonly number[]).includes(days)) return null;
  return { className, characterName, activeDays: days as BuildDays };
}

export const classBuildCellsSearch = (query: ClassBuildCellsQuery) =>
  new URLSearchParams({ characterName: query.characterName, activeDays: String(query.activeDays) });

export const classBuildCellsKey = (query: ClassBuildCellsQuery) =>
  ["class-build-cells", query.className, query.characterName, query.activeDays] as const;
