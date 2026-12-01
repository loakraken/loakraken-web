import { test } from "node:test";
import assert from "node:assert/strict";
import { isRemovedChange, parseSimRemovedKinds, SIM_REMOVABLE, unknownSimRemovedKinds } from "../lib/combat-power/removed-kinds";
import { openNote } from "../lib/combat-power/open-note";
import { simRemovedKinds } from "../lib/tools/flags";

const ALL = "EQUIPMENT_QUALITY POLISH ABILITY_STONE KARMA_LEVEL BRACELET_EFFECT EQUIPMENT_ADVANCED_REFINE";

test("the accepted names are the api's (#1252) plus BRACELET_EFFECT", () => {
  assert.deepEqual(
    [...SIM_REMOVABLE],
    ["EQUIPMENT_QUALITY", "POLISH", "ABILITY_STONE", "KARMA_LEVEL", "BRACELET_EFFECT", "EQUIPMENT_ADVANCED_REFINE"],
  );
});

test("SIM_REMOVED_KINDS: empty or unset removes nothing; known names in a fixed order, once; unknown names ignored", () => {
  assert.deepEqual(simRemovedKinds({}), []);
  assert.deepEqual(simRemovedKinds({ SIM_REMOVED_KINDS: "" }), []);
  assert.deepEqual(simRemovedKinds({ SIM_REMOVED_KINDS: "  ,  " }), []);
  assert.deepEqual(parseSimRemovedKinds("polish, equipment_quality POLISH"), ["EQUIPMENT_QUALITY", "POLISH"]);
  assert.deepEqual(parseSimRemovedKinds(ALL.split(" ").reverse().join(",")), [...SIM_REMOVABLE]);
  // The short names of an earlier draft, and the simulator's own kind names, are not accepted.
  assert.deepEqual(parseSimRemovedKinds("QUALITY KARMA ADVANCED_REFINE STONE_ENGRAVING FOO"), []);
  assert.deepEqual(unknownSimRemovedKinds("QUALITY, POLISH, karma"), ["QUALITY", "KARMA"]);
  assert.deepEqual(unknownSimRemovedKinds(ALL), []);
});

test("unknown names are warned about once, with the accepted list", () => {
  const warned: string[] = [];
  const warn = console.warn;
  console.warn = (...args: unknown[]) => void warned.push(args.join(" "));
  try {
    assert.deepEqual(simRemovedKinds({ SIM_REMOVED_KINDS: "POLISH, QUALITY" }), ["POLISH"]);
    simRemovedKinds({ SIM_REMOVED_KINDS: "POLISH, QUALITY" });
  } finally {
    console.warn = warn;
  }
  assert.equal(warned.length, 1);
  assert.match(warned[0], /ignored unknown names QUALITY; accepted: EQUIPMENT_QUALITY, POLISH, ABILITY_STONE, KARMA_LEVEL/);
});

test("깨달음 can never be removed: no name reaches it, and KARMA_LEVEL takes the karma level only", () => {
  assert.deepEqual(parseSimRemovedKinds("깨달음 ENLIGHTENMENT ARK_PASSIVE ARK_PASSIVE_POINT"), []);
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
