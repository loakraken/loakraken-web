import { test } from "node:test";
import assert from "node:assert/strict";
import { DAY_PERIOD_HOME, PASS_THROUGH_HOME, twelveHourClocks } from "../scripts/day-period-guard.mjs";

// check:regressions [H1] (hydration #418): an hour on the engine's own 12-hour cycle is flagged, wherever the options
// sit and however they are spread over lines; a 24-hour clock, a date without an hour and numbers are not.

test("day-period guard: the two formatters that caused #418 are flagged (red samples)", () => {
  const parts = `export const kstTime = (value, withDate = true) =>
  new Intl.DateTimeFormat("ko-KR", {
    timeZone: "Asia/Seoul",
    ...(withDate && { month: "long", day: "numeric" }),
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(value));`;
  assert.equal(twelveHourClocks(parts).length, 1);
  const chart = `const stamp = new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", month: "long", day: "numeric", hour: "numeric", minute: "2-digit" });`;
  assert.equal(twelveHourClocks(chart).length, 1);
  assert.equal(twelveHourClocks(`d.toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit" })`).length, 1);
  assert.equal(twelveHourClocks(`d.toLocaleString("ko-KR", { hour12: true, hour: "numeric" })`).length, 1);
});

test("day-period guard: 24-hour clocks, dates without an hour and numbers pass", () => {
  for (const src of [
    `new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })`,
    `new Intl.DateTimeFormat("ko-KR", {\n  hour: "2-digit",\n  minute: "2-digit",\n  hour12: false,\n  timeZone: "Asia/Seoul",\n})`,
    `new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", month: "numeric", day: "numeric" })`,
    `value.toLocaleString("ko-KR", { maximumFractionDigits: 2 })`,
    `n.toLocaleString("ko-KR")`,
  ])
    assert.deepEqual(twelveHourClocks(src), [], src);
});

test("day-period guard gaps (review of #2022): toLocaleTimeString always, timeStyle, options not written out", () => {
  const why = (src: string) => twelveHourClocks(src).map((hit) => hit.why);
  assert.deepEqual(why(`d.toLocaleTimeString()`), ["toLocaleTimeString"]);
  assert.deepEqual(why(`d.toLocaleTimeString("ko-KR", { hourCycle: "h23" })`), ["toLocaleTimeString"]);
  assert.deepEqual(why(`new Intl.DateTimeFormat("ko-KR", { timeStyle: "short" })`), ["hour on the engine's 12-hour cycle"]);
  assert.deepEqual(why(`new Intl.DateTimeFormat("ko-KR", { dateStyle: "long", timeStyle: "short", timeZone: "Asia/Seoul" })`), [
    "hour on the engine's 12-hour cycle",
  ]);
  assert.deepEqual(why(`new Intl.DateTimeFormat("ko-KR", opts)`), ["options not written out"]);
  assert.deepEqual(why(`new Intl.DateTimeFormat("ko-KR", optionsFor(kind))`), ["options not written out"]);
});

test("day-period guard gaps: no false hits on numbers, an h23 timeStyle, a locale only, or a date without an hour", () => {
  for (const src of [
    `count.toLocaleString()`,
    `n.toLocaleString("ko-KR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })`,
    `(1234.5).toLocaleString("ko-KR", { style: "percent" })`,
    `new Intl.DateTimeFormat("ko-KR", { timeStyle: "short", hourCycle: "h23", timeZone: "Asia/Seoul" })`,
    `new Intl.DateTimeFormat("ko-KR")`,
    `new Intl.DateTimeFormat()`,
    `new Intl.DateTimeFormat("ko-KR", { dateStyle: "long", timeZone: "Asia/Seoul" })`,
    `new Intl.DateTimeFormat("ko-KR", { ...(withDate && { month: "long" }), day: "numeric" })`,
  ])
    assert.deepEqual(twelveHourClocks(src), [], src);
});

test("day-period guard: lazyDateFormat calls are read like Intl.DateTimeFormat (options where they are written)", () => {
  const why = (src: string) => twelveHourClocks(src).map((hit) => hit.why);
  assert.deepEqual(why(`const kst = lazyDateFormat("ko-KR", {\n  timeZone: "Asia/Seoul",\n  hour: "2-digit",\n  minute: "2-digit",\n})`), [
    "hour on the engine's 12-hour cycle",
  ]);
  assert.deepEqual(why(`lazyDateFormat("ko-KR", opts)`), ["options not written out"]);
  assert.deepEqual(why(`lazyDateFormat("ko-KR", { timeZone: "Asia/Seoul", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })`), []);
  assert.deepEqual(why(`lazyDateFormat("ko-KR", { timeZone: "Asia/Seoul", month: "long", day: "numeric" })`), []);
});

test("day-period guard: only lazyDateFormat itself hands options on unread", () => {
  assert.ok(PASS_THROUGH_HOME.test("lib/time/lazy-format.ts"));
  assert.ok(PASS_THROUGH_HOME.test("lib\\time\\lazy-format.ts"));
  assert.ok(!PASS_THROUGH_HOME.test("components/stats/basis-note.tsx"));
});

test("day-period guard: only lib/time/kst-clock.ts may build a 12-hour clock", () => {
  assert.ok(DAY_PERIOD_HOME.test("lib/time/kst-clock.ts"));
  assert.ok(DAY_PERIOD_HOME.test("lib\\time\\kst-clock.ts"));
  assert.ok(!DAY_PERIOD_HOME.test("components/character/parts.tsx"));
});
