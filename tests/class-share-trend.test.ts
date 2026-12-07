// 직업 비율 추이(api #1287, PM 총괄 12-02): 날짜 순 선, null 비율은 빈칸(0이 아님), '최근'은 null이 아닌 마지막 값,
// 처음 그릴 직업은 그 값이 큰 5개, 이틀 이상 있어야 그림. 검사기는 계약 그대로(api의 모양).
import assert from "node:assert/strict";
import test from "node:test";
import { CLASS_GROUPS, classColor, classesOfGroup } from "../lib/stats/class-groups";
import {
  defaultTrendClasses,
  isTrendDays,
  latestShare,
  trendLineStyle,
  trendReady,
  trendSeries,
  type ClassShareTrend,
} from "../lib/stats/class-share-trend";
import { isClassShareTrendEnvelope, requestClassShareTrend } from "../lib/stats/class-share-trend.backend";

const cls = (className: string, share: number | null) => ({ className, characters: share == null ? null : 10, dealers: null, supports: null, share });
const trend: ClassShareTrend = {
  days: 30,
  era: 1,
  dates: [
    { date: "2026-12-02", population: 100, classes: [cls("바드", 12), cls("블레이드", null), cls("기상술사", 7)] },
    { date: "2026-12-01", population: 100, classes: [cls("바드", 11), cls("블레이드", 9), cls("기상술사", 7)] },
  ],
};

test("lines in date order, a null share kept as a gap", () => {
  const series = trendSeries(trend);
  const blade = series.find((s) => s.className === "블레이드")!;
  assert.deepEqual(blade.points, [
    { date: "2026-12-01", share: 9 },
    { date: "2026-12-02", share: null },
  ]);
});

test("'latest' skips the gaps; the first classes drawn are the largest latest shares", () => {
  const series = trendSeries(trend);
  assert.equal(latestShare(series.find((s) => s.className === "블레이드")!), 9);
  assert.deepEqual(defaultTrendClasses(series, 2), ["바드", "블레이드"]);
  // A class with no share at all is never drawn first.
  const none = trendSeries({ days: 30, era: 1, dates: [{ date: "2026-12-01", population: 1, classes: [cls("홀리나이트", null)] }] });
  assert.deepEqual(defaultTrendClasses(none), []);
});

test("drawn from two built days; only the chips' day counts are asked for", () => {
  assert.equal(trendReady(trend), true);
  assert.equal(trendReady({ ...trend, dates: trend.dates.slice(0, 1) }), false);
  assert.equal(isTrendDays(30), true);
  assert.equal(isTrendDays(31), false);
});

test("an api without the endpoint (its missing-path code) stays 404 with that code, not a 502", async () => {
  const absent = await requestClassShareTrend(30, "http://api.test", {
    fetcher: (async () => Response.json({ code: "RESOURCE_NOT_FOUND", message: "x" }, { status: 404 })) as typeof fetch,
  });
  assert.deepEqual(absent.ok ? null : absent.error, { code: "RESOURCE_NOT_FOUND", status: 404 });
});

test("a line wears its class's group colour and a dash fixed per class: one group's classes never share a dash", () => {
  assert.equal(trendLineStyle("바드").colour, classColor("바드"));
  const warriors = classesOfGroup("전사").map((name) => trendLineStyle(name));
  assert.equal(new Set(warriors.map((w) => w.colour)).size, 1);
  assert.equal(new Set(warriors.map((w) => w.dash)).size, warriors.length);
  for (const group of CLASS_GROUPS) {
    const dashes = classesOfGroup(group).map((name) => trendLineStyle(name).dash);
    assert.equal(new Set(dashes).size, dashes.length, group);
  }
  // The same class, the same look, whatever else is picked.
  assert.deepEqual(trendLineStyle("버서커"), trendLineStyle("버서커"));
});

test("the validator takes the api's answer", () => {
  assert.equal(isClassShareTrendEnvelope({ code: "STATS_CLASS_SHARE_TREND_SUCCESS", message: "ok", data: trend }), true);
  assert.equal(isClassShareTrendEnvelope({ code: "OTHER", message: "x", data: trend }), false);
});
