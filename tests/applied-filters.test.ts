// 칭호 · 휘장 stats (api #1343, QA P2-1): the answer names the filters its table used (appliedFilters). The count line
// names only those (never the level the api echoes but does not apply), the bar dims the others, and an answer without
// the field (an api before #1343) still passes and reads as the server and the window, as those apis did.
import assert from "node:assert/strict";
import test from "node:test";
import {
  SERVER_AND_DAYS,
  appliedConditions,
  appliedFilters,
  controlApplies,
  unusedSentence,
} from "../lib/stats/applied-filters";
import { conditionsText, sampleText, type StatsMeta } from "../lib/stats/model";
import { isEmblemEquipEnvelope } from "../lib/stats/emblem-equip.backend";
import { isTitleEquipEnvelope } from "../lib/stats/title-equip.backend";
import { guildsRankings } from "./mock/rankings-stats.mjs";

const ALL = ["server", "role", "className", "activeDays", "itemLevelMin", "itemLevelMax", "combatPowerMin", "combatPowerMax", "representativeOnly"];

/** What both apis echo: the asked server and window, and the api's default level 1,640 whether it applied it or not. */
const echoed: StatsMeta["conditions"] = {
  server: "루페온",
  role: "SUPPORT",
  className: null,
  activeDays: 7,
  itemLevelMin: 1640,
  itemLevelMax: 1700,
  combatPowerMin: 2000,
  combatPowerMax: null,
  representativeOnly: true,
};

test("appliedFilters: the answer's names; without the field (an older api) the server and the window", () => {
  assert.deepEqual([...appliedFilters({ appliedFilters: ALL })], ALL);
  assert.deepEqual([...appliedFilters({ appliedFilters: ["server", "activeDays"] })], ["server", "activeDays"]);
  assert.deepEqual([...appliedFilters({ appliedFilters: [] })], []);
  for (const answer of [{}, null, undefined, { appliedFilters: undefined }])
    assert.deepEqual([...appliedFilters(answer)], [...SERVER_AND_DAYS], JSON.stringify(answer));
});

test("appliedConditions: unused filters at their 'none' value, so the count line never names them (no false 1,640)", () => {
  const titles = appliedConditions(echoed, appliedFilters({ appliedFilters: ["server", "activeDays"] }));
  assert.deepEqual(titles, {
    ...echoed,
    role: null,
    itemLevelMin: 0,
    itemLevelMax: null,
    combatPowerMin: null,
    representativeOnly: false,
  });
  assert.equal(conditionsText(titles), "최근 7일 안에 확인 · 루페온");
  assert.doesNotMatch(conditionsText(appliedConditions(echoed, appliedFilters({}))), /1,640|아이템 레벨|서포터|대표/);
  // Every filter used (휘장 on api #1343): the conditions as sent, the level named.
  const emblems = appliedConditions(echoed, appliedFilters({ appliedFilters: ALL }));
  assert.deepEqual(emblems, echoed);
  assert.equal(conditionsText(emblems), "최근 7일 안에 확인 · 아이템 레벨 1,640 이상 · 1,700 이하 · 루페온 · 서포터 · 원정대 대표 캐릭터만");
});

test("the 칭호 notice's count: the rosters seen in the window, no level", () => {
  const meta = { population: 1240, conditions: { ...echoed, server: null, activeDays: 30 } } as StatsMeta;
  const counted = { ...meta, conditions: appliedConditions(meta.conditions, appliedFilters({ appliedFilters: ["server", "activeDays"] })) };
  assert.equal(sampleText(counted, "roster", ""), "최근 30일 안에 LOAKraken이 확인한 원정대 1,240개");
});

test("unusedSentence: every unused bar filter in the bar's order, whatever is set; '' when all are used", () => {
  assert.equal(unusedSentence(new Set(SERVER_AND_DAYS)), " 역할·아이템 레벨·전투력·대표 캐릭터 조건은 이 표에 쓰지 않아요.");
  assert.equal(unusedSentence(new Set(ALL)), "");
  assert.equal(unusedSentence(new Set([...SERVER_AND_DAYS, "role", "combatPowerMax"])), " 아이템 레벨·대표 캐릭터 조건은 이 표에 쓰지 않아요.");
});

test("controlApplies: a control works when its set is unknown or names one of its parameters", () => {
  assert.equal(controlApplies(undefined, "role"), true);
  assert.equal(controlApplies(new Set(SERVER_AND_DAYS), "role"), false);
  assert.equal(controlApplies(new Set(SERVER_AND_DAYS), "server"), true);
  assert.equal(controlApplies(new Set(["itemLevelMax"]), "itemLevelMin", "itemLevelMax"), true);
});

async function mockAnswer(path: string) {
  let body: { code: string; data: Record<string, unknown> } | undefined;
  await guildsRankings({ url: new URL(`http://mock.test${path}`), send: (value: typeof body) => (body = value) });
  assert.ok(body, `the mock answers ${path}`);
  return body!;
}

test("contract: 칭호 and 휘장 answers pass with appliedFilters (api #1343) and without it (an older api)", async () => {
  const kamain = encodeURIComponent("카마인");
  const title = await mockAnswer("/api/v1/titles/equipped?activeDays=30");
  assert.deepEqual(title.data.appliedFilters, ["server", "activeDays"]);
  assert.equal(isTitleEquipEnvelope(title), true);
  const olderTitle = await mockAnswer(`/api/v1/titles/equipped?server=${kamain}`);
  assert.equal("appliedFilters" in olderTitle.data, false);
  assert.equal(isTitleEquipEnvelope(olderTitle), true);

  const emblem = await mockAnswer("/api/v1/emblems/equipped?role=SUPPORT&itemLevelMin=1680");
  assert.deepEqual(emblem.data.appliedFilters, ALL);
  assert.equal(isEmblemEquipEnvelope(emblem), true);
  const olderEmblem = await mockAnswer(`/api/v1/emblems/equipped?server=${kamain}&role=SUPPORT`);
  assert.equal("appliedFilters" in olderEmblem.data, false);
  assert.equal(isEmblemEquipEnvelope(olderEmblem), true);
  // The field, when sent, is a list of names: anything else fails like any invalid answer.
  assert.equal(isEmblemEquipEnvelope({ ...emblem, data: { ...emblem.data, appliedFilters: "server" } }), false);
  assert.equal(isTitleEquipEnvelope({ ...title, data: { ...title.data, appliedFilters: [1] } }), false);
});

test("mock: a role on 휘장 (api #1343) counts that role's characters; the older api ignores it", async () => {
  const all = await mockAnswer("/api/v1/emblems/equipped");
  const support = await mockAnswer("/api/v1/emblems/equipped?role=SUPPORT");
  const meta = (body: { data: Record<string, unknown> }) => body.data.meta as StatsMeta;
  assert.equal(meta(all).population, 1200);
  assert.equal(meta(support).population, 300);
  assert.equal(meta(support).conditions.role, "SUPPORT");
  const older = await mockAnswer(`/api/v1/emblems/equipped?server=${encodeURIComponent("카마인")}&role=SUPPORT`);
  assert.equal(meta(older).population, 1200);
  assert.equal(meta(older).conditions.role, null);
});

test("mock: as the api, no listed 휘장 under minCell after a role cut; those wearers join the hidden line (codex #2399)", async () => {
  type Emblems = { emblems: { characters: number }[]; hidden: { characters: number }; minCell: number };
  for (const path of [
    "/api/v1/emblems/equipped",
    "/api/v1/emblems/equipped?role=SUPPORT",
    "/api/v1/emblems/equipped?role=DEALER",
    `/api/v1/emblems/equipped?server=${encodeURIComponent("아만")}&role=SUPPORT`,
  ]) {
    const data = (await mockAnswer(path)).data as unknown as Emblems;
    for (const row of data.emblems) assert.ok(row.characters >= data.minCell, `${path}: ${row.characters} listed under ${data.minCell}`);
  }
  // SUPPORT: 520 310 144 61 12 × 0.25 → the 5th 휘장 (3) folds in, beside the hidden 7 × 0.25 → 2.
  const support = (await mockAnswer("/api/v1/emblems/equipped?role=SUPPORT")).data as unknown as Emblems;
  assert.deepEqual(support.emblems.map((row) => row.characters), [130, 78, 36, 15]);
  assert.equal(support.hidden.characters, 5);
  const aman = (await mockAnswer(`/api/v1/emblems/equipped?server=${encodeURIComponent("아만")}&role=SUPPORT`)).data as unknown as Emblems;
  assert.deepEqual(aman.emblems, []);
  assert.equal(aman.hidden.characters, 2 + 2 + 2);
});
