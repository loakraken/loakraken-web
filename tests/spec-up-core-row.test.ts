// 스펙업 아크 그리드 코어 줄의 '적용해 보기'(api #1259): change.slotIndex · grade · point가 시뮬레이터의 코어 편집
// (Edits.core[slotIndex] = {grade, point})이 되고, ?try=로 넘겨도 그대로 돌아온다. 모르는 등급, 범위 밖 포인트나
// 칸은 버튼이 없다(null).
import assert from "node:assert/strict";
import test from "node:test";
import { NO_EDITS } from "../lib/combat-power/model";
import { editsFor, readTry, tryParam, type SpecUpChange } from "../lib/spec-up/model";

const core = (fields: Record<string, unknown>) => ({ kind: "ARK_GRID_CORE", ...fields }) as unknown as SpecUpChange;

test("a core row's change becomes the simulator's own core edit", () => {
  const edits = editsFor(core({ slotIndex: 2, grade: "유물", point: 18 }), NO_EDITS);
  assert.deepEqual(edits?.core, { 2: { grade: "유물", point: 18 } });
  // Other edits stay as they were (a path's earlier steps).
  const base = { ...NO_EDITS, gemAll: 9 };
  assert.equal(editsFor(core({ slotIndex: 0, grade: "고대", point: 20 }), base)?.gemAll, 9);
});

test("an unknown grade, a point past 20 or a slot past 5 opens nothing", () => {
  assert.equal(editsFor(core({ slotIndex: 0, grade: "신화", point: 18 }), NO_EDITS), null);
  assert.equal(editsFor(core({ slotIndex: 0, grade: "유물", point: 21 }), NO_EDITS), null);
  assert.equal(editsFor(core({ slotIndex: 6, grade: "유물", point: 18 }), NO_EDITS), null);
  assert.equal(editsFor(core({ slotIndex: 0, grade: "유물", point: null }), NO_EDITS), null);
  assert.equal(editsFor(core({ grade: "유물", point: 18 }), NO_EDITS), null);
});

test("?try= keeps the core's slot, grade and point (the api's change, nulls and all)", () => {
  const api = core({ slot: null, index: null, level: null, name: null, grade: "유물", slotIndex: 0, point: 15 });
  const back = readTry(tryParam(api));
  assert.equal(back?.slotIndex, 0);
  assert.equal(back?.point, 15);
  assert.equal(back?.grade, "유물");
  assert.deepEqual(editsFor(back, NO_EDITS)?.core, { 0: { grade: "유물", point: 15 } });
  // A hand-edited address with a grade the simulator does not take: no core fields come back.
  assert.equal(readTry(JSON.stringify({ ...api, grade: "<b>" }))?.slotIndex, undefined);
});
