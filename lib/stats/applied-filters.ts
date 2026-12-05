// Which of the stats bar's filters a table used (api #1343, QA P2-1): the 칭호 and 휘장 answers name them in
// `appliedFilters` (request parameter names). The screen dims the bar's other filters on that tab, says they are not
// used here, and the count line names only the used ones (no '아이템 레벨 1,640 이상' over rosters it never cut by level).
// An api before #1343 sends no such field: both tables then used the server and the window only.

import type { StatsMeta, StatsQuery } from "./model";

/** What an answer without `appliedFilters` used: server and window (both tables before api #1343). */
export const SERVER_AND_DAYS: readonly string[] = ["server", "activeDays"];

/** The filters the answer says it used, or the server and window when it does not say (an older api). */
export function appliedFilters(answer: { appliedFilters?: readonly string[] } | null | undefined): ReadonlySet<string> {
  const sent = answer?.appliedFilters;
  return new Set(Array.isArray(sent) ? sent.filter((name) => typeof name === "string") : SERVER_AND_DAYS);
}

/** The answer's conditions with the unused ones at their 'none' value, so the count line never names them. */
export function appliedConditions(conditions: StatsMeta["conditions"], applied: ReadonlySet<string>): StatsMeta["conditions"] {
  const used = (name: string) => applied.has(name);
  return {
    ...conditions,
    server: used("server") ? conditions.server : null,
    role: used("role") ? conditions.role : null,
    className: used("className") ? conditions.className : null,
    itemLevelMin: used("itemLevelMin") ? conditions.itemLevelMin : 0,
    itemLevelMax: used("itemLevelMax") ? conditions.itemLevelMax : null,
    combatPowerMin: used("combatPowerMin") ? conditions.combatPowerMin : null,
    combatPowerMax: used("combatPowerMax") ? conditions.combatPowerMax : null,
    representativeOnly: used("representativeOnly") ? conditions.representativeOnly : false,
  };
}

/** The bar's filters other than server and window, by the parameters each one sends, in the bar's order. */
const BAR_FILTERS = [
  { label: "역할", names: ["role"] },
  { label: "아이템 레벨", names: ["itemLevelMin", "itemLevelMax"] },
  { label: "전투력", names: ["combatPowerMin", "combatPowerMax"] },
  { label: "대표 캐릭터", names: ["representativeOnly"] },
] as const;

/** Whether the bar's control for these parameters works on this table (no set known yet: it does). */
export const controlApplies = (applies: ReadonlySet<string> | undefined, ...names: string[]) =>
  !applies || names.some((name) => applies.has(name));

/**
 * The sentence for the filters this table does not use (' 역할·아이템 레벨·전투력·대표 캐릭터 조건은 이 표에 쓰지 않아요.'),
 * '' when it uses them all. It names every unused filter, set or not, so setting one more changes no word in place.
 */
export function unusedSentence(applied: ReadonlySet<string>) {
  const unused = BAR_FILTERS.filter((filter) => !filter.names.some((name) => applied.has(name))).map((filter) => filter.label);
  return unused.length ? ` ${unused.join("·")} 조건은 이 표에 쓰지 않아요.` : "";
}

/** Whether the query sets a filter this table does not use (the sentence is shown then). */
export function setButUnused(query: StatsQuery, applied: ReadonlySet<string>) {
  const set: [string, unknown][] = [
    ["role", query.role],
    ["itemLevelMin", query.itemLevelMin],
    ["itemLevelMax", query.itemLevelMax],
    ["combatPowerMin", query.combatPowerMin],
    ["combatPowerMax", query.combatPowerMax],
    ["representativeOnly", query.representativeOnly],
  ];
  return set.some(([name, value]) => value != null && !applied.has(name));
}
