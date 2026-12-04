// 404 CHARACTER_NOT_CACHED (the backend's copy of the character ran out) is not 409 CHANGE_TARGET_NOT_FOUND (the gear
// changed): each has its own line in the simulator and in the gem ranking (PM 총괄 12-04, QA C-5).
import assert from "node:assert/strict";
import test from "node:test";
import { changeTarget, combatPowerFailureCopy, droppedChanges, droppedNotice, type Change } from "../lib/combat-power/model";
import { gemRankingFailureCopy } from "../lib/combat-power/gem-processing";

const OLD = "캐릭터 정보를 받은 지 오래되었어요";
const MOVED = {
  title: "캐릭터 정보가 바뀌었어요",
  text: "장비나 보석이 갱신돼 바꾼 대상을 찾지 못했어요. 캐릭터를 다시 불러와 주세요.",
};

test("simulator: not cached reads 'old, the button reads it again'; changed target keeps its line", () => {
  assert.deepEqual(combatPowerFailureCopy({ code: "CHARACTER_NOT_CACHED" }), {
    title: OLD,
    text: "다시 불러오기를 누르면 캐릭터 정보를 다시 받아 계산해요.",
  });
  assert.deepEqual(combatPowerFailureCopy({ code: "CHANGE_TARGET_NOT_FOUND" }), MOVED);
});

test("gem ranking: not cached reads as the simulator (its card has its own 다시 불러오기); changed target too", () => {
  assert.deepEqual(gemRankingFailureCopy({ code: "CHARACTER_NOT_CACHED" }), {
    title: OLD,
    text: "다시 불러오기를 누르면 캐릭터 정보를 다시 받아 계산해요.",
  });
  assert.deepEqual(gemRankingFailureCopy({ code: "CHANGE_TARGET_NOT_FOUND" }), MOVED);
});

test("a re-read that drops edits says how many: target gone or the value now worn; the same target with a new value is kept", () => {
  const before = [
    { kind: "EQUIPMENT_ADVANCED_REFINE", index: 1, level: 11 },
    { kind: "ENGRAVING_LEVEL", name: "원한", level: 4 },
    { kind: "POLISH", index: 3, line: 1, option: "A", grade: "HIGH" },
  ] as unknown as Change[];
  // The engraving is gone; the polish line now asks another grade (kept); the refine is now worn (dropped).
  const after = [{ kind: "POLISH", index: 3, line: 1, option: "A", grade: "MID" }] as unknown as Change[];
  assert.equal(droppedChanges(before, after), 2);
  assert.equal(droppedChanges(before, before), 0);
  assert.equal(droppedChanges([], after), 0);
  assert.notEqual(
    changeTarget({ kind: "BRACELET_EFFECT", line: 1, name: "a", grade: "HIGH" } as unknown as Change),
    changeTarget({ kind: "BRACELET_EFFECT", line: 2, name: "a", grade: "HIGH" } as unknown as Change),
  );
  assert.equal(droppedNotice(2), "캐릭터 장비가 바뀌어 바꾼 항목 2개를 뺐어요.");
});
