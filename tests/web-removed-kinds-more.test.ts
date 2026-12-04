// 2부 날에 뺄 수 있는 종류를 더함(PM 총괄 12-04): api 이름 EQUIPMENT_REFINE · ARM_GUARD · ENGRAVING_LEVEL(api의
// SPEC_UP_REMOVED_KINDS와 같은 철자). 넣지 않으면 그대로이고, 넣은 하나는 그 종류의 시뮬레이터 편집기 · 바꾸기 · 이름만 뺀다.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { isRemovedChange, parseSimRemovedKinds, SIM_REMOVABLE, withoutRemovedParts } from "../lib/combat-power/removed-kinds";
import { parseWebRemovedKinds, unknownWebRemovedKinds } from "../lib/removed-kinds";
import { engravingCardTitle, gearCardWords, openNote } from "../lib/combat-power/open-note";
import { pathScopeLead } from "../lib/spec-up/path";
import { rankingWidths, showsEstherColumn } from "../lib/stats/rankings";
import { classStatsDescription, parseClassBuildsQuery } from "../lib/stats/class-builds";
import { compareBuild } from "../lib/stats/build-compare";
import { withoutRemovedRows } from "../lib/spec-up/model";
import { simulatorPath } from "../lib/spec-up/goal";

const NEW = ["EQUIPMENT_REFINE", "ARM_GUARD", "ENGRAVING_LEVEL"] as const;
const only = (...names: string[]) => (kind: string) => names.includes(kind);

test("the three api names are known on the web and to the simulator, spelled as the api's", () => {
  assert.deepEqual(unknownWebRemovedKinds(NEW.join(",")), []);
  assert.deepEqual(parseWebRemovedKinds(NEW.join(",")), [...NEW]);
  for (const name of NEW) assert.ok((SIM_REMOVABLE as readonly string[]).includes(name), name);
  assert.deepEqual(parseSimRemovedKinds("ENGRAVING_LEVEL, ARM_GUARD ,EQUIPMENT_REFINE"), [...NEW]);
  // Not other spellings.
  assert.deepEqual(parseSimRemovedKinds("REFINE,ARMGUARD,ENGRAVING,equipment_refine"), []);
});

// The api names are the api's change kinds (PM-프론트 #2321): read from the synced simulator contract, so a misspelt
// name (or the api renaming a kind) fails here instead of silently hiding nothing on 2부 day.
test("the three api names are change kinds in the synced simulator contract, and each refuses that kind", () => {
  const contract = JSON.parse(readFileSync(new URL("../contracts/combat-power.openapi.json", import.meta.url), "utf8"));
  const kinds: string[] = contract.components.schemas.ChangeRequest.properties.kind.enum;
  for (const name of NEW) {
    assert.ok((SIM_REMOVABLE as readonly string[]).includes(name), `${name} in SIM_REMOVABLE`);
    assert.ok(kinds.includes(name), `${name} is a ChangeRequest.kind in contracts/combat-power.openapi.json`);
    assert.equal(isRemovedChange({ kind: name } as never, parseSimRemovedKinds(name)), true, name);
  }
});

test("each name refuses exactly its own change kind", () => {
  const kinds = ["EQUIPMENT_REFINE", "ARM_GUARD", "ENGRAVING_LEVEL", "STONE_ENGRAVING", "EQUIPMENT_ADVANCED_REFINE", "EQUIPMENT_QUALITY", "GEM_LEVEL"];
  for (const name of NEW)
    for (const kind of kinds)
      assert.equal(isRemovedChange({ kind } as never, parseSimRemovedKinds(name)), kind === name, `${name} → ${kind}`);
  for (const kind of NEW) assert.equal(isRemovedChange({ kind } as never, []), false, kind);
});

const gear = [
  // weapon: refine + quality + advanced
  { index: 0, type: "무기", refine: 25, quality: 100, advanced: 40 },
  // armour with refine only (quality unread, no advanced)
  { index: 1, type: "투구", refine: 24, quality: null, advanced: null },
  // armour with refine and advanced
  { index: 2, type: "상의", refine: 23, quality: null, advanced: 30 },
];
const current = {
  gear,
  engravings: [{ name: "원한", level: 4 }],
  stones: [{ name: "원한", level: 2 }],
  armGuard: { level: 10, grade: "고대" },
  gems: [{ slot: 0, level: 10 }],
};

test("nothing listed (or only other names): the parts are the very same object", () => {
  assert.equal(withoutRemovedParts(current, []), current);
  assert.equal(withoutRemovedParts(current, parseSimRemovedKinds("EQUIPMENT_QUALITY,POLISH,ABILITY_STONE")), current);
});

test("EQUIPMENT_REFINE: no refine on any row; a row with nothing else to edit goes; the rest stays", () => {
  const out = withoutRemovedParts(current, ["EQUIPMENT_REFINE"]);
  assert.deepEqual(
    out.gear.map((item) => [item.index, item.refine, item.quality, item.advanced]),
    [
      [0, null, 100, 40],
      [2, null, null, 30],
    ],
  );
  assert.equal(out.engravings, current.engravings);
  assert.equal(out.stones, current.stones);
  assert.equal(out.armGuard, current.armGuard);
  assert.equal(out.gems, current.gems);
});

test("ARM_GUARD: no arm guard card; the rest stays", () => {
  const out = withoutRemovedParts(current, ["ARM_GUARD"]);
  assert.equal(out.armGuard, null);
  assert.equal(out.gear, current.gear);
  assert.equal(out.engravings, current.engravings);
});

test("ENGRAVING_LEVEL: no engraving rows; the stone rows stay", () => {
  const out = withoutRemovedParts(current, ["ENGRAVING_LEVEL"]);
  assert.deepEqual(out.engravings, []);
  assert.equal(out.stones, current.stones);
  assert.equal(out.gear, current.gear);
  assert.equal(out.armGuard, current.armGuard);
});

test("the gear card's words name only what is left; with nothing removed, today's words", () => {
  assert.deepEqual(gearCardWords(only()), { heading: "장비 재련·품질", empty: "재련 단계나 품질을 읽은 장비가 없어요.", shown: true });
  assert.deepEqual(gearCardWords(only("EQUIPMENT_QUALITY")), { heading: "장비 재련", empty: "재련 단계를 읽은 장비가 없어요.", shown: true });
  assert.deepEqual(gearCardWords(only("EQUIPMENT_REFINE")), { heading: "장비 품질", empty: "품질을 읽은 장비가 없어요.", shown: true });
  assert.deepEqual(gearCardWords(only("EQUIPMENT_REFINE", "EQUIPMENT_QUALITY")), {
    heading: "장비 상급 재련",
    empty: "상급 재련 단계를 읽은 장비가 없어요.",
    shown: true,
  });
  assert.equal(gearCardWords(only("EQUIPMENT_REFINE", "EQUIPMENT_QUALITY", "EQUIPMENT_ADVANCED_REFINE")).shown, false);
});

test("the engraving card's title: 각인·스톤 today, the one left otherwise", () => {
  assert.equal(engravingCardTitle(only()), "각인·스톤");
  assert.equal(engravingCardTitle(only("ABILITY_STONE")), "각인");
  assert.equal(engravingCardTitle(only("ENGRAVING_LEVEL")), "어빌리티 스톤");
});

test("the editors' note drops each listed kind's word, and only it", () => {
  const today = openNote(true, only());
  const todayOff = openNote(false, only());
  assert.equal(
    openNote(true, only("ENGRAVING_LEVEL")),
    today.replace("·각인·", "·"),
  );
  assert.equal(openNote(true, only("ARM_GUARD")), today.replace("·팔 보호구·", "·"));
  assert.equal(openNote(true, only("EQUIPMENT_REFINE")), today.replace("·재련·", "·"));
  assert.equal(
    openNote(false, only("EQUIPMENT_REFINE")),
    todayOff.replace("·무기 재련·", "·").replace("방어구 재련·", ""),
  );
  // A stone left without 각인 still reads as 스톤.
  assert.ok(openNote(true, only("ENGRAVING_LEVEL")).includes("·스톤·"));
});

test("the spec-up lead drops 재련 · 각인 · 완갑 by those names, and only them", () => {
  const today = "보석·재련·상급 재련·품질·각인·완갑·어빌리티 스톤 단계를 다뤄요.";
  assert.equal(pathScopeLead([]), today);
  assert.equal(pathScopeLead(["EQUIPMENT_REFINE"]), "보석·상급 재련·품질·각인·완갑·어빌리티 스톤 단계를 다뤄요.");
  assert.equal(pathScopeLead(["ENGRAVING_LEVEL"]), "보석·재련·상급 재련·품질·완갑·어빌리티 스톤 단계를 다뤄요.");
  assert.equal(pathScopeLead(["ARM_GUARD"]), "보석·재련·상급 재련·품질·각인·어빌리티 스톤 단계를 다뤄요.");
});

// The two web-only names (PM 총괄 12-04; the simulator has no 에스더 무기 or 카드 editor): ESTHER_WEAPON takes the rankings'
// 에스더 무기 column out, CARD 직업 통계's 카드 세트 (section, fix, 대세 빌드 비교 row, page description).
test("ESTHER_WEAPON and CARD are known web names; the simulator takes neither", () => {
  assert.deepEqual(unknownWebRemovedKinds("ESTHER_WEAPON,CARD"), []);
  assert.deepEqual(parseWebRemovedKinds("CARD, ESTHER_WEAPON"), ["ESTHER_WEAPON", "CARD"]);
  assert.deepEqual(parseSimRemovedKinds("ESTHER_WEAPON,CARD"), []);
});

test("ESTHER_WEAPON: the rankings drop the 에스더 무기 column (its width) and keep every other", () => {
  const widths = [4.6, 14, 6.6, 10.7, 7, 7.5, 7.1, 9.5, 9.4, 9.7, 8.3];
  assert.equal(showsEstherColumn([]), true);
  assert.equal(showsEstherColumn(["CARD", "EVOLUTION"]), true);
  assert.equal(showsEstherColumn(["ESTHER_WEAPON"]), false);
  assert.equal(rankingWidths(widths, []), widths);
  assert.deepEqual(rankingWidths(widths, ["ESTHER_WEAPON"]), [4.6, 14, 6.6, 10.7, 7, 7.5, 7.1, 9.5, 9.4, 8.3]);
});

test("CARD: an old link's 카드 세트 fix goes; the section's 대세 빌드 비교 row goes; the description drops it", () => {
  const address = new URLSearchParams("fixCardSet=세상을 구하는 빛&fixEngraving=원한");
  assert.equal(parseClassBuildsQuery("블레이드", address)!.fix!.cardSet, "세상을 구하는 빛");
  assert.equal(parseClassBuildsQuery("블레이드", address, ["ESTHER_WEAPON"])!.fix!.cardSet, "세상을 구하는 빛");
  assert.deepEqual(parseClassBuildsQuery("블레이드", address, ["CARD"])!.fix, { engravings: ["원한"], bracelet: [] });
  assert.equal(parseClassBuildsQuery("블레이드", new URLSearchParams("fixCardSet=세상을 구하는 빛"), ["CARD"])!.fix, undefined);
  const ids = (removed?: string[]) => compareBuild({} as never, null, null, removed).map((section) => section.id);
  assert.ok(ids().includes("cards"));
  assert.deepEqual(ids(["CARD"]), ids().filter((id) => id !== "cards"));
  assert.deepEqual(ids(["ESTHER_WEAPON"]), ids());
  assert.equal(
    classStatsDescription("블레이드"),
    "LOAKraken이 확인한 로스트아크 블레이드 캐릭터의 직업 각인, 각인 조합, 아크 패시브 포인트, 보석, 카드 세트, 주력 특성과 팔찌 특성 통계예요.",
  );
  assert.equal(
    classStatsDescription("블레이드", ["CARD"]),
    "LOAKraken이 확인한 로스트아크 블레이드 캐릭터의 직업 각인, 각인 조합, 아크 패시브 포인트, 보석, 주력 특성과 팔찌 특성 통계예요.",
  );
});

// PM-프론트 #2321 P2: the api may still send rows of a kind the web removes (its own list does not have the three api
// names yet). The spec-up list drops them and the path / goal simulator link skips their steps, so no 적용해 보기 opens
// a change the proxy refuses.
test("spec-up: a removed kind's rows are dropped from the list; nothing listed is the very same answer", () => {
  const row = (id: string, kind: string, change: Record<string, unknown> | null) => ({ id, kind, change }) as never;
  const guide = {
    sort: "EFFICIENCY",
    candidates: [
      row("w", "EQUIPMENT_REFINE", { kind: "EQUIPMENT_REFINE", index: 0, refine: 21 }),
      // 완갑 rows come as kind EQUIPMENT_REFINE with change.kind ARM_GUARD (api).
      row("g", "EQUIPMENT_REFINE", { kind: "ARM_GUARD", level: 15 }),
      row("e", "ENGRAVING_LEVEL", { kind: "ENGRAVING_LEVEL", name: "원한", level: 4 }),
      row("s", "STONE_ENGRAVING", { kind: "STONE_ENGRAVING", name: "원한", level: 2 }),
      row("j", "GEM_LEVEL", null),
    ],
  };
  const ids = (removed: string[]) => withoutRemovedRows(guide, parseSimRemovedKinds(removed.join(",")))!.candidates.map((c) => (c as { id: string }).id);
  assert.equal(withoutRemovedRows(guide, []), guide);
  assert.equal(withoutRemovedRows(guide, parseSimRemovedKinds("POLISH,EQUIPMENT_QUALITY")), guide);
  assert.equal(withoutRemovedRows(undefined, ["ARM_GUARD"]), undefined);
  assert.deepEqual(ids(["EQUIPMENT_REFINE"]), ["g", "e", "s", "j"]);
  assert.deepEqual(ids(["ARM_GUARD"]), ["w", "e", "s", "j"]);
  assert.deepEqual(ids(["ENGRAVING_LEVEL"]), ["w", "g", "s", "j"]);
  assert.deepEqual(ids(["EQUIPMENT_REFINE", "ARM_GUARD", "ENGRAVING_LEVEL"]), ["s", "j"]);
});

test("spec-up path: a removed kind's step is skipped in the simulator link, the rest go in order", () => {
  const step = (change: Record<string, unknown>) => ({ change }) as never;
  const steps = [
    step({ kind: "ENGRAVING_LEVEL", name: "원한", level: 4 }),
    step({ kind: "ARM_GUARD", level: 15 }),
    step({ kind: "STONE_ENGRAVING", name: "원한", level: 2 }),
  ];
  const today = simulatorPath(steps);
  assert.deepEqual(today.changes.map((c) => c.kind), ["ENGRAVING_LEVEL", "ARM_GUARD", "STONE_ENGRAVING"]);
  assert.equal(today.skipped, 0);
  const without = simulatorPath(steps, undefined, false, false, ["ARM_GUARD", "ENGRAVING_LEVEL"]);
  assert.deepEqual(without.changes.map((c) => c.kind), ["STONE_ENGRAVING"]);
  assert.equal(without.skipped, 2);
});