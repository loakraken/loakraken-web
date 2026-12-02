// 휘장 장착 통계 (Wave C #19): the query from the stats filters, the switch (fail-closed), and the answer's validation —
// with #1291's hidden · limit · minCell, and without them (an api before #1291, the deploy window).
import assert from "node:assert/strict";
import test from "node:test";
import { EMBLEM_LIMIT, EMBLEM_MIN_CELL, emblemEquipQuery, emblemEquipSearch, shownEmblems } from "../lib/stats/emblem-equip";
import { isEmblemEquipEnvelope } from "../lib/stats/emblem-equip.backend";
import { isEmblemStatsEnabled } from "../lib/tools/flags";
import { guildsRankings } from "./mock/rankings-stats.mjs";

test("query: only the server and the window; anything else is dropped", () => {
  assert.deepEqual(emblemEquipQuery({ server: "루페온", activeDays: 7 }), { server: "루페온", activeDays: 7 });
  assert.deepEqual(emblemEquipQuery({ server: "a b", activeDays: 14 }), { server: undefined, activeDays: undefined });
  assert.equal(emblemEquipSearch({ server: "루페온", activeDays: 90 }).toString(), `server=${encodeURIComponent("루페온")}&activeDays=90`);
  assert.equal(emblemEquipSearch({}).toString(), "");
});

test("rows shown: an api with minCell as sent; one without it (before #1291) loses the 1–4 rows here, and says so", () => {
  const row = (characters: number, n: number) => ({ iconUrl: `https://cdn-lostark.game.onstove.com/e/${n}.png`, characters, percent: null });
  const base = { meta: {} as never, withoutEmblem: 0, emblems: [row(40, 1), row(5, 2), row(4, 3), row(1, 4)] };
  // #1291's api: never touched (it hid the small ones and put their sum in hidden).
  const sent = shownEmblems({ ...base, hidden: { characters: 0, percent: null }, limit: 20, minCell: 5 });
  assert.deepEqual(sent.rows.map((r) => r.characters), [40, 5, 4, 1]);
  assert.equal(sent.droppedHere, false);
  // Before #1291: 5 and over stay (5 itself shown), 4 and 1 dropped, flagged for the line with no share.
  const before = shownEmblems(base as never);
  assert.deepEqual(before.rows.map((r) => r.characters), [40, 5]);
  assert.equal(before.droppedHere, true);
  assert.equal(EMBLEM_MIN_CELL, 5);
  // Nothing under 5: nothing dropped, no line.
  assert.equal(shownEmblems({ ...base, emblems: [row(9, 1)] } as never).droppedHere, false);
  // Never more rows than the box is held for (the api's default limit): an uncapped old answer is cut at 20.
  const many = Array.from({ length: 30 }, (_, i) => row(100 - i, i));
  assert.equal(EMBLEM_LIMIT, 20);
  assert.equal(shownEmblems({ ...base, emblems: many } as never).rows.length, 20);
  assert.equal(shownEmblems({ ...base, emblems: many, hidden: { characters: 0, percent: null }, limit: 50, minCell: 5 }).rows.length, 20);
});

test("EMBLEM_STATS: on only when exactly 'on', on every host", () => {
  assert.equal(isEmblemStatsEnabled({ EMBLEM_STATS: "on" }), true);
  assert.equal(isEmblemStatsEnabled({ EMBLEM_STATS: " ON " }), true);
  for (const value of [undefined, "", "off", "1", "true", "yes"])
    assert.equal(isEmblemStatsEnabled({ EMBLEM_STATS: value, SITE_URL: "http://localhost:3000" }), false, String(value));
});

test("answer: valid with hidden · limit · minCell, and without them (before #1291)", async () => {
  let body: { code: string; data: Record<string, unknown> } | undefined;
  await guildsRankings({ url: new URL("http://mock.test/api/v1/emblems/equipped?activeDays=30"), send: (value: typeof body) => (body = value) });
  assert.ok(body, "the mock answers");
  assert.equal(isEmblemEquipEnvelope(body), true);
  const older = structuredClone(body!);
  delete older.data.hidden;
  delete older.data.limit;
  delete older.data.minCell;
  assert.equal(isEmblemEquipEnvelope(older), true);
  assert.equal(isEmblemEquipEnvelope({ ...body!, code: "GUILD_RANKING_SUCCESS" }), false);
  const broken = structuredClone(body!);
  (broken.data.emblems as { characters: unknown }[])[0].characters = "10";
  assert.equal(isEmblemEquipEnvelope(broken), false);
});
