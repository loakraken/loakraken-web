// 팔찌 · 젬 효율 랭킹의 2부 날 막기(api #1333, PM 총괄 12-04): CP_KILL_CARD로 비운 답에는 unavailableReasonCode가
// GAME_UPDATE_UNSUPPORTED로 오고, 웹은 '0명 기준 · 표본' 대신 게임 업데이트 안내를 보인다. 필드가 없으면 오늘 그대로.
import assert from "node:assert/strict";
import test from "node:test";
import { GAME_UPDATE_COPY } from "../lib/api/game-update";
import { efficiencyHeld } from "../lib/stats/rankings";

const answer = (extra: Record<string, unknown> = {}) => ({ rows: [], meta: { population: 0 }, ...extra }) as never;

test("held only with the exact code; a missing, null or other field is today's answer", () => {
  assert.equal(efficiencyHeld(answer({ unavailableReasonCode: "GAME_UPDATE_UNSUPPORTED" })), true);
  assert.equal(efficiencyHeld(answer()), false);
  assert.equal(efficiencyHeld(answer({ unavailableReasonCode: null })), false);
  for (const other of ["", "game_update_unsupported", "SOMETHING_NEW"])
    assert.equal(efficiencyHeld(answer({ unavailableReasonCode: other })), false, other);
  assert.equal(efficiencyHeld(undefined), false);
});

test("the notice names the ranking and never a count or a sample", () => {
  assert.equal(GAME_UPDATE_COPY.efficiencyRanking.short, "업데이트로 계산 안 함");
  assert.equal(GAME_UPDATE_COPY.efficiencyRanking.text("팔찌 효율"), "게임 업데이트로 바뀐 캐릭터 정보라 아직 팔찌 효율 랭킹을 계산하지 않아요.");
  assert.equal(GAME_UPDATE_COPY.efficiencyRanking.text("젬 효율"), "게임 업데이트로 바뀐 캐릭터 정보라 아직 젬 효율 랭킹을 계산하지 않아요.");
  assert.doesNotMatch(GAME_UPDATE_COPY.efficiencyRanking.text("팔찌 효율"), /\d|표본|명/);
});
