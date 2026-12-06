import assert from "node:assert/strict";
import test from "node:test";
import { devNotesNow } from "../lib/dev-notes/files";
import { isNewUpdate, latestUpdates, updateDay } from "../lib/home/updates";
import type { DevNoteMeta } from "../lib/dev-notes/model";

// N47: the home 'LOAKraken 업데이트' card — the 5 newest notes by date (a pinned note is not lifted), NEW for the last
// 7 days in Korea.
const note = (slug: string, date: string, pinned = false): DevNoteMeta => ({
  slug,
  title: slug,
  date,
  summary: "요약",
  pinned,
});

// 2026-12-05 00:30 KST.
const NOW = Date.parse("2026-12-04T15:30:00Z");

test("latestUpdates: newest 5 by date, a pinned note in its own date place, same day by version, NEW from now", () => {
  const notes = [
    note("2026-10-19-roadmap", "2026-10-19", true),
    note("2026-12-03-v0-3-17", "2026-12-03"),
    note("2026-12-03-v0-3-18", "2026-12-03"),
    note("2026-12-04-v0-3-19", "2026-12-04"),
    note("2026-11-28-v0-3-16", "2026-11-28"),
    note("2026-11-22-v0-3-15", "2026-11-22"),
    note("2026-11-20-v0-3-14", "2026-11-20"),
  ];
  assert.deepEqual(
    latestUpdates(notes, NOW).map((item) => item.slug),
    [
      "2026-12-04-v0-3-19",
      "2026-12-03-v0-3-18",
      "2026-12-03-v0-3-17",
      "2026-11-28-v0-3-16",
      "2026-11-22-v0-3-15",
    ],
  );
  // NEW: the last 7 days in Korea (11-28 is 7 days before 12-05).
  assert.deepEqual(
    latestUpdates(notes, NOW).map((item) => item.fresh),
    [true, true, true, false, false],
  );
  // Only what the card draws (no summary or pin).
  assert.deepEqual(latestUpdates(notes, NOW, 1), [
    {
      slug: "2026-12-04-v0-3-19",
      title: "2026-12-04-v0-3-19",
      date: "2026-12-04",
      fresh: true,
    },
  ]);
  assert.deepEqual(latestUpdates([], NOW), []);
  // Fewer than 5: all of them.
  assert.equal(latestUpdates(notes.slice(0, 2), NOW).length, 2);
});

test("isNewUpdate: today and the 6 days before it in Korea; not 7 days ago, not a later date", () => {
  // 2026-12-05 00:30 KST = 12-04 15:30 UTC: the Korean date decides.
  const now = Date.parse("2026-12-04T15:30:00Z");
  assert.equal(isNewUpdate("2026-12-05", now), true);
  assert.equal(isNewUpdate("2026-11-29", now), true);
  assert.equal(isNewUpdate("2026-11-28", now), false);
  assert.equal(isNewUpdate("2026-12-06", now), false);
  // 23:59 KST on 12-05 keeps the same week.
  const late = Date.parse("2026-12-05T14:59:00Z");
  assert.equal(isNewUpdate("2026-11-29", late), true);
  assert.equal(isNewUpdate("2026-11-28", late), false);
  assert.equal(isNewUpdate("not-a-date", now), false);
});

test("updateDay: month.day", () => {
  assert.equal(updateDay("2026-12-04"), "12.04");
  assert.equal(updateDay("2026-01-30"), "01.30");
});

test("devNotesNow: the e2e clock when DEV_NOTES_NOW is a date-time, else the render time", () => {
  const now = 1_800_000_000_000;
  assert.equal(devNotesNow(now, {}), now);
  assert.equal(devNotesNow(now, { DEV_NOTES_NOW: "" }), now);
  assert.equal(devNotesNow(now, { DEV_NOTES_NOW: "  " }), now);
  assert.equal(devNotesNow(now, { DEV_NOTES_NOW: "not-a-date" }), now);
  assert.equal(
    devNotesNow(now, { DEV_NOTES_NOW: "2026-10-21T12:00:00+09:00" }),
    Date.parse("2026-10-21T03:00:00Z"),
  );
});
