import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { lazyDateFormat, lazyNumberFormat } from "../lib/time/lazy-format";
import { titleDate } from "../lib/character/titles";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

// The character page's date formats, as each module built them before (at import time). The lazy one must write
// exactly the same text; only when the formatter is built changes.
const FORMATS: [string, Intl.DateTimeFormatOptions][] = [
  ["ko-KR", { timeZone: "Asia/Seoul", month: "long", day: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }],
  ["ko-KR", { timeZone: "Asia/Seoul", year: "numeric", month: "long", day: "numeric" }],
  ["ko-KR", { timeZone: "Asia/Seoul", month: "long", day: "numeric" }],
  ["ko-KR", { timeZone: "Asia/Seoul", month: "numeric", day: "numeric" }],
  ["ko-KR", { timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit" }],
  ["en-US", { timeZone: "Asia/Seoul", month: "numeric", day: "numeric", hour: "numeric", minute: "2-digit", hourCycle: "h23" }],
  // Market, tools, settings and stats (12-08), as each module built them at import, key order kept.
  ["ko-KR", { timeZone: "Asia/Seoul", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }],
  ["ko-KR", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "Asia/Seoul" }],
  ["ko-KR", { timeZone: "Asia/Seoul", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }],
  ["ko-KR", { timeZone: "Asia/Seoul", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false }],
  ["ko-KR", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Seoul" }],
  ["ko-KR", { timeZone: "Asia/Seoul", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false }],
  ["ko-KR", { timeZone: "Asia/Seoul", year: "numeric", month: "numeric", day: "numeric" }],
];

// Fixed instants around KST midnight (15:00 UTC) and the year's turn, so the KST day differs from the UTC day.
const INSTANTS = [
  "2026-12-06T14:59:00Z", // 12월 6일 23:59 KST
  "2026-12-06T15:00:00Z", // 12월 7일 00:00 KST
  "2026-12-06T15:01:00Z",
  "2026-12-07T03:30:00Z", // 12:30 KST
  "2026-12-31T14:59:59Z", // 12월 31일 23:59 KST
  "2026-12-31T15:00:00Z", // 2027년 1월 1일 00:00 KST
  "2026-11-30T14:59:59Z", // 11월 30일 23:59:59 KST (a month's last second)
  "2026-11-30T15:00:00Z", // 12월 1일 00:00 KST
  "2026-12-07T03:30:45Z", // seconds shown by the material quote
].map((iso) => new Date(iso));

test("lazyDateFormat: the same text and parts as the formatter built at import, across KST midnight", () => {
  for (const [locale, options] of FORMATS) {
    const eager = new Intl.DateTimeFormat(locale, options);
    const lazy = lazyDateFormat(locale, options);
    for (const at of INSTANTS) {
      assert.equal(lazy.format(at), eager.format(at), `${JSON.stringify(options)} ${at.toISOString()}`);
      assert.equal(lazy.format(at.getTime()), eager.format(at), "a number reads as the same instant");
      assert.deepEqual(lazy.formatToParts(at), eager.formatToParts(at));
    }
  }
});

test("lazyDateFormat: nothing is built until the first call, and only once", () => {
  const Real = Intl.DateTimeFormat;
  let built = 0;
  const Counting = function (this: unknown, ...args: ConstructorParameters<typeof Intl.DateTimeFormat>) {
    built++;
    return new Real(...args);
  } as unknown as typeof Intl.DateTimeFormat;
  Intl.DateTimeFormat = Counting;
  try {
    const lazy = lazyDateFormat("ko-KR", { timeZone: "Asia/Seoul", month: "long", day: "numeric" });
    assert.equal(built, 0, "built at creation");
    assert.equal(lazy.format(INSTANTS[1]), "12월 7일");
    lazy.format(INSTANTS[0]);
    lazy.formatToParts(INSTANTS[2]);
    assert.equal(built, 1);
  } finally {
    Intl.DateTimeFormat = Real;
  }
});

test("lazyNumberFormat: the same text as the formatter built at import, built once on the first call", () => {
  const NUMBERS = [0, -0, 1, -1, 7, 999, 1000, -1000, 1234.5, 12345.678, -98765.4321, 0.005, 0.015, 1e9, 2 ** 53 - 1, -(2 ** 31), NaN, Infinity];
  for (const options of [undefined, { maximumFractionDigits: 2 }]) {
    const eager = new Intl.NumberFormat("ko-KR", options);
    const lazy = lazyNumberFormat("ko-KR", options);
    for (const n of NUMBERS) assert.equal(lazy.format(n), eager.format(n), `${JSON.stringify(options)} ${n}`);
  }
  const Real = Intl.NumberFormat;
  let built = 0;
  Intl.NumberFormat = function (this: unknown, ...args: ConstructorParameters<typeof Intl.NumberFormat>) {
    built++;
    return new Real(...args);
  } as unknown as typeof Intl.NumberFormat;
  try {
    const lazy = lazyNumberFormat("ko-KR");
    assert.equal(built, 0, "built at creation");
    assert.equal(lazy.format(1234567), "1,234,567");
    lazy.format(1);
    assert.equal(built, 1);
  } finally {
    Intl.NumberFormat = Real;
  }
});

test("the market client and the market / refining modules build no formatter when they load", async () => {
  const RealDate = Intl.DateTimeFormat;
  const RealNumber = Intl.NumberFormat;
  const built: string[] = [];
  Intl.DateTimeFormat = function (this: unknown, ...args: ConstructorParameters<typeof Intl.DateTimeFormat>) {
    built.push(`date ${JSON.stringify(args[1])}`);
    return new RealDate(...args);
  } as unknown as typeof Intl.DateTimeFormat;
  Intl.NumberFormat = function (this: unknown, ...args: ConstructorParameters<typeof Intl.NumberFormat>) {
    built.push(`number ${JSON.stringify(args[1])}`);
    return new RealNumber(...args);
  } as unknown as typeof Intl.NumberFormat;
  try {
    // lib/market/client.ts pulls auction-gems.ts into most market and tools pages (12-08 profile: 9 of 12).
    await import("../lib/market/client");
    await import("../lib/market/auction-gems");
    await import("../lib/market/minutes");
    await import("../lib/refining/special");
    assert.deepEqual(built, []);
  } finally {
    Intl.DateTimeFormat = RealDate;
    Intl.NumberFormat = RealNumber;
  }
});

test("no module builds an Intl formatter at its top level (use lazyDateFormat / lazyNumberFormat)", () => {
  const hits: string[] = [];
  const walk = (dir: string) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (/\.tsx?$/.test(e.name) && !e.name.endsWith(".d.ts")) {
        readFileSync(p, "utf8").split(/\r?\n/).forEach((line, i) => {
          if (/^(export )?(const|let|var) \w+\s*=\s*new Intl\./.test(line)) hits.push(`${p}:${i + 1}`);
        });
      }
    }
  };
  for (const dir of ["app", "components", "lib"]) walk(join(ROOT, dir));
  assert.deepEqual(hits, []);
});

test("titleDate (lazy formatter): the KST date with dots, the day after UTC near midnight", () => {
  assert.equal(titleDate("2026-12-06T14:59:00Z"), "2026.12.06");
  assert.equal(titleDate("2026-12-06T15:00:00Z"), "2026.12.07");
  assert.equal(titleDate("2026-12-31T15:00:00Z"), "2027.01.01");
});
