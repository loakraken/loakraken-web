// 순위 기록 (api #1307): a character's daily rank — all, server, class — from the daily ranking snapshots, up to
// 35 days. The api sends built days only (date-ascending), so a day with no snapshot has no point and the chart
// draws nothing for it. 1 = top: the chart is flipped and the cells count a smaller number as better.
import type { components } from "../api/rank-history-schema";
import type { Step } from "./history";

type Schemas = components["schemas"];
export type RankHistoryEnvelope = Schemas["ApiResponseStatsRankHistoryResponse"];
/** One record day ('yyyy-MM-dd', KST) and its three ranks. */
export type RankHistoryPoint = Schemas["StatsRankHistoryPointResponse"];
export type RankHistoryMetric = "COMBAT_POWER" | "ITEM_LEVEL";
export type RankScopeKey = "rankAll" | "rankServer" | "rankClass";

/** The toggle over the panels, in the /rankings order and words (default first). */
export const RANK_HISTORY_METRICS: readonly { id: RankHistoryMetric; label: string }[] = [
  { id: "COMBAT_POWER", label: "전투력" },
  { id: "ITEM_LEVEL", label: "아이템 레벨" },
];
export const isRankHistoryMetric = (value: unknown): value is RankHistoryMetric =>
  value === "COMBAT_POWER" || value === "ITEM_LEVEL";

/** The three panels: the /rankings default view, the server-only view and the single-class view. */
export const RANK_SCOPES: readonly { key: RankScopeKey; label: string }[] = [
  { key: "rankAll", label: "전체 순위" },
  { key: "rankServer", label: "서버 순위" },
  { key: "rankClass", label: "직업 순위" },
];

/** One KST day: points further apart than this have a day with no record between them. */
export const RANK_DAY = 86_400_000;

/** A record day as the start of that day in KST. */
export const dayStart = (date: string) => Date.parse(`${date}T00:00:00+09:00`);

/** '1,234위'. */
export const rankText = (rank: number) => `${Math.round(rank).toLocaleString("ko-KR")}위`;

/** The days in date order as chart steps for one scope; a point that is not a whole rank ≥ 1 is left out. */
export function rankSeries(points: readonly RankHistoryPoint[], key: RankScopeKey): Step[] {
  return points
    .map((point) => ({ t: dayStart(point.date), v: point[key] }))
    .filter((step) => Number.isFinite(step.t) && Number.isInteger(step.v) && step.v >= 1)
    .sort((a, b) => a.t - b.t);
}

/**
 * The cells over a rank chart: the rank now, the best (smallest) it has been, and how far it went up since the
 * first day (first − now: positive = up; null with one day).
 */
export function rankSummary(steps: readonly Step[]) {
  if (!steps.length) return null;
  const current = steps.at(-1)!.v;
  return {
    current,
    best: Math.min(...steps.map((step) => step.v)),
    delta: steps.length < 2 ? null : steps[0].v - current,
  };
}

/**
 * 3–5 whole-number ticks from the best rank to the worst (1, 2, 5 × 10^n steps), never under 1위: the axis is
 * flipped, so the first tick is the top line. One rank only gets a tick either side.
 */
export function rankTicks(min: number, max: number, target = 4): number[] {
  if (!Number.isFinite(min) || !Number.isFinite(max)) return [];
  let lo = Math.max(1, Math.floor(min));
  let hi = Math.max(lo, Math.ceil(max));
  if (lo === hi) {
    lo = Math.max(1, lo - 1);
    hi += 1;
  }
  const raw = Math.max(1, (hi - lo) / target);
  const power = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((m) => m * power).find((s) => s >= raw) ?? 10 * power;
  const ticks: number[] = [];
  for (let v = Math.floor(lo / step) * step; ticks.length === 0 || ticks.at(-1)! < hi; v += step) ticks.push(v);
  if (ticks[0] < 1) ticks[0] = 1;
  return ticks;
}
