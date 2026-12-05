// 휘장 장착 통계 (Wave C #19): the query from the stats filters, the switch (fail-closed), and the answer's validation —
// an answer without #1291's minimum (hidden · limit · minCell) fails closed (PM 총괄 #2264), never shown cut or filtered.
import assert from "node:assert/strict";
import test from "node:test";
import { EMBLEM_LIMIT, emblemEquipQuery, emblemEquipSearch, emblemsNotYet } from "../lib/stats/emblem-equip";
import { isEmblemEquipEnvelope, requestEmblemEquip } from "../lib/stats/emblem-equip.backend";
import { isEmblemStatsEnabled } from "../lib/tools/flags";
import { guildsRankings } from "./mock/rankings-stats.mjs";

/** The query without its unset keys (the cache key and the address leave them out alike). */
const set = (query: object) => Object.fromEntries(Object.entries(query).filter(([, value]) => value !== undefined));

test("query: every filter of the bar (api #1343), each checked; anything invalid is dropped", () => {
  assert.deepEqual(set(emblemEquipQuery({ server: "루페온", activeDays: 7 })), { server: "루페온", activeDays: 7 });
  assert.deepEqual(set(emblemEquipQuery({ server: "a b", activeDays: 14 })), {});
  const all = emblemEquipQuery({
    server: "카단",
    activeDays: 90,
    role: "SUPPORT",
    itemLevelMin: 1680,
    itemLevelMax: 1700,
    combatPowerMin: 2000,
    combatPowerMax: 3000,
    representativeOnly: true,
  });
  assert.deepEqual(set(all), {
    server: "카단",
    activeDays: 90,
    role: "SUPPORT",
    itemLevelMin: 1680,
    itemLevelMax: 1700,
    combatPowerMin: 2000,
    combatPowerMax: 3000,
    representativeOnly: true,
  });
  assert.equal(
    emblemEquipSearch(all).toString(),
    `server=${encodeURIComponent("카단")}&activeDays=90&role=SUPPORT&itemLevelMin=1680&itemLevelMax=1700&combatPowerMin=2000&combatPowerMax=3000&representativeOnly=true`,
  );
  // Out of range, an unknown role, a false box: left out. An inverted range drops that pair only (the api answers 400).
  assert.deepEqual(
    set(emblemEquipQuery({ role: "TANK", itemLevelMin: 2001, combatPowerMin: -1, representativeOnly: false })),
    {},
  );
  assert.deepEqual(set(emblemEquipQuery({ itemLevelMin: 1700, itemLevelMax: 1680, combatPowerMin: 10 })), { combatPowerMin: 10 });
  // A maximum alone is read against the api's default minimum 1640 (codex #2399): under it, dropped, not a 400.
  assert.deepEqual(set(emblemEquipQuery({ itemLevelMax: 1600, role: "DEALER" })), { role: "DEALER" });
  assert.deepEqual(set(emblemEquipQuery({ itemLevelMax: 1700 })), { itemLevelMax: 1700 });
  // Exactly 1640 equals the default minimum, a one-value range: kept (#2415). A combat-power maximum alone has no floor.
  assert.deepEqual(set(emblemEquipQuery({ itemLevelMax: 1640 })), { itemLevelMax: 1640 });
  assert.deepEqual(set(emblemEquipQuery({ combatPowerMax: 10 })), { combatPowerMax: 10 });
  assert.deepEqual(set(emblemEquipQuery({ itemLevelMin: 1600, itemLevelMax: 1620 })), { itemLevelMin: 1600, itemLevelMax: 1620 });
  assert.equal(emblemEquipSearch({ server: "루페온", activeDays: 90 }).toString(), `server=${encodeURIComponent("루페온")}&activeDays=90`);
  assert.equal(emblemEquipSearch({}).toString(), "");
  assert.equal(EMBLEM_LIMIT, 20);
});

test("EMBLEM_STATS: on only when exactly 'on', on every host", () => {
  assert.equal(isEmblemStatsEnabled({ EMBLEM_STATS: "on" }), true);
  assert.equal(isEmblemStatsEnabled({ EMBLEM_STATS: " ON " }), true);
  for (const value of [undefined, "", "off", "1", "true", "yes"])
    assert.equal(isEmblemStatsEnabled({ EMBLEM_STATS: value, SITE_URL: "http://localhost:3000" }), false, String(value));
});

async function mockAnswer(search = "activeDays=30") {
  let body: { code: string; data: Record<string, unknown> } | undefined;
  await guildsRankings({ url: new URL(`http://mock.test/api/v1/emblems/equipped?${search}`), send: (value: typeof body) => (body = value) });
  assert.ok(body, "the mock answers");
  return body!;
}

test("answer: valid with #1291's hidden · limit · minCell; without any one of them it fails closed", async () => {
  const body = await mockAnswer();
  assert.equal(isEmblemEquipEnvelope(body), true);
  for (const field of ["hidden", "limit", "minCell"]) {
    const older = structuredClone(body);
    delete older.data[field];
    assert.equal(isEmblemEquipEnvelope(older), false, `without ${field}`);
  }
  assert.equal(isEmblemEquipEnvelope({ ...body, code: "GUILD_RANKING_SUCCESS" }), false);
  const broken = structuredClone(body);
  (broken.data.emblems as { characters: unknown }[])[0].characters = "10";
  assert.equal(isEmblemEquipEnvelope(broken), false);
});

test("an api before #1291 (every 휘장, 1–4 wearers included, no minimum fields): the request fails, nothing to show", async () => {
  const body = await mockAnswer("server=" + encodeURIComponent("카단"));
  // The mock's old-shape server: no hidden · limit · minCell, and a 휘장 worn by 2.
  assert.equal("minCell" in body.data, false);
  assert.ok((body.data.emblems as { characters: number }[]).some((row) => row.characters < 5));
  const fetcher = (async () => new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } })) as typeof fetch;
  const result = await requestEmblemEquip({ server: "카단" }, "http://mock.test", { fetcher });
  assert.equal(result.ok, false);
  // That failure (and only that kind) reads as 'not yet', with no retry; a network or 5xx failure keeps 다시 시도.
  assert.equal(!result.ok && result.error.code, "INVALID_API_RESPONSE");
  assert.equal(emblemsNotYet(!result.ok ? result.error.code : undefined), true);
  const down = await requestEmblemEquip({}, "http://mock.test", { fetcher: (async () => new Response("", { status: 502 })) as typeof fetch });
  assert.equal(down.ok, false);
  assert.equal(emblemsNotYet(!down.ok ? down.error.code : undefined), false);
  for (const code of ["LOST_ARK_API_ERROR", "LOST_ARK_API_TIMEOUT", "STATS_UNAVAILABLE", undefined]) assert.equal(emblemsNotYet(code), false, String(code));
});
