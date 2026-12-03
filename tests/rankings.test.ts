import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  arkPassiveHeader,
  arkPassiveLabel,
  arkPassiveNumbers,
  arkPassiveSlots,
  efficiencyDefinition,
  efficiencySearch,
  estherText,
  parseEfficiencyQuery,
  parseRankingQuery,
  rankingApiSearch,
  rankingSearch,
} from "../lib/stats/rankings";
import { isEfficiencyEnvelope, isRankingEnvelope, requestEfficiencyRanking, requestRankings } from "../lib/stats/rankings.backend";

const fixture = () =>
  JSON.parse(readFileSync(new URL("./stats-fixtures/rankings.json", import.meta.url), "utf8"));

test("backend ranking sample satisfies the captured contract", () => {
  assert.equal(isRankingEnvelope(fixture()), true);
  const broken = fixture();
  broken.data.rows[0].rank = "1위";
  assert.equal(isRankingEnvelope(broken), false);
  const newer = fixture();
  newer.data.rows[0].tier = "TOP3";
  assert.equal(isRankingEnvelope(newer), true);
});

test("ranking query: defaults, allow-list and a short shareable URL", () => {
  assert.deepEqual(parseRankingQuery(new URLSearchParams("")), { metric: "COMBAT_POWER", page: 1 });
  assert.deepEqual(parseRankingQuery(new URLSearchParams("metric=ITEM_LEVEL&page=3&className=바드&server=아만")), {
    server: "아만",
    metric: "ITEM_LEVEL",
    page: 3,
    className: "바드",
  });
  for (const bad of ["metric=GOLD", "page=0", "page=201", "page=x", "className=바 드", "role=TANK"])
    assert.equal(parseRankingQuery(new URLSearchParams(bad)), null, bad);
  assert.equal(rankingSearch({ metric: "COMBAT_POWER", page: 1 }).toString(), "");
  assert.equal(rankingSearch({ metric: "ITEM_LEVEL", page: 2, server: "아만" }).toString(), "server=%EC%95%84%EB%A7%8C&metric=ITEM_LEVEL&page=2");
});

test("직업군 (M19): the address keeps the group, the api gets its classes as className repeated; 직업 wins over it", async () => {
  const q = parseRankingQuery(new URLSearchParams("classGroup=암살자"))!;
  assert.equal(q.classGroup, "암살자");
  assert.equal(rankingSearch(q).toString(), new URLSearchParams("classGroup=암살자").toString());
  assert.deepEqual(rankingApiSearch(q).getAll("className"), ["블레이드", "데모닉", "리퍼", "소울이터"]);
  assert.equal(rankingApiSearch(q).has("classGroup"), false);
  // A class and a group in one (hand-made) link: the class, never both.
  const both = parseRankingQuery(new URLSearchParams("classGroup=암살자&className=바드"))!;
  assert.deepEqual([both.className, both.classGroup], ["바드", undefined]);
  // A group we do not know (and '기타', which is no filter) is invalid.
  for (const bad of ["classGroup=도적", "classGroup=기타"]) assert.equal(parseRankingQuery(new URLSearchParams(bad)), null, bad);
  // The efficiency boards keep one class: a group in their address is dropped.
  assert.equal(parseEfficiencyQuery(new URLSearchParams("type=bracelets&classGroup=헌터")).classGroup, undefined);
  // The request: each class once, beside the other filters.
  let seen: URL | undefined;
  const fetcher = (async (input: URL) => {
    seen = input;
    return Response.json(fixture());
  }) as unknown as typeof fetch;
  await requestRankings({ metric: "COMBAT_POWER", page: 1, classGroup: "가디언나이트", server: "아만" }, "http://127.0.0.1:8080", { fetcher });
  assert.deepEqual(seen?.searchParams.getAll("className"), ["가디언나이트"]);
  assert.equal(seen?.searchParams.get("server"), "아만");
});

test("길드 (M19, api #1271): only with a server; kept in the address and sent as is; never on the efficiency boards", async () => {
  const q = parseRankingQuery(new URLSearchParams("server=아만&guild=테스트길드"))!;
  assert.equal(q.guild, "테스트길드");
  assert.equal(rankingSearch(q).get("guild"), "테스트길드");
  assert.equal(rankingApiSearch(q).get("guild"), "테스트길드");
  // No server: the guild is dropped (the api would answer 400), the rest of the link stays.
  const alone = parseRankingQuery(new URLSearchParams("guild=테스트길드&role=SUPPORT"))!;
  assert.deepEqual([alone.guild, alone.role], [undefined, "SUPPORT"]);
  // A name with a space or a symbol is no guild name: the link is invalid.
  for (const bad of ["server=아만&guild=길 드", "server=아만&guild=<x>"]) assert.equal(parseRankingQuery(new URLSearchParams(bad)), null, bad);
  assert.equal(parseEfficiencyQuery(new URLSearchParams("type=gems&server=아만&guild=테스트길드")).guild, undefined);
});

test("requests always send metric, page and size 50", async () => {
  let seen: URL | undefined;
  const fetcher = (async (input: URL) => {
    seen = input;
    return Response.json(fixture());
  }) as unknown as typeof fetch;
  const result = await requestRankings({ metric: "COMBAT_POWER", page: 2 }, "http://127.0.0.1:8080", { fetcher });
  assert.equal(result.ok, true);
  assert.equal(seen?.pathname, "/api/v1/rankings");
  assert.equal(seen?.searchParams.get("metric"), "COMBAT_POWER");
  assert.equal(seen?.searchParams.get("page"), "2");
  assert.equal(seen?.searchParams.get("size"), "50");
});

test("K32 row fields: the older sample without them still passes; text for the cells", () => {
  // The captured sample predates bestCombatPower/arkPassivePoints/classEngraving/estherWeapon.
  assert.equal(isRankingEnvelope(fixture()), true);
  const newer = fixture();
  Object.assign(newer.data.rows[0], {
    bestCombatPower: 4810.5,
    arkPassivePoints: { evolution: 140, enlightenment: 101, leap: 70 },
    classEngraving: "광기",
    estherWeapon: { refineLevel: 25, ellaStage: 2 },
  });
  assert.equal(isRankingEnvelope(newer), true);
  assert.equal(estherText({ refineLevel: 25, ellaStage: 2 }), "+25 · 엘라 2단계");
  assert.equal(estherText({ refineLevel: 8, ellaStage: null }), "+8");
  assert.equal(estherText({ refineLevel: null, ellaStage: null }), null);
  assert.equal(estherText(null), null);
  // #1138 (PM 총괄 11-19): numbers in 진화·깨달음·도약 order under that header, '-' keeps a missing one's slot.
  assert.equal(arkPassiveNumbers({ evolution: 140, enlightenment: 101, leap: 70 }), "140 · 101 · 70");
  assert.equal(arkPassiveNumbers({ evolution: null, enlightenment: 90, leap: null }), "- · 90 · -");
  assert.equal(arkPassiveNumbers({ evolution: null, enlightenment: null, leap: null }), null);
  assert.equal(arkPassiveNumbers(undefined), null);
  // The cell's label and title say the names.
  assert.equal(arkPassiveLabel({ evolution: 140, enlightenment: 101, leap: 70 }), "진화 140, 깨달음 101, 도약 70");
  assert.equal(arkPassiveLabel({ evolution: null, enlightenment: 90, leap: null }), "진화 정보 없음, 깨달음 90, 도약 정보 없음");
  assert.equal(arkPassiveLabel(null), null);
});

test("2부 day (WEB_REMOVED_KINDS EVOLUTION / LEAP): the 아크 패시브 column drops those trees, 깨달음 always stays", () => {
  const points = { evolution: 140, enlightenment: 101, leap: 70 };
  // Nothing removed (and names that are not trees): the column as before.
  for (const removed of [[], ["EQUIPMENT_QUALITY", "CUBE"]]) {
    assert.equal(arkPassiveHeader(removed), "진화·깨달음·도약");
    assert.equal(arkPassiveNumbers(points, removed), "140 · 101 · 70");
  }
  assert.equal(arkPassiveHeader(["EVOLUTION"]), "깨달음·도약");
  assert.equal(arkPassiveNumbers(points, ["EVOLUTION"]), "101 · 70");
  assert.equal(arkPassiveLabel(points, ["LEAP"]), "진화 140, 깨달음 101");
  assert.equal(arkPassiveHeader(["EVOLUTION", "LEAP"]), "깨달음");
  assert.deepEqual(arkPassiveSlots(["EVOLUTION", "LEAP"]), [["enlightenment", "깨달음"]]);
  assert.equal(arkPassiveNumbers(points, ["EVOLUTION", "LEAP"]), "101");
  assert.equal(arkPassiveLabel(points, ["EVOLUTION", "LEAP"]), "깨달음 101");
  // Only a removed tree known: nothing to show, as when none is known.
  assert.equal(arkPassiveNumbers({ evolution: 140, enlightenment: null, leap: null }, ["EVOLUTION", "LEAP"]), null);
});

const efficiencySample = () => {
  const base = fixture();
  return {
    code: "RANKING_SUCCESS",
    message: "ok",
    data: {
      meta: base.data.meta,
      kind: "BRACELET",
      ruleVersion: "efficiency-v1",
      populationNote: "캐릭터 검색으로 장비를 관측해 효율을 계산한 캐릭터만 순위에 들어갑니다.",
      page: 1,
      size: 50,
      rows: [
        {
          rank: 1, characterName: "효율1", serverName: "아만", className: "블래스터", position: "DEALER",
          itemLevel: 1780, combatPower: 4700.5, valuePercent: 15.97, observedAt: "2026-10-12T09:00:00Z",
          topPercent: 0.43, tier: "TOP1",
        },
      ],
    },
  };
};

test("efficiency ranking: contract, shareable query and the backend path per kind", async () => {
  assert.equal(isEfficiencyEnvelope(efficiencySample()), true);
  const broken = efficiencySample();
  (broken.data.rows[0] as Record<string, unknown>).valuePercent = "15%";
  assert.equal(isEfficiencyEnvelope(broken), false);
  assert.deepEqual(parseEfficiencyQuery(new URLSearchParams("type=gems&metric=ITEM_LEVEL&page=2&server=아만")), { server: "아만", page: 2 });
  assert.deepEqual(parseEfficiencyQuery(new URLSearchParams("type=gems&page=999")), { page: 1 });
  assert.equal(efficiencySearch("bracelets", { page: 1 }).toString(), "type=bracelets");
  const seen: string[] = [];
  const fetcher = (async (input: URL) => {
    seen.push(`${input.pathname}?${input.searchParams}`);
    return Response.json(efficiencySample());
  }) as unknown as typeof fetch;
  assert.equal((await requestEfficiencyRanking("bracelets", { page: 2 }, "http://127.0.0.1:8080", { fetcher })).ok, true);
  await requestEfficiencyRanking("gems", { page: 1, server: "아만" }, "http://127.0.0.1:8080", { fetcher });
  assert.equal(seen[0], "/api/v1/rankings/bracelets?page=2&size=50");
  assert.match(seen[1], /^\/api\/v1\/rankings\/ark-grid-gems\?server=.+&page=1&size=50$/);
});

test("efficiency definition follows ruleVersion (api #647)", () => {
  assert.match(efficiencyDefinition("bracelets", "bracelet-real-v1"), /캐릭터 화면의 팔찌 효율과 같은 값/);
  assert.match(efficiencyDefinition("gems", "ark-grid-real-v2"), /캐릭터 화면의 아크 그리드 효율과 같은 값/);
  // Any other version (the first, or one we do not know) keeps the combat power wording.
  assert.match(efficiencyDefinition("bracelets", "efficiency-v1"), /팔찌를 뺀 전투력과 비교/);
  assert.match(efficiencyDefinition("gems", ""), /젬 옵션을 뺀 전투력과 비교/);
});
