// 재련 한꺼번에 (PM 총괄 12-01, reference spec L52): one refine stage on the picked parts, each as the ordinary per-part
// 재련 edit (one setEdits, one 이전 step); a part already at the stage gets no edit; a later per-part pick wins; the parts
// are the gear rows whose 재련 is open (the armour gate as for one row), read from the rows, never a fixed list.
import assert from "node:assert/strict";
import test from "node:test";
import { NO_EDITS, refineBulk, refineBulkParts, toChanges, type Current } from "../lib/combat-power/model";

const range = { min: 10, max: 25 };
const gear = [
  { index: 0, type: "무기", refine: 20, quality: 90 },
  { index: 1, type: "투구", refine: 18, quality: 95 },
  { index: 2, type: "상의", refine: 20, quality: 95 },
  { index: 3, type: "장갑", refine: 17, quality: 95 },
  // Not read: no row to set.
  { index: 4, type: "하의", refine: null, quality: 95 },
];
const withArmor = { gems: [], gear, polish: [], armor: true } as unknown as Current;
const weaponOnly = { ...withArmor, armor: false } as Current;
const refines = (edits: typeof NO_EDITS, current: Current) =>
  toChanges(edits, current, range).filter((change) => change.kind === "EQUIPMENT_REFINE").map((c) => [c.index, c.refine]);

test("the parts: the rows whose 재련 is open; the armour gate shut leaves the weapon alone (no bulk)", () => {
  assert.deepEqual(refineBulkParts(withArmor).map((item) => item.type), ["무기", "투구", "상의", "장갑"]);
  assert.deepEqual(refineBulkParts(weaponOnly).map((item) => item.type), ["무기"]);
  // Read from the rows: a slot the 2부 data adds is a part with no code change.
  const more = { ...withArmor, gear: [...gear, { index: 9, type: "허리띠", refine: 3, quality: null }] } as unknown as Current;
  assert.deepEqual(refineBulkParts(more).map((item) => item.type), ["무기", "투구", "상의", "장갑", "허리띠"]);
});

test("one stage on the picked parts: the ordinary per-part edits; a part already at the stage gets none", () => {
  const parts = refineBulkParts(withArmor);
  // The armour picked (투구 18, 상의 20, 장갑 17) to +20: 상의 is already +20, so no edit for it.
  const bulk = refineBulk(NO_EDITS, parts, [1, 2, 3], 20);
  assert.deepEqual(bulk.refine, { 1: 20, 3: 20 });
  assert.deepEqual(refines(bulk, withArmor), [
    [1, 20],
    [3, 20],
  ]);
  // The weapon not picked keeps its own edit (or none); the other kinds are untouched.
  const before = { ...NO_EDITS, refine: { 0: 22 }, quality: { 0: 100 } };
  const after = refineBulk(before, parts, [1, 3], 21);
  assert.deepEqual(after.refine, { 0: 22, 1: 21, 3: 21 });
  assert.deepEqual(after.quality, { 0: 100 });
});

test("a later per-part pick wins; a bulk back to a part's own stage drops its edit", () => {
  const parts = refineBulkParts(withArmor);
  const bulk = refineBulk(NO_EDITS, parts, [1, 2, 3], 22);
  const picked = { ...bulk, refine: { ...bulk.refine, 2: 24 } };
  assert.deepEqual(refines(picked, withArmor), [
    [1, 22],
    [2, 24],
    [3, 22],
  ]);
  // A second bulk to 18 on 투구 · 장갑: 투구 wears 18, so its edit goes; 장갑 goes to 18; 상의 keeps its pick.
  const again = refineBulk(picked, parts, [1, 3], 18);
  assert.deepEqual(again.refine, { 2: 24, 3: 18 });
});

test("the armour gate still holds: with it shut an armour edit sends nothing, as for one row", () => {
  const bulk = refineBulk(NO_EDITS, gear as unknown as Current["gear"], [1, 3], 22);
  assert.deepEqual(refines(bulk, weaponOnly), []);
});
