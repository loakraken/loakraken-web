// 2부 재련 (api, game.era=2): the four refining operations answer 422 GAME_UPDATE_UNSUPPORTED before anything else but a
// malformed body. The web passes that code on (it read as a 502 'official API' line before), says why in PM 총괄's
// sentence on all three refining screens (일반 · 상급 · 돌파석), and offers no retry: asking again brings the same answer.
// Era 1 answers are unchanged.
import assert from "node:assert/strict";
import test from "node:test";
import { GAME_UPDATE_COPY } from "../lib/api/game-update";
import { advancedFailureCopy } from "../lib/refining/advanced";
import { refiningFailureCopy, refiningRetryable } from "../lib/refining/model";
import { specialFailureCopy, rankingTargets } from "../lib/refining/special";
import { requestAdvancedPlan, requestPlan, requestSpecialStoneValues } from "../lib/refining/upstream";

const origin = "http://127.0.0.1:8080";
const SENTENCE = "게임 업데이트로 재련 규칙이 바뀌어 아직 계산하지 않아요.";
const answer = (body: unknown, status: number) =>
  (async () => Response.json(body, { status })) as unknown as typeof fetch;
const held = answer({ code: "GAME_UPDATE_UNSUPPORTED", message: SENTENCE }, 422);

const calls = [
  ["plans", (fetcher: typeof fetch) => requestPlan({ grade: "UPHWA", equipmentType: "ARMOR", fromStage: 18, toStage: 20 }, origin, { fetcher })],
  ["advanced-plans", (fetcher: typeof fetch) => requestAdvancedPlan({ grade: "UPHWA", equipmentType: "ARMOR", fromStage: 0, toStage: 20 }, origin, { fetcher })],
  ["special-stone-values", (fetcher: typeof fetch) => requestSpecialStoneValues({ targets: rankingTargets() }, origin, { fetcher })],
] as const;

test("a 422 GAME_UPDATE_UNSUPPORTED reaches the screen as itself on all three refining calls", async () => {
  for (const [name, call] of calls) {
    const result = await call(held);
    assert.deepEqual(result.ok ? null : result.error, { code: "GAME_UPDATE_UNSUPPORTED", status: 422 }, name);
    // Any other code on a 422 is not passed on as itself: the generic line, not this one.
    const other = await call(answer({ code: "SOMETHING_ELSE" }, 422));
    assert.equal(other.ok ? null : other.error.code, "LOST_ARK_API_ERROR", name);
  }
});

test("the three screens say why in PM 총괄's sentence, with no retry", () => {
  const error = { code: "GAME_UPDATE_UNSUPPORTED", status: 422 };
  const expected = { title: "아직 계산하지 않아요", text: SENTENCE };
  assert.deepEqual(GAME_UPDATE_COPY.refining, expected);
  assert.deepEqual(refiningFailureCopy(error), expected);
  assert.deepEqual(advancedFailureCopy(error), expected);
  assert.deepEqual(specialFailureCopy(error), expected);
  assert.equal(refiningRetryable(error), false);
});

test("era 1 answers keep their own lines and their retry", () => {
  for (const code of ["REFINING_PRICE_PENDING", "REFINING_SOLVE_BUSY", "LOST_ARK_API_ERROR", "INVALID_REQUEST"])
    assert.equal(refiningRetryable({ code }), true, code);
  assert.equal(refiningFailureCopy({ code: "LOST_ARK_API_ERROR" }).title, "재련 비용을 계산하지 못했어요");
  assert.equal(advancedFailureCopy({ code: "REFINING_PRICE_PENDING" }).title, "재료 시세를 모으고 있어요");
  assert.equal(specialFailureCopy({ code: "REFINING_SOLVE_BUSY" }).title, "계산이 몰려 있어요");
});
