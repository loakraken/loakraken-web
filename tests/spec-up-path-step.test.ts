import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { isPathStepEnvelope } from "../lib/spec-up/validate";
import { PATH_STEP_UNAVAILABLE, requestSpecUpPathStep } from "../lib/spec-up/upstream";

const read = (name: string) => JSON.parse(readFileSync(new URL(`./spec-up-fixtures/${name}`, import.meta.url), "utf8"));
const origin = "http://127.0.0.1:8080";

// api #1208: 백엔드's own step answer (step 2 = 9→10 after 8→9 on one slot) is the candidate detail's shape.
test("path step: the api's sample passes, the candidate detail's own code does not", () => {
  const step = read("character-spec-up-path-step.json");
  assert.equal(isPathStepEnvelope(step), true);
  assert.equal(step.data.candidate.cost.amount, 2_000_000, "the step's own cost (the row's extraCost), not the slot's 260만");
  assert.deepEqual(step.data.market.map((m: { role: string; itemName: string }) => [m.role, m.itemName]), [
    ["BUY", "10레벨 겁화의 보석"],
    ["SELL", "9레벨 겁화의 보석"],
  ]);
  assert.equal(isPathStepEnvelope({ ...step, code: "SPEC_UP_DETAIL_SUCCESS" }), false);
});

test("path step request: checked before the call, the path's sort and 재화 가치 sent, its error table kept", async () => {
  const urls: URL[] = [];
  const answer = (status: number, body: unknown) =>
    (async (url: URL) => {
      urls.push(url);
      return Response.json(body, { status });
    }) as unknown as typeof fetch;
  const ok = await requestSpecUpPathStep("스펙단계", "2", "EFFICIENCY", origin, { fetcher: answer(200, read("character-spec-up-path-step.json")) }, "FUSION,SHARD");
  assert.equal(ok.ok, true);
  assert.equal(urls[0].pathname, "/api/v1/characters/spec-up/path/steps/2");
  assert.equal(urls[0].searchParams.get("sort"), "EFFICIENCY");
  assert.equal(urls[0].searchParams.get("freeCurrencies"), "SHARD,FUSION", "the api's order");
  // Bad input never reaches the api: order 0 or past 30, a sort the path does not take, a bad name.
  for (const [order, sort, name] of [["0", "EFFICIENCY", "a"], ["31", "EFFICIENCY", "a"], ["1", "COST", "a"], ["x", null, "a"], ["1", null, "나 쁜"]] as const) {
    const bad = await requestSpecUpPathStep(name, order, sort, origin, { fetcher: answer(200, {}) });
    assert.deepEqual(bad.ok ? null : bad.error, { code: "INVALID_REQUEST", status: 400 }, `${order} ${sort} ${name}`);
  }
  assert.equal(urls.length, 1);
  const gone = await requestSpecUpPathStep("스펙단계", "3", "EFFICIENCY", origin, { fetcher: answer(404, read("character-spec-up-path-step-not-found.json")) });
  assert.deepEqual(gone.ok ? null : gone.error, { code: "SPEC_UP_CANDIDATE_NOT_FOUND", status: 404 });
  const busy = await requestSpecUpPathStep("스펙단계", "1", "EFFICIENCY", origin, { fetcher: answer(429, { code: "SPEC_UP_BUSY" }) });
  assert.equal(busy.ok ? null : busy.error.code, "SPEC_UP_BUSY");
});

// An api before #1208 has no such route: a 404 without one of the step's codes is the web's own code, so the client
// opens the candidate's detail as before and either side can ship first.
test("path step request: an api without the route reads as PATH_STEP_UNAVAILABLE", async () => {
  const old = await requestSpecUpPathStep("스펙단계", "1", "EFFICIENCY", origin, {
    fetcher: (async () => Response.json({ code: "NOT_FOUND" }, { status: 404 })) as unknown as typeof fetch,
  });
  assert.deepEqual(old.ok ? null : old.error, { code: PATH_STEP_UNAVAILABLE, status: 404 });
});
