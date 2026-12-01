import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { isGoalStepEnvelope } from "../lib/spec-up/validate";
import { GOAL_STEP_UNAVAILABLE, requestSpecUpGoalStep } from "../lib/spec-up/upstream";

const read = (name: string) => JSON.parse(readFileSync(new URL(`./spec-up-fixtures/${name}`, import.meta.url), "utf8"));
const origin = "http://127.0.0.1:8080";

// api #1218: 백엔드's own goal step answer is the candidate detail's shape with its own success code.
test("goal step: the api's sample passes, another success code does not", () => {
  const step = read("character-spec-up-goal-step.json");
  assert.equal(isGoalStepEnvelope(step), true);
  assert.equal(isGoalStepEnvelope({ ...step, code: "SPEC_UP_PATH_STEP_DETAIL_SUCCESS" }), false);
});

test("goal step request: checked before the call, the goal's target and 재화 가치 sent, its error table kept", async () => {
  const urls: URL[] = [];
  const answer = (status: number, body: unknown) =>
    (async (url: URL) => {
      urls.push(url);
      return Response.json(body, { status });
    }) as unknown as typeof fetch;
  const ok = await requestSpecUpGoalStep("스펙목표단계", "2", "12507.5", origin, { fetcher: answer(200, read("character-spec-up-goal-step.json")) }, "FUSION");
  assert.equal(ok.ok, true);
  assert.equal(urls[0].pathname, "/api/v1/characters/spec-up/goal/steps/2");
  assert.equal(urls[0].searchParams.get("targetCombatPower"), "12507.5");
  assert.equal(urls[0].searchParams.get("freeCurrencies"), "FUSION");
  // The goal request's own rule: above 0, two decimals at most; order 1–30; a good name.
  for (const [order, target, name] of [["2", "0", "a"], ["2", "1.234", "a"], ["2", null, "a"], ["0", "100", "a"], ["31", "100", "a"], ["1", "100", "나 쁜"]] as const) {
    const bad = await requestSpecUpGoalStep(name, order, target, origin, { fetcher: answer(200, {}) });
    assert.deepEqual(bad.ok ? null : bad.error, { code: "INVALID_REQUEST", status: 400 }, `${order} ${target} ${name}`);
  }
  assert.equal(urls.length, 1);
  const gone = await requestSpecUpGoalStep("스펙목표단계", "9", "12507", origin, { fetcher: answer(404, read("character-spec-up-goal-step-not-found.json")) });
  assert.deepEqual(gone.ok ? null : gone.error, { code: "SPEC_UP_CANDIDATE_NOT_FOUND", status: 404 });
  const range = await requestSpecUpGoalStep("스펙목표단계", "1", "99999", origin, { fetcher: answer(400, { code: "SPEC_UP_GOAL_OUT_OF_RANGE" }) });
  assert.equal(range.ok ? null : range.error.code, "SPEC_UP_GOAL_OUT_OF_RANGE");
  const busy = await requestSpecUpGoalStep("스펙목표단계", "1", "12507", origin, { fetcher: answer(429, { code: "SPEC_UP_BUSY" }) });
  assert.equal(busy.ok ? null : busy.error.code, "SPEC_UP_BUSY");
});

// An api before #1218 has no such route: the web's own code, so the client opens the candidate's detail as before.
test("goal step request: an api without the route reads as GOAL_STEP_UNAVAILABLE", async () => {
  const old = await requestSpecUpGoalStep("스펙목표단계", "1", "12507", origin, {
    fetcher: (async () => Response.json({ code: "NOT_FOUND" }, { status: 404 })) as unknown as typeof fetch,
  });
  assert.deepEqual(old.ok ? null : old.error, { code: GOAL_STEP_UNAVAILABLE, status: 404 });
});
