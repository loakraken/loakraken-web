// 아크 그리드 코어 단계 in 추천 순서 and 목표 경로 (the frozen core-path note: 백엔드 12-08 03:21, deltaKind 03:22, addendum
// 03:27, wording fix 04:16 through PM 총괄). A core step has change null, changes [], coreGemSwap and deltaKind "EXPECTED";
// its gain is the list line's expected gain, and from it on every value after a step includes an expected value.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { coreSwapSteps, simulatorLeftOut, simulatorPath, stepKindLabel, type GoalStep } from "../lib/spec-up/goal";
import {
  EXPECTED_STEPS_NOTE,
  extraCosts,
  firstExpectedStep,
  isExpectedStep,
  stepAfterText,
  stepCandidate,
  stepFigures,
  stepGainText,
  stepSpanText,
} from "../lib/spec-up/path";
import { signedTwo } from "../lib/spec-up/format";
import { requestSpecUpGoal } from "../lib/spec-up/upstream";

const sample = JSON.parse(readFileSync(new URL("./spec-up-fixtures/character-spec-up-goal.json", import.meta.url), "utf8"));
const two = (n: number) => n.toLocaleString("ko-KR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const swap = { gemIndex: 1, type: "안정", grade: "RARE", label: "2번 젬을 희귀 안정 젬으로 바꿀 때" };

/** The note's example step (a dealer, sort=EFFICIENCY, first step), as the api sends it. */
const core = (over: Partial<GoalStep> = {}): GoalStep =>
  ({
    order: 1,
    candidateId: "ARK_GRID_CORE:0:17",
    kind: "ARK_GRID_CORE",
    target: "질서의 해 코어 : 일섬",
    from: "고대 16P",
    to: "고대 17P",
    icon: null,
    grade: "고대",
    skillName: null,
    change: null,
    deltaCombatPower: 154.45,
    combatPowerAfter: 3812.25,
    cost: { unit: "GOLD", amount: 44632, status: "OK", code: "CORE_GEM_SWAP_EXPECTED", basis: "기준", priceObservedAt: null, stale: false },
    cumulativeCost: 44632,
    combatPowerPer10kGold: 34.61,
    extraCost: 44632,
    changes: [],
    deltaKrakenScore: null,
    krakenScoreAfter: null,
    krakenScorePer100kGold: null,
    krakenScoreNote: null,
    coreGemSwap: swap,
    deltaKind: "EXPECTED",
    ...over,
  }) as GoalStep;

/** PM 총괄 04:16 (i): a dealer's sort=KRAKEN core step at or after combatPowerStopOrder: no combat power, expected score. */
const dealerPastStop = core({ order: 4, deltaCombatPower: null, combatPowerAfter: null, combatPowerPer10kGold: null, deltaKrakenScore: 3.21, krakenScoreAfter: 612.4, krakenScorePer100kGold: 7.19 });
/** PM 총괄 04:16 (ii): a supporter's sort=KRAKEN core step: combat power null (as on every supporter KRAKEN step). */
const supporter = core({
  deltaCombatPower: null,
  combatPowerAfter: null,
  combatPowerPer10kGold: null,
  cost: { ...core().cost, code: "CORE_GEM_SWAP_EXPECTED_SUPPORT" },
  deltaKrakenScore: 5.5,
  krakenScoreAfter: 1205.5,
  krakenScorePer100kGold: 12.32,
});

test("a core step is left out of 시뮬레이터에서 열기 (change null, changes []), never read; the other steps still go in", () => {
  const steps = sample.data.steps as GoalStep[];
  // Before: [step.change] put null in, and isKarmaChange(null) threw, so the path and goal views failed.
  const withCore = simulatorPath([steps[0], core({ order: 2 }), ...steps.slice(1)]);
  const without = simulatorPath(steps);
  assert.deepEqual(withCore.changes, without.changes);
  // Not counted with the kinds the simulator does not take yet: it is counted on its own (coreSwapSteps).
  assert.equal(withCore.skipped, without.skipped);
  assert.equal(coreSwapSteps([steps[0], core({ order: 2 }), ...steps.slice(1)]), 1);
  assert.equal(coreSwapSteps(steps), 0);
  // A step with only change null (changes absent, an older field set) is left out the same way.
  assert.deepEqual(simulatorPath([core({ changes: undefined })]), { changes: [], skipped: 0 });
  assert.equal(coreSwapSteps([core({ changes: undefined })]), 1);
});

test("the simulator line says a core gem swap is an expected value it does not apply, never '아직 바꿀 수 없어'", () => {
  const opened = { changes: [{}], skipped: 0 };
  assert.equal(simulatorLeftOut(opened, 0), "");
  assert.equal(simulatorLeftOut(opened, 1), " · 아크 그리드 코어 젬 교체 1개는 기대값이라 시뮬레이터에 넣지 않고 열어요.");
  assert.equal(
    simulatorLeftOut({ changes: [{}], skipped: 2 }, 1),
    " · 2개 단계는 시뮬레이터에서 아직 바꿀 수 없어 빼고 열어요. · 아크 그리드 코어 젬 교체 1개는 기대값이라 시뮬레이터에 넣지 않고 열어요.",
  );
  // Nothing opens: after the line saying no step goes in, or alone when only core steps are left out.
  assert.equal(simulatorLeftOut({ changes: [], skipped: 1 }, 1), " · 아크 그리드 코어 젬 교체는 기대값이라 시뮬레이터에 넣지 않아요.");
  assert.equal(simulatorLeftOut({ changes: [], skipped: 0 }, 1), "아크 그리드 코어 젬 교체는 기대값이라 시뮬레이터에 넣지 않아요.");
  assert.equal(simulatorLeftOut({ changes: [], skipped: 3 }, 0), "");
});

test("a step's detail card marks its before → after as its row's after does", () => {
  assert.equal(stepSpanText(12369.67, 12524.12, true, two), "12,369.67 → 12,524.12 (기대값 포함)");
  assert.equal(stepSpanText(12345.67, 12369.67, false, two), "12,345.67 → 12,369.67");
});

test("a core step reads 아크 그리드, carries its swap to the row and costs its extraCost", () => {
  assert.equal(stepKindLabel("ARK_GRID_CORE"), "아크 그리드");
  const row = stepCandidate(core());
  assert.equal(row.change, null);
  assert.deepEqual(row.coreGemSwap, swap);
  // Any other step has no swap (the field is absent there, not null).
  assert.equal("coreGemSwap" in stepCandidate(sample.data.steps[0] as GoalStep), false);
  assert.deepEqual(extraCosts([core(), dealerPastStop]), [44632, 44632]);
});

test("only deltaKind EXPECTED is an expected step; from the first one on, values after a step include it", () => {
  assert.equal(isExpectedStep(core()), true);
  for (const deltaKind of [undefined, null, "", "MEASURED", "expected"]) assert.equal(isExpectedStep(core({ deltaKind } as never)), false, String(deltaKind));
  const measured = sample.data.steps as GoalStep[];
  assert.equal(firstExpectedStep(measured), -1);
  assert.equal(firstExpectedStep([measured[0], core({ order: 2 }), measured[1]]), 1);
  assert.equal(stepAfterText(3812.25, true, two), "→ 3,812.25 (기대값 포함)");
  assert.equal(stepAfterText(3812.25, false, two), "→ 3,812.25");
  assert.match(EXPECTED_STEPS_NOTE, /기대값/);
});

test("a combat-power path: the core step's gain says 기대 on its number", () => {
  const f = stepFigures(core(), false);
  assert.equal(stepGainText(f.gain, isExpectedStep(core()), signedTwo), "기대\u00a0+154.45");
  assert.equal(stepAfterText(f.after, true, two), "→ 3,812.25 (기대값 포함)");
});

test("(i) a dealer's 점수 효율 core step past the stop order: combat power '—' with no expected word, the score says 기대", () => {
  const cp = stepFigures(dealerPastStop, false);
  assert.equal(stepGainText(cp.gain, true, signedTwo), "—");
  assert.equal(stepAfterText(cp.after, true, two), null);
  const score = stepFigures(dealerPastStop, true);
  assert.equal(stepGainText(score.gain, true, signedTwo), "기대\u00a0+3.21");
  assert.equal(stepAfterText(score.after, true, two), "→ 612.40 (기대값 포함)");
});

test("(ii) a supporter's 점수 효율 core step: combat power null (never the step before's), the score says 기대", () => {
  const cp = stepFigures(supporter, false);
  assert.equal(cp.gain, null);
  assert.equal(cp.after, null);
  assert.equal(stepGainText(cp.gain, true, signedTwo), "—");
  assert.equal(stepAfterText(cp.after, true, two), null);
  assert.equal(stepGainText(stepFigures(supporter, true).gain, true, signedTwo), "기대\u00a0+5.50");
});

test("a goal answer with a core step passes the contract (change null, changes [], coreGemSwap, deltaKind)", async () => {
  const body = structuredClone(sample);
  body.data.steps.splice(1, 0, { ...core({ order: 2 }), icon: "https://cdn.test/core.png" });
  body.data.steps.forEach((step: GoalStep, i: number) => (step.order = i + 1));
  // The api's contract (#1432) types deltaKind string or null: a measured step may send null as well as leave it out.
  body.data.steps[0].deltaKind = null;
  const result = await requestSpecUpGoal("목캐릭터", "3100", "http://backend.test", {
    fetcher: async () => new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } }),
  });
  assert.equal(result.ok, true, JSON.stringify(result).slice(0, 300));
  assert.equal(firstExpectedStep(body.data.steps), 1);
});
