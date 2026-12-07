import { test } from "node:test";
import assert from "node:assert/strict";
import { lazyDateFormat } from "../lib/time/lazy-format";
import { titleDate } from "../lib/character/titles";

// The character page's date formats, as each module built them before (at import time). The lazy one must write
// exactly the same text; only when the formatter is built changes.
const FORMATS: [string, Intl.DateTimeFormatOptions][] = [
  ["ko-KR", { timeZone: "Asia/Seoul", month: "long", day: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }],
  ["ko-KR", { timeZone: "Asia/Seoul", year: "numeric", month: "long", day: "numeric" }],
  ["ko-KR", { timeZone: "Asia/Seoul", month: "long", day: "numeric" }],
  ["ko-KR", { timeZone: "Asia/Seoul", month: "numeric", day: "numeric" }],
  ["ko-KR", { timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit" }],
  ["en-US", { timeZone: "Asia/Seoul", month: "numeric", day: "numeric", hour: "numeric", minute: "2-digit", hourCycle: "h23" }],
];

// Fixed instants around KST midnight (15:00 UTC) and the year's turn, so the KST day differs from the UTC day.
const INSTANTS = [
  "2026-12-06T14:59:00Z", // 12월 6일 23:59 KST
  "2026-12-06T15:00:00Z", // 12월 7일 00:00 KST
  "2026-12-06T15:01:00Z",
  "2026-12-07T03:30:00Z", // 12:30 KST
  "2026-12-31T14:59:59Z", // 12월 31일 23:59 KST
  "2026-12-31T15:00:00Z", // 2027년 1월 1일 00:00 KST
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

test("titleDate (lazy formatter): the KST date with dots, the day after UTC near midnight", () => {
  assert.equal(titleDate("2026-12-06T14:59:00Z"), "2026.12.06");
  assert.equal(titleDate("2026-12-06T15:00:00Z"), "2026.12.07");
  assert.equal(titleDate("2026-12-31T15:00:00Z"), "2027.01.01");
});
