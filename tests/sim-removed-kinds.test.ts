import { test } from "node:test";
import assert from "node:assert/strict";
import { isRemovedChange, parseSimRemovedKinds } from "../lib/combat-power/removed-kinds";
import { openNote } from "../lib/combat-power/open-note";
import { simRemovedKinds } from "../lib/tools/flags";

test("SIM_REMOVED_KINDS: empty or unset removes nothing; known names in a fixed order, once; unknown names ignored", () => {
  assert.deepEqual(simRemovedKinds({}), []);
  assert.deepEqual(simRemovedKinds({ SIM_REMOVED_KINDS: "" }), []);
  assert.deepEqual(simRemovedKinds({ SIM_REMOVED_KINDS: "  ,  " }), []);
  assert.deepEqual(parseSimRemovedKinds("polish, quality POLISH"), ["QUALITY", "POLISH"]);
  assert.deepEqual(
    parseSimRemovedKinds("KARMA,ADVANCED_REFINE,BRACELET_EFFECT,ABILITY_STONE,POLISH,QUALITY"),
    ["QUALITY", "POLISH", "ABILITY_STONE", "KARMA", "BRACELET_EFFECT", "ADVANCED_REFINE"],
  );
  assert.deepEqual(parseSimRemovedKinds("FOO, STONE_ENGRAVING, EQUIPMENT_QUALITY"), []);
});

test("깨달음 can never be removed: no name reaches it, and KARMA takes the karma level only", () => {
  assert.deepEqual(parseSimRemovedKinds("깨달음 ENLIGHTENMENT ARK_PASSIVE ARK_PASSIVE_POINT"), []);
  const all = parseSimRemovedKinds("QUALITY POLISH ABILITY_STONE KARMA BRACELET_EFFECT ADVANCED_REFINE");
  assert.equal(isRemovedChange({ kind: "ARK_PASSIVE_POINT", tree: "깨달음", points: 40 } as never, all), false);
  assert.equal(isRemovedChange({ kind: "ARK_PASSIVE_POINT", tree: "깨달음", karmaLevel: 3 } as never, all), true);
  assert.equal(isRemovedChange({ kind: "ARK_PASSIVE_POINT", tree: "깨달음", karmaLevel: 3 } as never, ["POLISH"]), false);
});

test("a change is refused only for a listed kind", () => {
  const cases: [string, string][] = [
    ["EQUIPMENT_QUALITY", "QUALITY"],
    ["POLISH", "POLISH"],
    ["STONE_ENGRAVING", "ABILITY_STONE"],
    ["BRACELET_EFFECT", "BRACELET_EFFECT"],
    ["EQUIPMENT_ADVANCED_REFINE", "ADVANCED_REFINE"],
  ];
  for (const [kind, name] of cases) {
    assert.equal(isRemovedChange({ kind } as never, parseSimRemovedKinds(name)), true, kind);
    assert.equal(isRemovedChange({ kind } as never, []), false, `${kind} with an empty list`);
  }
  for (const kind of ["GEM_LEVEL", "GEM_LEVEL_ALL", "ENGRAVING_LEVEL", "EQUIPMENT_REFINE", "ARM_GUARD", "ARK_GRID_CORE", "ARK_GRID_GEM"])
    assert.equal(isRemovedChange({ kind } as never, parseSimRemovedKinds("QUALITY POLISH ABILITY_STONE KARMA BRACELET_EFFECT ADVANCED_REFINE")), false, kind);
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
  const two = (kind: string) => kind === "QUALITY" || kind === "POLISH";
  assert.equal(
    openNote(false, two),
    "지금은 보석·각인·스톤·팔찌·팔 보호구·무기 재련·업화 무기 상급 재련·아크 그리드 코어·아크 패시브 진화와 도약을 바꿀 수 있어요. 방어구 재련·상급 재련·아크 패시브 깨달음·혼돈의 별 무기 코어는 계산식을 확인하는 대로 열어요.",
  );
  const advanced = (kind: string) => kind === "ADVANCED_REFINE";
  assert.ok(!openNote(false, advanced).includes("상급 재련"));
  assert.ok(openNote(false, advanced).includes("아크 패시브 깨달음"));
});
