import { test } from "node:test";
import assert from "node:assert/strict";
import { DAY_PERIOD_HOME, twelveHourClocks } from "../scripts/day-period-guard.mjs";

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

test("day-period guard: only lib/time/kst-clock.ts may build a 12-hour clock", () => {
  assert.ok(DAY_PERIOD_HOME.test("lib/time/kst-clock.ts"));
  assert.ok(DAY_PERIOD_HOME.test("lib\\time\\kst-clock.ts"));
  assert.ok(!DAY_PERIOD_HOME.test("components/character/parts.tsx"));
});
