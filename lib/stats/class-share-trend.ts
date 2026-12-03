// 직업 비율 추이 (api #1287, v0.3.20): each built day's class shares from LOAKraken's own daily snapshots. A day not
// built is simply absent; a class's share is null where its cell was under 5 (drawn as a gap, never a 0).
// Validation and the request live in class-share-trend.backend.ts (server only).
import type { components } from "../api/stats-class-share-trend-schema";
import { CLASS_NAMES, classColor, classGroup } from "./class-groups";

type Schemas = components["schemas"];
export type ClassShareTrendEnvelope = Schemas["ApiResponseStatsClassShareTrendResponse"];
export type ClassShareTrend = Schemas["StatsClassShareTrendResponse"];

/** The day chips (the api takes 7..365, default 30). */
export const TREND_DAYS = [7, 30, 90, 365] as const;
export type TrendDays = (typeof TREND_DAYS)[number];
export const DEFAULT_TREND_DAYS: TrendDays = 30;
/** Classes drawn at first, and the most a reader can pick (PM 총괄 12-02). */
export const TREND_DEFAULT_CLASSES = 5;
export const TREND_MAX_CLASSES = 8;

export const isTrendDays = (value: unknown): value is TrendDays => TREND_DAYS.includes(value as TrendDays);

export function classShareTrendSearch(days: TrendDays) {
  return new URLSearchParams({ days: String(days) });
}

/** One class's line: a point per built day, share null where the api sent none (a gap). */
export type TrendSeries = { className: string; points: { date: string; share: number | null }[] };

/** Every class's line over the answer's days, in date order. */
export function trendSeries(trend: ClassShareTrend): TrendSeries[] {
  const days = [...trend.dates].sort((a, b) => a.date.localeCompare(b.date));
  const names = [...new Set(days.flatMap((day) => day.classes.map((c) => c.className)))];
  return names.map((className) => ({
    className,
    points: days.map((day) => ({ date: day.date, share: day.classes.find((c) => c.className === className)?.share ?? null })),
  }));
}

/** A line's latest share that is not null (PM 총괄 12-02: 'latest' skips the gaps). */
export const latestShare = (series: TrendSeries) => [...series.points].reverse().find((p) => p.share != null)?.share ?? null;

/** The classes drawn at first: the largest latest shares, ties by name; lines with no share at all never. */
export function defaultTrendClasses(series: TrendSeries[], count = TREND_DEFAULT_CLASSES): string[] {
  return series
    .map((s) => ({ name: s.className, latest: latestShare(s) }))
    .filter((s): s is { name: string; latest: number } => s.latest != null)
    .sort((a, b) => b.latest - a.latest || a.name.localeCompare(b.name, "ko"))
    .slice(0, count)
    .map((s) => s.name);
}

/** Whether the answer can draw a line at all: two built days or more. */
export const trendReady = (trend: ClassShareTrend) => trend.dates.length >= 2;

// A line wears its class's 직업군 colour (the same meaning as the legend and bars above it) and a dash fixed by the
// class's place in its group (the filters' order), so two classes of one group are told apart and nothing a pick
// does ever repaints another line. The largest group has 6 classes.
const DASHES = ["", "6 4", "2 3", "10 3 2 3", "1 5", "14 4"] as const;

export function trendLineStyle(className: string): { colour: string; dash: string } {
  const group = classGroup(className);
  const place = CLASS_NAMES.filter((name) => classGroup(name) === group).indexOf(className);
  return { colour: classColor(className), dash: DASHES[Math.max(0, place) % DASHES.length] };
}
