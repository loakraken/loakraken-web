// 404 CHARACTER_NOT_CACHED (the backend's copy of the character ran out) is not 409 CHANGE_TARGET_NOT_FOUND (the gear
// changed): each has its own line in the simulator and in the gem ranking (PM 총괄 12-04, QA C-5).
import assert from "node:assert/strict";
import test from "node:test";
import { combatPowerFailureCopy } from "../lib/combat-power/model";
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
