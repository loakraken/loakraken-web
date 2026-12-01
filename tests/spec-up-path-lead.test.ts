// 추천 순서의 첫 줄과 범위 안내(F2, PM 총괄 12-02): 2부 날(WEB_REMOVED_KINDS)에는 업데이트가 없앤 종류를 부르지 않는다.
// 아무것도 빼지 않으면 지금 문장 그대로.
import assert from "node:assert/strict";
import test from "node:test";
import type { GoalStep } from "../lib/spec-up/goal";
import { PATH_SCOPE_LEAD, pathScopeLead, pathScopeNote } from "../lib/spec-up/path";

const TWO_BU = ["EQUIPMENT_QUALITY", "POLISH", "ABILITY_STONE", "KARMA_LEVEL", "EQUIPMENT_ADVANCED_REFINE", "EVOLUTION", "LEAP"];

test("the lead names every kind today, and drops 상급 재련 · 품질 · 어빌리티 스톤 on a 2부 day", () => {
  assert.equal(PATH_SCOPE_LEAD, "보석·재련·상급 재련·품질·각인·완갑·어빌리티 스톤 단계를 다뤄요.");
  assert.equal(pathScopeLead([]), PATH_SCOPE_LEAD);
  assert.equal(pathScopeLead(TWO_BU), "보석·재련·각인·완갑 단계를 다뤄요.");
  // Each name on its own.
  assert.equal(pathScopeLead(["EQUIPMENT_QUALITY"]), "보석·재련·상급 재련·각인·완갑·어빌리티 스톤 단계를 다뤄요.");
  assert.equal(pathScopeLead(["ABILITY_STONE"]), "보석·재련·상급 재련·품질·각인·완갑 단계를 다뤄요.");
  assert.equal(pathScopeLead(["EQUIPMENT_ADVANCED_REFINE"]), "보석·재련·품질·각인·완갑·어빌리티 스톤 단계를 다뤄요.");
  // Names that are not this sentence's change nothing.
  assert.equal(pathScopeLead(["EVOLUTION", "LEAP", "BRACELET_EFFECT"]), PATH_SCOPE_LEAD);
});

test("the scope note never names a kind the 2부 day removes (not yet, nor covered)", () => {
  const steps = (...kinds: string[]) => kinds.map((kind, i) => ({ order: i + 1, kind })) as GoalStep[];
  const note = (fields: Record<string, unknown>, removed: string[], ...kinds: string[]) =>
    pathScopeNote({ steps: steps(...kinds), ...fields } as Parameters<typeof pathScopeNote>[0], removed);
  // Today: both off → 'not yet' for both.
  assert.equal(note({}, []), "깨달음 카르마 · 장신구 연마 단계는 아직 추천 순서에 넣지 않아요.");
  // 2부 day: both removed → nothing to say.
  assert.equal(note({}, TWO_BU), null);
  assert.equal(note({ polishStepsConsidered: true, karmaStepsConsidered: true }, TWO_BU, "POLISH", "KARMA_LEVEL"), null);
  // One removed: only the other is named.
  assert.equal(note({}, ["POLISH"]), "깨달음 카르마 단계는 아직 추천 순서에 넣지 않아요.");
  assert.equal(note({ karmaStepsConsidered: true }, ["POLISH"], "KARMA_LEVEL"), "이 순서는 깨달음 카르마 단계도 다뤄요.");
});

// PM 총괄 12-02 (b): the env value goes through the same parser as the server (exact upper-case names); an unknown or
// lower-case name removes nothing, so both sentences stay today's.
test("WEB_REMOVED_KINDS with only unknown or lower-case names changes neither sentence", async () => {
  const { simRemovedKinds } = await import("../lib/tools/flags");
  for (const raw of ["polish,equipment_quality", "UNKNOWN_KIND", "Ability_Stone, karma_level", " , ", ""]) {
    const removed = simRemovedKinds({ WEB_REMOVED_KINDS: raw });
    assert.deepEqual(removed, [], raw);
    assert.equal(pathScopeLead(removed), PATH_SCOPE_LEAD, raw);
    assert.equal(
      pathScopeNote({ steps: [], polishStepsConsidered: false, karmaStepsConsidered: false } as unknown as Parameters<typeof pathScopeNote>[0], removed),
      "깨달음 카르마 · 장신구 연마 단계는 아직 추천 순서에 넣지 않아요.",
      raw,
    );
  }
  // Unset: the same.
  assert.deepEqual(simRemovedKinds({}), []);
  // The real names next to an unknown one: only the real ones count.
  assert.equal(pathScopeLead(simRemovedKinds({ WEB_REMOVED_KINDS: "EQUIPMENT_QUALITY,nope" })), "보석·재련·상급 재련·각인·완갑·어빌리티 스톤 단계를 다뤄요.");
});
