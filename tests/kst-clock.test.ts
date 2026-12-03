import { test } from "node:test";
import assert from "node:assert/strict";
import { kstClockText } from "../lib/time/kst-clock";

// The text the server wrote before (Node's own Intl 12-hour Korean form): the new helper must write exactly that, so
// the page reads the same; only the day period no longer comes from the engine's locale data (hydration #418).
const intl = (withDate: boolean) =>
  new Intl.DateTimeFormat("ko-KR", {
    timeZone: "Asia/Seoul",
    ...(withDate && { month: "long", day: "numeric" }),
    hour: "numeric",
    minute: "2-digit",
  });

test("kstClockText: the same text as Node's ko-KR 12-hour form for every minute of a day, with and without the date", () => {
  const start = Date.parse("2026-11-28T15:00:00Z"); // 11월 29일 00:00 KST
  for (const withDate of [true, false])
    for (let minute = 0; minute < 24 * 60; minute++) {
      const at = start + minute * 60_000;
      assert.equal(kstClockText(at, withDate), intl(withDate).format(new Date(at)), new Date(at).toISOString());
    }
});

test("kstClockText: 오전 · 오후 from the hour, 12 at noon and midnight, Korea time on any host clock", () => {
  assert.equal(kstClockText("2026-11-28T20:22:00Z"), "11월 29일 오전 5:22");
  assert.equal(kstClockText("2026-11-28T15:05:00Z"), "11월 29일 오전 12:05");
  assert.equal(kstClockText("2026-11-29T03:05:00Z", false), "오후 12:05");
  assert.equal(kstClockText("2026-11-29T14:59:00Z"), "11월 29일 오후 11:59");
});
