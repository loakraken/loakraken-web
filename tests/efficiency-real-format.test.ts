import { test } from "node:test";
import assert from "node:assert/strict";
import {
  bossLevel,
  realPercent,
  twoDecimals,
} from "../lib/character/efficiency-real";

// realPercent and bossLevel share one Intl.NumberFormat instead of calling toLocaleString with options each time
// (web profiling 12-10). The text must stay exactly what toLocaleString gave, on every value that can reach them.
const old = (value: number) =>
  value.toLocaleString("ko-KR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

const SWEEP = [
  0,
  -0,
  0.004,
  0.005,
  0.015,
  0.125,
  0.995,
  1,
  1.5,
  4.67,
  12.345678,
  60.24,
  99.999,
  100,
  999.995,
  1234.5,
  98765.4321,
  1e6,
  123456789.987,
  1e21,
  -0.001,
  -0.005,
  -1,
  -4.67,
  -1234.5678,
  Number.MIN_VALUE,
  Number.MAX_SAFE_INTEGER,
  Number.EPSILON,
  NaN,
  Infinity,
  -Infinity,
];

test("the shared formatter gives toLocaleString's text on a value sweep (0, -0, negatives, large, many decimals, NaN, ∞)", () => {
  for (const value of SWEEP)
    assert.equal(twoDecimals.format(value), old(value), String(value));
});

test("realPercent and bossLevel read as before", () => {
  for (const value of SWEEP) {
    assert.equal(realPercent(value), `+${old(value)}%`, `realPercent ${value}`);
    assert.equal(
      bossLevel(value),
      old(Math.round(value * 12 * 100) / 100),
      `bossLevel ${value}`,
    );
  }
  assert.equal(realPercent(4.67), "+4.67%");
  assert.equal(bossLevel(5.02), "60.24");
  assert.equal(realPercent(1234.5), "+1,234.50%");
});
