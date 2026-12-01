import { test } from "node:test";
import assert from "node:assert/strict";
import { isRemovedChange, parseSimRemovedKinds, SIM_REMOVABLE } from "../lib/combat-power/removed-kinds";
import { parseWebRemovedKinds, unknownWebRemovedKinds, WEB_REMOVABLE } from "../lib/removed-kinds";
import { openNote } from "../lib/combat-power/open-note";
import { simRemovedKinds, webRemovedKinds } from "../lib/tools/flags";

const ALL = "EQUIPMENT_QUALITY,POLISH,ABILITY_STONE,KARMA_LEVEL,BRACELET_EFFECT,EQUIPMENT_ADVANCED_REFINE";

test("one web list: the api's names (#1252) and the web-only ones; the simulator takes its part only", () => {
  assert.deepEqual(
    [...WEB_REMOVABLE],
    ["EQUIPMENT_QUALITY", "POLISH", "ABILITY_STONE", "KARMA_LEVEL", "EQUIPMENT_ADVANCED_REFINE", "BRACELET_EFFECT", "EVOLUTION", "LEAP", "CUBE", "BLOODSTONE_SHOP"],
  );
  assert.deepEqual(parseWebRemovedKinds("CUBE, EVOLUTION ,LEAP,BLOODSTONE_SHOP"), ["EVOLUTION", "LEAP", "CUBE", "BLOODSTONE_SHOP"]);
  // Other pages' names are known (no warning) but not the simulator's.
  assert.deepEqual(unknownWebRemovedKinds("EVOLUTION,LEAP,CUBE,BLOODSTONE_SHOP"), []);
  assert.deepEqual(simRemovedKinds({ WEB_REMOVED_KINDS: "EVOLUTION, LEAP, CUBE, BLOODSTONE_SHOP, POLISH" }), ["POLISH"]);
  assert.deepEqual(webRemovedKinds({ WEB_REMOVED_KINDS: "EVOLUTION, POLISH" }), ["POLISH", "EVOLUTION"]);
});

test("the simulator's names are the api's (#1252) plus BRACELET_EFFECT", () => {
  assert.deepEqual(
    [...SIM_REMOVABLE],
    ["EQUIPMENT_QUALITY", "POLISH", "ABILITY_STONE", "KARMA_LEVEL", "BRACELET_EFFECT", "EQUIPMENT_ADVANCED_REFINE"],
  );
});

test("WEB_REMOVED_KINDS: empty or unset removes nothing; known names in a fixed order, once; unknown names ignored", () => {
  assert.deepEqual(simRemovedKinds({}), []);
  assert.deepEqual(simRemovedKinds({ WEB_REMOVED_KINDS: "" }), []);
  assert.deepEqual(simRemovedKinds({ WEB_REMOVED_KINDS: "  ,  " }), []);
  assert.deepEqual(parseSimRemovedKinds("POLISH , EQUIPMENT_QUALITY,POLISH"), ["EQUIPMENT_QUALITY", "POLISH"]);
  // The api's form only (#1252): comma separated, exact upper case. A lower-case name or names split by spaces are unknown.
  assert.deepEqual(parseSimRemovedKinds("polish, equipment_quality"), []);
  assert.deepEqual(parseSimRemovedKinds("POLISH EQUIPMENT_QUALITY"), []);
  assert.deepEqual(unknownWebRemovedKinds("polish, POLISH EQUIPMENT_QUALITY"), ["polish", "POLISH EQUIPMENT_QUALITY"]);
  assert.deepEqual(parseSimRemovedKinds(ALL.split(",").reverse().join(", ")), [...SIM_REMOVABLE]);
  // The short names of an earlier draft, and the simulator's own kind names, are not accepted.
  assert.deepEqual(parseSimRemovedKinds("QUALITY,KARMA,ADVANCED_REFINE,STONE_ENGRAVING,FOO"), []);
  assert.deepEqual(unknownWebRemovedKinds("QUALITY, POLISH, karma"), ["QUALITY", "karma"]);
  assert.deepEqual(unknownWebRemovedKinds(ALL), []);
});

test("unknown names are warned about once, with the accepted list", () => {
  const warned: string[] = [];
  const warn = console.warn;
  console.warn = (...args: unknown[]) => void warned.push(args.join(" "));
  try {
    assert.deepEqual(simRemovedKinds({ WEB_REMOVED_KINDS: "POLISH, QUALITY" }), ["POLISH"]);
    simRemovedKinds({ WEB_REMOVED_KINDS: "POLISH, QUALITY" });
  } finally {
    console.warn = warn;
  }
  assert.equal(warned.length, 1);
  assert.match(warned[0], /^WEB_REMOVED_KINDS: ignored unknown names QUALITY; accepted: EQUIPMENT_QUALITY, POLISH, ABILITY_STONE, KARMA_LEVEL, EQUIPMENT_ADVANCED_REFINE, BRACELET_EFFECT, EVOLUTION, LEAP, CUBE, BLOODSTONE_SHOP$/);
});

test("깨달음 can never be removed: no name reaches it, and KARMA_LEVEL takes the karma level only", () => {
  assert.deepEqual(parseWebRemovedKinds("깨달음,ENLIGHTENMENT,ARK_PASSIVE,ARK_PASSIVE_POINT"), []);
  const all = parseSimRemovedKinds(ALL);
  assert.equal(isRemovedChange({ kind: "ARK_PASSIVE_POINT", tree: "깨달음", points: 40 } as never, all), false);
  assert.equal(isRemovedChange({ kind: "ARK_PASSIVE_POINT", tree: "깨달음", karmaLevel: 3 } as never, all), true);
  assert.equal(isRemovedChange({ kind: "ARK_PASSIVE_POINT", tree: "깨달음", karmaLevel: 3 } as never, ["POLISH"]), false);
});

test("a change is refused only for a listed kind", () => {
  const cases: [string, string][] = [
    ["EQUIPMENT_QUALITY", "EQUIPMENT_QUALITY"],
    ["POLISH", "POLISH"],
    ["STONE_ENGRAVING", "ABILITY_STONE"],
    ["BRACELET_EFFECT", "BRACELET_EFFECT"],
    ["EQUIPMENT_ADVANCED_REFINE", "EQUIPMENT_ADVANCED_REFINE"],
  ];
  for (const [kind, name] of cases) {
    assert.equal(isRemovedChange({ kind } as never, parseSimRemovedKinds(name)), true, kind);
    assert.equal(isRemovedChange({ kind } as never, []), false, `${kind} with an empty list`);
  }
  for (const kind of ["GEM_LEVEL", "GEM_LEVEL_ALL", "ENGRAVING_LEVEL", "EQUIPMENT_REFINE", "ARM_GUARD", "ARK_GRID_CORE", "ARK_GRID_GEM"])
    assert.equal(isRemovedChange({ kind } as never, parseSimRemovedKinds(ALL)), false, kind);
});

test("the editors' note: with nothing removed, the very sentences it always had; a removed kind is not named", () => {
  const none = () => false;
  assert.equal(
    openNote(true, none),
    "지금은 보석·품질·각인·스톤·연마·팔찌·팔 보호구·재련·상급 재련(업화 무기·방어구)·아크 그리드 코어·아크 패시브 진화와 도약을 바꿀 수 있어요. 아크 패시브 깨달음·혼돈의 별 무기 코어는 계산식을 확인하는 대로 열어요.",
  );
  assert.equal(
    openNote(false, none),
    "지금은 보석·품질·각인·스톤·연마·팔찌·팔 보호구·무기 재련·업화 무기 상급 재련·아크 그리드 코어·아크 패시브 진화와 도약을 바꿀 수 있어요. 방어구 재련·상급 재련·아크 패시브 깨달음·혼돈의 별 무기 코어는 계산식을 확인하는 대로 열어요.",
  );
  const two = (kind: string) => kind === "EQUIPMENT_QUALITY" || kind === "POLISH";
  assert.equal(
    openNote(false, two),
    "지금은 보석·각인·스톤·팔찌·팔 보호구·무기 재련·업화 무기 상급 재련·아크 그리드 코어·아크 패시브 진화와 도약을 바꿀 수 있어요. 방어구 재련·상급 재련·아크 패시브 깨달음·혼돈의 별 무기 코어는 계산식을 확인하는 대로 열어요.",
  );
  const advanced = (kind: string) => kind === "EQUIPMENT_ADVANCED_REFINE";
  assert.ok(!openNote(false, advanced).includes("상급 재련"));
  assert.ok(openNote(false, advanced).includes("아크 패시브 깨달음"));
});
