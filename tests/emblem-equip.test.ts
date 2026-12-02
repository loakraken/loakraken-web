// 휘장 장착 통계 (Wave C #19): the query from the stats filters, the switch (fail-closed), and the answer's validation —
// with #1291's hidden · limit · minCell, and without them (an api before #1291, the deploy window).
import assert from "node:assert/strict";
import test from "node:test";
import { emblemEquipQuery, emblemEquipSearch } from "../lib/stats/emblem-equip";
import { isEmblemEquipEnvelope } from "../lib/stats/emblem-equip.backend";
import { isEmblemStatsEnabled } from "../lib/tools/flags";
import { guildsRankings } from "./mock/rankings-stats.mjs";

test("query: only the server and the window; anything else is dropped", () => {
  assert.deepEqual(emblemEquipQuery({ server: "루페온", activeDays: 7 }), { server: "루페온", activeDays: 7 });
  assert.deepEqual(emblemEquipQuery({ server: "a b", activeDays: 14 }), { server: undefined, activeDays: undefined });
  assert.equal(emblemEquipSearch({ server: "루페온", activeDays: 90 }).toString(), `server=${encodeURIComponent("루페온")}&activeDays=90`);
  assert.equal(emblemEquipSearch({}).toString(), "");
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
