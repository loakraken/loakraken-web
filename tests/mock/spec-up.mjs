// Synthetic backend for e2e: spec-up (split from tests/mock-backend.mjs, web mock split 12-01).
import { existsSync, readFileSync } from "node:fs";
import { ADVANCED_REFINE_BASIS, counts, goalBusyOnce, read } from "./state.mjs";
import { ARMOR_GATE_NAMES, ARMOR_OPEN, AVATAR_NAME, ARMOR_RESIDUAL_CODE, ARMOR_RESIDUAL_TEXT, GUARDED, GUARD_CODE, GUARD_TEXT, UPGRADE_WEAPON, withSimulatorGear } from "./gear.mjs";
import { NEXT } from "./next.mjs";

/**
 * 아크 그리드 코어 단계 in 추천 순서 and 목표 경로 (the core-path note, behind the api's spec-up.core-path.enabled): put at
 * `at` in `steps`, after the step before it. change null, changes [], coreGemSwap, deltaKind EXPECTED; its gain is the
 * list line's expected gain; every later step's combat power is scaled by the core's expected factor (api #1436), a later
 * krakenScoreAfter carries the expected Δ score on top, and so do the cumulative costs carry its gold. `cp` null: no combat power (a supporter's, or a dealer's KRAKEN step past the stop order).
 * '코어단계' (any sort, goal), '코어단계점수' (a dealer's KRAKEN, past the CP stop), '코어단계서폿' (a supporter's KRAKEN).
 */
// '코어단계' path and goal answers as last sent (by sort / target), so a step's detail is counted on that answer's own
// steps, as the api's step detail is (from the core step on, its before and after include the expected gain).
const coreAnswers = new Map();
/** A step detail of a '코어단계' answer: that step's figures, and no market, stats or refine for the core step itself. */
function coreStepDetail(own, order, envelope, who) {
  const i = own ? own.steps.findIndex((s) => s.order === order) : -1;
  if (i < 0) return null;
  const step = own.steps[i];
  const d = envelope.data;
  Object.assign(d, {
    characterName: who,
    fetchedAt: own.fetchedAt,
    pricesAt: own.pricesAt,
    combatPowerBefore: i > 0 ? own.steps[i - 1].combatPowerAfter : own.combatPower,
    combatPowerAfter: step.combatPowerAfter,
  });
  Object.assign(d.candidate, { id: step.candidateId, kind: step.kind, target: step.target, from: step.from, to: step.to, deltaCombatPower: step.deltaCombatPower });
  const level = (text) => String(text).replace(/\D/g, "");
  if (step.kind === "ARK_GRID_CORE") Object.assign(d, { market: null, stats: [], refine: null, materials: null, goldFee: null });
  else if (d.market?.length >= 2) {
    d.market[0].itemName = `${level(step.to)}레벨 겁화의 보석`;
    d.market[1].itemName = `${level(step.from)}레벨 겁화의 보석`;
  }
  return envelope;
}
const CORE_SWAP = { gemIndex: 1, type: "안정", grade: "RARE", label: "2번 젬을 희귀 안정 젬으로 바꿀 때" };
function withCoreStep(steps, at, { cp = 154.45, score = null, support = false } = {}) {
  const prev = steps[at - 1];
  const amount = 44632;
  const step = {
    ...structuredClone(prev),
    order: at + 1,
    candidateId: "ARK_GRID_CORE:0:17",
    kind: "ARK_GRID_CORE",
    target: "질서의 해 코어 : 일섬",
    from: "고대 16P",
    to: "고대 17P",
    grade: "고대",
    skillName: null,
    change: null,
    changes: [],
    deltaCombatPower: cp,
    combatPowerAfter: cp == null || prev.combatPowerAfter == null ? null : Math.round((prev.combatPowerAfter + cp) * 100) / 100,
    cost: { ...prev.cost, unit: "GOLD", amount, status: "OK", code: support ? "CORE_GEM_SWAP_EXPECTED_SUPPORT" : "CORE_GEM_SWAP_EXPECTED", basis: "코어 젬 교체 기대 비용" },
    cumulativeCost: prev.cumulativeCost == null ? null : prev.cumulativeCost + amount,
    extraCost: amount,
    combatPowerPer10kGold: cp == null ? null : Math.round((cp / amount) * 1e6) / 100,
    deltaKrakenScore: score,
    krakenScoreAfter: score == null || prev.krakenScoreAfter == null ? null : Math.round((prev.krakenScoreAfter + score) * 100) / 100,
    krakenScorePer100kGold: score == null ? null : Math.round((score / amount) * 1e7) / 100,
    krakenScoreNote: null,
    coreGemSwap: CORE_SWAP,
    deltaKind: "EXPECTED",
  };
  // api #1436: a later step's combat power is its measure without the swap × the core's expected factor (1 + g), g the
  // core gain over the combat power where it is picked; a score after it still adds the expected Δ score.
  const factor = cp == null || prev.combatPowerAfter == null ? null : 1 + cp / prev.combatPowerAfter;
  let before = step.combatPowerAfter;
  for (const later of steps.slice(at)) {
    later.order += 1;
    if (factor != null && later.combatPowerAfter != null) {
      later.combatPowerAfter = Math.round(later.combatPowerAfter * factor * 100) / 100;
      // Δ = after − previous, so previous + Δ = after still holds (rounded to 2 decimals).
      if (later.deltaCombatPower != null && before != null) later.deltaCombatPower = Math.round((later.combatPowerAfter - before) * 100) / 100;
      before = later.combatPowerAfter;
    }
    if (score != null && later.krakenScoreAfter != null) later.krakenScoreAfter = Math.round((later.krakenScoreAfter + score) * 100) / 100;
    if (later.cumulativeCost != null) later.cumulativeCost += amount;
  }
  steps.splice(at, 0, step);
}

/** Segment 'specUp' of the mock's handler (moved as is from tests/mock-backend.mjs). */
export async function specUp({ req, url, send }) {
  // 스펙업 가이드(백엔드 #318 표본). '스펙업꺼짐'은 SPEC_UP_DISABLED, '스펙업시세'는
  // 비용 PENDING, 캐시에 없는 이름은 CHARACTER_NOT_CACHED.
  // 스펙업 목표 경로 (api #455). The backend sample (보석 8→9→10, 무기 품질) moved
  // onto the mock character's combat power and cut where it reaches the target,
  // as the backend stops there. '미존재' 404, '스펙업꺼짐' 404, '상세서포터' the
  // role reason with no steps, a target over twice today 400.
  // 스펙업 추천 순서 (api #794): the backend's sample (보석 8→9→10, 품질 unpriced)
  // moved onto the mock character's power, gem on slot 1 (extraCost as #794
  // @8bb6ee1 sends it). '스펙순서긴' repeats it to 14 steps (more than the first
  // 10 rows), '스펙순서몰림' is SPEC_UP_BUSY, '상세서포터' the role reason with no steps.
  // 재화 가치 (api #1162): freeCurrencies as the api takes it — 1~8 known groups, once each, comma-joined. Anything else
  // (an empty value too) is a 400, so a request the web should never send fails the test.
  if (url.pathname.startsWith("/api/v1/characters/spec-up") && url.searchParams.has("freeCurrencies")) {
    const FREE = ["SHARD", "LAVA_BREATH", "GLACIER_BREATH", "BOOK", "FUSION", "DESTRUCTION", "GUARDIAN", "LEAPSTONE"];
    const asked = url.searchParams.get("freeCurrencies").split(",");
    if (!asked.length || asked.length > 8 || new Set(asked).size !== asked.length || asked.some((v) => !FREE.includes(v)))
      return send({ code: "INVALID_REQUEST", message: "freeCurrencies", data: null }, 400);
  }
  if (url.pathname === "/api/v1/characters/spec-up/path") {
    counts.specUpPath = (counts.specUpPath || 0) + 1;
    const who = url.searchParams.get("characterName");
    const sort = url.searchParams.get("sort") ?? "EFFICIENCY";
    if (who === "스펙업꺼짐") return send({ code: "SPEC_UP_DISABLED", message: "", data: null }, 404);
    if (who === "미존재") return send({ code: "CHARACTER_NOT_CACHED", message: "", data: null }, 404);
    // Real answers (v0.3.15 readiness, api develop c76685dc: #1019 jumps, #1029 armor/완갑 with the CP stop, #1033 상재):
    // '실표본<n>' serves spec-up-fixtures/v0315/<n>-<SORT>.json as saved, names already placeholders.
    if (who?.startsWith("실표본")) {
      const file = new URL(`../spec-up-fixtures/v0315/${who.slice(3)}-${sort}.json`, import.meta.url);
      // 점수 효율 is offered by the list answer's supportOrderAvailable (on for '실표본', below).
      // The switch fields (api, v0.3.15, PM 총괄 11-21): saved on a stub api with both switches on, so 1 and 2 say so —
      // 실표본1 has no karma step (on, none picked: the note follows the field, not the steps); 3 and 4 stay as saved,
      // an api before the fields.
      const considered = { 1: true, 2: true }[who.slice(3)];
      if (existsSync(file)) {
        const saved = JSON.parse(readFileSync(file, "utf8"));
        if (considered) Object.assign(saved.data, { polishStepsConsidered: true, karmaStepsConsidered: true });
        return send(saved);
      }
    }
    // '범위카르마30' (api #1038, develop 7c96875d): 백엔드's real answer for a dealer whose karma is already 30 with the
    // karma switch on (karmaStepsConsidered true, no karma step) and the polish switch off. Names are placeholders.
    if (who === "범위카르마30")
      return send(JSON.parse(readFileSync(new URL("../spec-up-fixtures/character-spec-up-path-karma-considered.json", import.meta.url), "utf8")));
    // Busy every time: the web asks again after each Retry-After (3 times, api #989), then shows the notice.
    if (who === "스펙순서몰림") return send({ code: "SPEC_UP_BUSY", message: "", data: null }, 429, { "Retry-After": "2" });
    // 추천 순서 by score (api #967), offered where the api says it runs (supportOrderAvailable, api #971):
    // '점수순서서폿' answers sort=KRAKEN with the api's own supporter answer (#969 test, combat power null),
    // '점수순서딜러' with the sample in its 크라켄 점수 (combat power kept). Every other name: switch off.
    // api #993: every path answer carries knownCostTotal (the gold of the steps whose cost is known, their extraCost)
    // and unknownCostSteps (how many have none); 0 and 0 with no steps. Answers that set their own ('스펙순서비용모름…')
    // keep them, and '스펙순서비용모름옛' stays an answer from an api before #993. The supporter KRAKEN answer (the api's
    // #969 test answer, from before #993) gets them too, as today's api sends them (PM-프론트 #1778 P3).
    // Path rule (the web's cost note keys on it): every answer is on the coming rule, spec-up-path-v7 (api #1019 level
    // jumps); '스펙순서규칙6' on v6 (the api before #1019); '…옛' on the rule before #993 (v5) and '스펙순서규칙모름' on one
    // the web has not checked (v9), so their notes make no per-step claim (PM-프론트 #1793 P3, 11-20 22:53).
    const pathRule = { 스펙순서비용모름옛: "spec-up-path-v5", 스펙순서규칙6: "spec-up-path-v6", 스펙순서규칙모름: "spec-up-path-v9" };
    const withCostParts = (env) => {
      const data = env.data;
      if (data) data.ruleVersion = pathRule[who] ?? "spec-up-path-v7";
      // '스펙순서범위꺼짐': production after the switch fields ship, both switches off (false); every other name here is an
      // api before the fields (no field).
      if (data && who === "스펙순서범위꺼짐") Object.assign(data, { polishStepsConsidered: false, karmaStepsConsidered: false });
      // '스펙순서범위켜짐': both switches on but no such step picked (e.g. karma already at 30): no sentence about them.
      if (data && who === "스펙순서범위켜짐") Object.assign(data, { polishStepsConsidered: true, karmaStepsConsidered: true });
      if (!data || "knownCostTotal" in data || who === "스펙순서비용모름옛") return env;
      const extras = (data.steps ?? []).map((step) => step.extraCost ?? null);
      data.knownCostTotal = extras.reduce((sum, extra) => sum + (extra ?? 0), 0);
      data.unknownCostSteps = extras.filter((extra) => extra === null).length;
      return env;
    };
    // '점수순서방어구…' (api #1029): a dealer whose 점수 효율 path stops giving combat power at step 2 ('…첫': step 1).
    // '점수순서빈칸' (api #1222): the dealer's KRAKEN path whose gem steps fill / raise an empty gem slot, each with the
    // api's sentence on which skill the score assumed (form A, then form B); every other step null.
    const krakenDealer = who === "점수순서딜러" || who === "점수순서빈칸" || who === "코어단계점수" || !!who?.startsWith("점수순서방어구");
    const supportOrder = krakenDealer || who === "점수순서서폿" || who === "코어단계서폿";
    if ((who === "점수순서서폿" || who === "코어단계서폿") && sort === "KRAKEN") {
      const real = JSON.parse(readFileSync(new URL("../spec-up-fixtures/character-spec-up-path-kraken-supporter.json", import.meta.url), "utf8"));
      Object.assign(real.data, { characterName: who, supportOrderAvailable: true, krakenScoreRole: "SUPPORT" });
      if (who === "코어단계서폿") {
        withCoreStep(real.data.steps, 1, { cp: null, score: 5.5, support: true });
        real.data.finalKrakenScore = real.data.steps.at(-1).krakenScoreAfter;
      }
      return send(withCostParts(real));
    }
    const envelope = JSON.parse(readFileSync(new URL("../spec-up-fixtures/character-spec-up-path.json", import.meta.url), "utf8"));
    const d = envelope.data;
    const base = read("character-full-data.json").combatPower;
    const sampleBase = d.combatPower;
    const shift = (v) => Math.round((v + base - sampleBase) * 100) / 100;
    Object.assign(d, { characterName: who, sort, combatPower: base, finalCombatPower: shift(d.finalCombatPower) });
    if (supportOrder) d.supportOrderAvailable = true;
    // With the switch off the api answers sort=KRAKEN in EFFICIENCY with DISABLED (the web never asks then).
    if (sort === "KRAKEN" && !supportOrder) Object.assign(d, { sort: "EFFICIENCY", krakenSortUnavailableReason: "DISABLED" });
    if (who === "점수순서서폿" || who === "코어단계서폿") {
      // A supporter's other orders: no combat-power model, no steps (as 상세서포터).
      Object.assign(d, { steps: [], unpriced: [], finalCombatPower: base, totalCost: null, stopReasonCode: "SUPPORTER_MODEL_PENDING", stopReason: "서포터 전투력 계산식은 아직 적용하지 않았어요." });
      return send(withCostParts(envelope));
    }
    if (who === GUARDED) {
      // knownCostTotal / unknownCostSteps stay 0 / 0 (gold sums of zero steps; the contract types them non-null).
      Object.assign(d, { steps: [], unpriced: [], finalCombatPower: null, totalCost: null, knownCostTotal: 0, unknownCostSteps: 0, stopReasonCode: GUARD_CODE, stopReason: GUARD_TEXT });
      return send(withCostParts(envelope));
    }
    if (who === "상세서포터") {
      Object.assign(d, { steps: [], unpriced: [], finalCombatPower: base, totalCost: null, stopReasonCode: "SUPPORTER_MODEL_PENDING", stopReason: "서포터 전투력 계산식은 아직 적용하지 않았어요." });
      return send(withCostParts(envelope));
    }
    // QA 11-01 P3: no step because every candidate is unpriced (gem prices missing).
    if (who === "스펙순서시세없음") {
      const unpriced = Array.from({ length: 3 }, (_, i) => ({ ...structuredClone(d.unpriced[0]), candidateId: `GEM_LEVEL:${i}:9`, target: `보석 ${i + 1}` }));
      Object.assign(d, { steps: [], unpriced, finalCombatPower: base, totalCost: 0, stopReasonCode: "NO_CANDIDATE", stopReason: "시세가 있는 항목 가운데 전투력이 오르는 것을 모두 골랐어요." });
      return send(withCostParts(envelope));
    }
    for (const step of d.steps) {
      step.combatPowerAfter = shift(step.combatPowerAfter);
      step.change.slot = 1;
      step.candidateId = step.candidateId.replace(/^GEM_LEVEL:0:/, "GEM_LEVEL:1:");
    }
    if (krakenDealer && sort === "KRAKEN") {
      const start = 1000;
      d.steps.forEach((step, i) =>
        Object.assign(step, { deltaKrakenScore: 7.5, krakenScoreAfter: start + 7.5 * (i + 1), krakenScorePer100kGold: i === 0 ? 1.25 : 0.38 }),
      );
      Object.assign(d, { krakenScore: start, finalKrakenScore: start + 7.5 * d.steps.length, krakenScoreRole: "DEALER", stopReason: "시세가 있는 항목 가운데 점수가 오르는 것을 모두 골랐어요." });
      if (who === "점수순서빈칸") {
        const notes = [
          "크라켄 점수는 이 보석을 테스트 스킬에 넣는다고 보고 셈해요.",
          "크라켄 점수는 남은 피해 보석 자리가 없어 이 보석의 기본 공격력 효과만 셈해요.",
        ];
        d.ruleVersion = "spec-up-path-v8";
        d.steps.forEach((step, i) => (step.krakenScoreNote = notes[i] ?? null));
      }
      // From the armor step on the api leaves combat power out (null), score and cost stay (api #1029).
      // '…잔차' (api #1036, armour gate switch on): the dealer's official and equipment-built CP differ by more than 0.10%.
      if (who.startsWith("점수순서방어구")) {
        const stop = who.endsWith("첫") ? 1 : 2;
        const code = who.endsWith("잔차") ? "ARMOR_CP_RESIDUAL_HIGH" : "ARMOR_REFINE_CP_UNCONFIRMED";
        d.steps.forEach((step) => step.order >= stop && Object.assign(step, { deltaCombatPower: null, combatPowerAfter: null, combatPowerPer10kGold: null }));
        Object.assign(d, { finalCombatPower: null, combatPowerStopOrder: stop, combatPowerStopReasonCode: code });
      }
    }
    // A stone step as api #812 words it (two engravings each side): the longest change text.
    if (who === "스펙순서스톤") {
      const stone = (name, level) => ({ ...d.steps[0].change, kind: "STONE_ENGRAVING", slot: null, level, name });
      d.steps.push({
        ...structuredClone(d.steps[0]),
        order: d.steps.length + 1,
        candidateId: "ABILITY_STONE:3:2",
        kind: "ABILITY_STONE",
        target: "고대 어빌리티 스톤",
        from: "원한 Lv.1 · 아드레날린 Lv.1",
        to: "97돌 원한 Lv.3 · 아드레날린 Lv.2",
        change: stone("원한", 3),
        changes: [stone("원한", 3), stone("아드레날린", 2)],
        deltaCombatPower: 54.62,
        combatPowerAfter: Math.round((d.finalCombatPower + 54.62) * 100) / 100,
      });
      d.finalCombatPower = d.steps.at(-1).combatPowerAfter;
    }
    if (who === "스펙순서긴") {
      const more = Array.from({ length: 12 }, (_, i) => ({
        ...structuredClone(d.steps[0]),
        order: i + 3,
        candidateId: `ENGRAVING_LEVEL:원한${i}:1`,
        kind: "ENGRAVING_LEVEL",
        target: `시험 각인 ${i + 1}`,
        from: "0단계",
        to: "1단계",
        change: { ...d.steps[0].change, kind: "ENGRAVING_LEVEL", slot: null, level: 1, name: `원한${i}` },
        deltaCombatPower: 5,
        combatPowerAfter: Math.round((d.finalCombatPower + 5 * (i + 1)) * 100) / 100,
        cost: { ...d.steps[0].cost, amount: 10000, code: "ENGRAVING_BOOK" },
        cumulativeCost: d.totalCost + 10000 * (i + 1),
        extraCost: 10000,
      }));
      d.steps.push(...more);
      Object.assign(d, { finalCombatPower: more.at(-1).combatPowerAfter, totalCost: more.at(-1).cumulativeCost, stopReasonCode: "STEP_LIMIT", limit: 14 });
    }
    // api #993 (PM 총괄 11-19): EFFICIENCY and KRAKEN add the steps whose cost is unknown after the
    // priced ones (cost UNKNOWN, cumulativeCost/extraCost/per-gold null), totalCost null, no unpriced list,
    // and the known part beside it (knownCostTotal, unknownCostSteps). '스펙순서비용모름' is the sample with its
    // quality step taken in; '…긴' adds 12 more and a 12억 known total (the widest total line at 320, not
    // the rows' sum); '…옛' is the same answer from an api before the two fields; '…전부' has only unknown
    // steps (knownCostTotal 0, PM 총괄 11-19: 합계 미정, never 0G).
    if (who?.startsWith("스펙순서비용모름")) {
      const all = who === "스펙순서비용모름전부";
      const known = all ? 0 : d.totalCost;
      const unknownStep = (order, i) => ({
        ...structuredClone(d.steps[0]),
        order,
        candidateId: i === 0 ? "EQUIPMENT_QUALITY:0:100" : `ENGRAVING_LEVEL:원한${i}:1`,
        kind: i === 0 ? "EQUIPMENT_QUALITY" : "ENGRAVING_LEVEL",
        target: i === 0 ? "+20 테스트 무기" : `시험 각인 ${i}`,
        from: i === 0 ? "품질 90" : "0단계",
        to: i === 0 ? "품질 100" : "1단계",
        change:
          i === 0
            ? { ...d.steps[0].change, kind: "EQUIPMENT_QUALITY", slot: null, index: 0, level: null, quality: 100 }
            : { ...d.steps[0].change, kind: "ENGRAVING_LEVEL", slot: null, level: 1, name: `원한${i}` },
        deltaCombatPower: i === 0 ? 90.33 : 5,
        combatPowerAfter: 0,
        cost: { ...structuredClone(d.unpriced[0].cost) },
        cumulativeCost: null,
        combatPowerPer10kGold: null,
        extraCost: null,
      });
      const count = who === "스펙순서비용모름긴" ? 13 : all ? 2 : 1;
      const priced = all ? 0 : d.steps.length;
      let after = all ? d.combatPower : d.finalCombatPower;
      const added = [];
      for (let i = 0; i < count; i++) {
        const step = unknownStep(priced + i + 1, i);
        after = Math.round((after + step.deltaCombatPower) * 100) / 100;
        step.combatPowerAfter = after;
        added.push(step);
      }
      d.steps = all ? added : [...d.steps, ...added];
      Object.assign(d, { finalCombatPower: after, totalCost: null, unpriced: [] });
      if (who === "스펙순서비용모름긴") Object.assign(d, { stopReasonCode: "STEP_LIMIT", limit: d.steps.length });
      if (who !== "스펙순서비용모름옛")
        Object.assign(d, { knownCostTotal: who === "스펙순서비용모름긴" ? 1_234_567_890 : known, unknownCostSteps: count });
    }
    // A 연마 step (api #951): another 목걸이 for the simulator gear's one, a line per change; its second line
    // has no scoring option (NONE, grade null), and `change` is the first (a named option).
    // A 깨달음 카르마 step (api #1004): KARMA_LEVEL, change ARK_PASSIVE_POINT 깨달음 karmaLevel (no points).
    if (who === "스펙순서카르마") {
      const change = { ...d.steps[0].change, kind: "ARK_PASSIVE_POINT", slot: null, level: null, tree: "깨달음", karmaLevel: 30 };
      d.steps.push({
        ...structuredClone(d.steps[0]),
        order: d.steps.length + 1,
        candidateId: "KARMA_LEVEL:깨달음:30",
        kind: "KARMA_LEVEL",
        target: "깨달음 카르마",
        from: "29레벨",
        to: "30레벨",
        change,
        changes: [change],
        deltaCombatPower: 3.1,
        combatPowerAfter: Math.round((d.finalCombatPower + 3.1) * 100) / 100,
      });
      d.finalCombatPower = d.steps.at(-1).combatPowerAfter;
    }
    if (who === "스펙순서연마") {
      const index = withSimulatorGear(read("character-full-data.json")).loadout.equipment.findIndex((item) => item.type === "목걸이");
      const line = (n, option, grade) => ({ ...d.steps[0].change, kind: "POLISH", slot: null, level: null, index, line: n, option, grade });
      const changes = [line(0, "적에게 주는 피해 %", "HIGH"), line(1, "NONE", null)];
      d.steps.push({
        ...structuredClone(d.steps[0]),
        order: d.steps.length + 1,
        candidateId: `POLISH:${index}:H`,
        kind: "POLISH",
        target: "테스트 목걸이",
        from: "추가 피해 중 · 적에게 주는 피해 하",
        to: "적에게 주는 피해 상",
        change: changes[0],
        changes,
        deltaCombatPower: 21.4,
        combatPowerAfter: Math.round((d.finalCombatPower + 21.4) * 100) / 100,
      });
      d.finalCombatPower = d.steps.at(-1).combatPowerAfter;
    }
    if (who === "코어단계") {
      withCoreStep(d.steps, 1);
      d.finalCombatPower = d.steps.at(-1).combatPowerAfter;
      if (d.totalCost != null) d.totalCost += 44632;
      coreAnswers.set(`path|${sort}`, structuredClone(d));
    }
    // A dealer's KRAKEN path with the CP stop at step 2 (api #1029): the core step there has no combat power (PM 총괄 04:16 (i)).
    if (who === "코어단계점수" && sort === "KRAKEN") {
      d.steps.forEach((step) => step.order >= 2 && Object.assign(step, { deltaCombatPower: null, combatPowerAfter: null, combatPowerPer10kGold: null }));
      withCoreStep(d.steps, 1, { cp: null, score: 3.21 });
      Object.assign(d, { finalCombatPower: null, combatPowerStopOrder: 2, combatPowerStopReasonCode: "ARMOR_REFINE_CP_UNCONFIRMED", finalKrakenScore: d.steps.at(-1).krakenScoreAfter });
      if (d.totalCost != null) d.totalCost += 44632;
    }
    return send(withCostParts(envelope));
  }
  if (url.pathname === "/api/v1/characters/spec-up/goal") {
    const who = url.searchParams.get("characterName");
    const target = Number(url.searchParams.get("targetCombatPower"));
    if (who === "스펙업꺼짐") return send({ code: "SPEC_UP_DISABLED", message: "", data: null }, 404);
    if (who === "미존재") return send({ code: "CHARACTER_NOT_CACHED", message: "", data: null }, 404);
    // api #922/#989: no computing seat. Per client address (the spec-up-goal-retry spec gives each run its
    // own): 12451.5 is busy once (the web's own retry gets the answer), 12452.5 four times with a 2 s wait
    // (more than the web retries, so the notice and its countdown show), then each answers as usual.
    const client = req.headers["x-forwarded-for"];
    const busy = { 12451.5: [1, "1"], 12452.5: [4, "2"] }[target];
    const key = `${client}|${target}`;
    if (busy && client && (goalBusyOnce.get(key) ?? 0) < busy[0]) {
      goalBusyOnce.set(key, (goalBusyOnce.get(key) ?? 0) + 1);
      return send({ code: "SPEC_UP_BUSY", message: "", data: null }, 429, { "Retry-After": busy[1] });
    }
    // api #592 (spec-up-goal-v2): the backend's own answer as it is — gem steps cost
    // from now to that level, and the totals are its own (never summed here).
    if (who === "스펙목표v2" || who === "스펙목표0골드") {
      const v2 = JSON.parse(readFileSync(new URL("../spec-up-fixtures/character-spec-up-goal-v2.json", import.meta.url), "utf8"));
      v2.data.characterName = who;
      // A step costing 0 that stays in the path (OK, 0, no per-gold figure).
      if (who === "스펙목표0골드") Object.assign(v2.data.steps[0], { cost: { ...v2.data.steps[0].cost, amount: 0 }, cumulativeCost: 0, combatPowerPer10kGold: null });
      return send(v2);
    }
    const envelope = JSON.parse(readFileSync(new URL("../spec-up-fixtures/character-spec-up-goal.json", import.meta.url), "utf8"));
    const d = envelope.data;
    const base = read("character-full-data.json").combatPower;
    if (target > base * 2) return send({ code: "SPEC_UP_GOAL_OUT_OF_RANGE", message: "", data: null }, 400);
    const sampleBase = d.combatPower;
    const shift = (v) => Math.round((v + base - sampleBase) * 100) / 100;
    d.characterName = who;
    d.targetCombatPower = target;
    d.combatPower = base;
    if (who === GUARDED) {
      Object.assign(d, { steps: [], finalCombatPower: null, reached: false, totalCost: null, unpricedSteps: 0, stopReasonCode: GUARD_CODE, stopReason: GUARD_TEXT });
      return send(envelope);
    }
    if (who === "상세서포터") {
      Object.assign(d, { steps: [], finalCombatPower: null, reached: false, totalCost: null, unpricedSteps: 0, stopReasonCode: "SUPPORTER_MODEL_PENDING", stopReason: "서포터 전투력 계산식은 아직 적용하지 않았어요." });
      return send(envelope);
    }
    if (target <= base) {
      Object.assign(d, { steps: [], finalCombatPower: base, reached: true, totalCost: 0, unpricedSteps: 0, stopReasonCode: "ALREADY_REACHED", stopReason: "이미 목표 전투력 이상입니다." });
      return send(envelope);
    }
    // The gem in the sample is the mock simulator character's slot-1 gem.
    for (const step of d.steps) {
      step.combatPowerAfter = shift(step.combatPowerAfter);
      if (step.change.kind === "GEM_LEVEL") step.change.slot = 1;
    }
    // A long path (N1, the held answer room): 13001 answers twelve steps for any dealer, the sample's first one repeated
    // with its own order and id (neutral values; the screen only lays them out). With 재화 가치 chosen it is eight, so the
    // answer to a chip tap is another height (PM 총괄 P3 on #2211: an expanded list that stayed expanded moved here).
    if (target === 13001) {
      const [first] = d.steps;
      const length = url.searchParams.has("freeCurrencies") ? 8 : 12;
      d.steps = Array.from({ length }, (_, i) => ({ ...first, order: i + 1, candidateId: `${first.candidateId}#${i + 1}` }));
    }
    // '코어단계': a core step second on the goal path (the core-path note); the final and the reached line (below) include its gain.
    if (who === "코어단계") withCoreStep(d.steps, 1);
    // 스펙업무기재련 (#1567): a weapon refine step and an armour one at the end of the path.
    if (who === "스펙업무기재련") {
      const [gem] = d.steps;
      const last = d.steps.at(-1);
      const top = last.combatPowerAfter;
      const refine = (index, target, from, after) => ({
        ...gem,
        candidateId: `EQUIPMENT_REFINE:${index}:${from + 1}`,
        kind: "EQUIPMENT_REFINE",
        target,
        from: `+${from}`,
        to: `+${from + 1}`,
        change: { kind: "EQUIPMENT_REFINE", slot: null, index, level: null, refine: from + 1, quality: null, name: null },
        changes: undefined,
        deltaCombatPower: 10,
        combatPowerAfter: after,
        // Unpriced, as the path's quality step.
        cost: { ...last.cost },
        cumulativeCost: null,
        combatPowerPer10kGold: null,
      });
      d.steps.push(refine(0, "+20 테스트 무기", 20, top + 10), refine(1, "+19 테스트 투구", 19, top + 20));
      d.steps.forEach((step, i) => (step.order = i + 1));
    }
    // The armour CP gate, inside (PR3): the path may rank a 투구 재련 and a 투구 상급 재련 step, both with CP.
    if (who === ARMOR_OPEN) {
      const [gem] = d.steps;
      const last = d.steps.at(-1);
      const top = last.combatPowerAfter;
      const step = (candidateId, kind, target, from, to, change, after) => ({
        ...gem,
        candidateId,
        kind,
        target,
        from,
        to,
        change: { slot: null, level: null, refine: null, quality: null, name: null, ...change },
        changes: undefined,
        deltaCombatPower: after - top,
        combatPowerAfter: after,
        cost: { ...last.cost },
        cumulativeCost: null,
        combatPowerPer10kGold: null,
      });
      d.steps.push(
        step("EQUIPMENT_REFINE:1:20", "EQUIPMENT_REFINE", "+19 테스트 투구", "+19", "+20", { kind: "EQUIPMENT_REFINE", index: 1, refine: 20 }, top + 12.5),
        // Path 상급 재련 steps go by tens (api #1019): 10 → 20.
        step(
          "EQUIPMENT_ADVANCED_REFINE:1:20",
          "EQUIPMENT_ADVANCED_REFINE",
          "+19 테스트 투구",
          "상급 재련 10단계",
          "상급 재련 20단계",
          { kind: "EQUIPMENT_ADVANCED_REFINE", index: 1, level: 20 },
          top + 20.75,
        ),
      );
      d.steps.forEach((s, i) => (s.order = i + 1));
    }
    const cut = d.steps.findIndex((step) => step.combatPowerAfter >= target);
    d.steps = cut >= 0 ? d.steps.slice(0, cut + 1) : d.steps;
    const last = d.steps.at(-1);
    d.finalCombatPower = last.combatPowerAfter;
    d.reached = d.finalCombatPower >= target;
    d.unpricedSteps = d.steps.filter((step) => step.cost.status !== "OK").length;
    d.totalCost = d.unpricedSteps ? null : d.steps.reduce((sum, step) => sum + step.cost.amount, 0);
    if (!d.reached) Object.assign(d, { stopReasonCode: "NO_CANDIDATE", stopReason: "더 올릴 수 있는 후보가 없습니다." });
    if (who === "코어단계") coreAnswers.set(`goal|${target}`, structuredClone(d));
    return send(envelope);
  }
  // 추천 순서 단계 상세 (api #1208): 백엔드's own answer (step 2 = 9→10 after 8→9 on one slot) for the path's steps, with the
  // path answer's own character and price times (the api copies both) and that step's id and levels. '스펙단계바뀜':
  // other times (the path was built again since); '스펙단계옛': an api before #1208 (no such route); an order past the
  // path's last step: the api's 404.
  // 목표 경로 단계 상세 (api #1218): 백엔드's own answer for the goal's steps, with the goal answer's own character and price
  // times (the api copies both) and that step's id and levels (a gem step: BUY the target level, SELL the start).
  // '스펙목표단계바뀜': other times (the goal path was built again since); '스펙목표단계옛': an api before #1218 (no such
  // route); an order past the goal's last step: the api's 404.
  const goalStepPath = url.pathname.match(/^\/api\/v1\/characters\/spec-up\/goal\/steps\/(\d+)$/);
  if (goalStepPath) {
    counts.specUpGoalStep = (counts.specUpGoalStep || 0) + 1;
    const who = url.searchParams.get("characterName");
    if (who === "스펙목표단계옛") return send({ code: "NOT_FOUND", message: "", data: null }, 404);
    const fixture = (name) => JSON.parse(readFileSync(new URL(`../spec-up-fixtures/${name}`, import.meta.url), "utf8"));
    if (who === "코어단계") {
      const own = coreAnswers.get(`goal|${Number(url.searchParams.get("targetCombatPower"))}`);
      const envelope = coreStepDetail(own, Number(goalStepPath[1]), fixture("character-spec-up-goal-step.json"), who);
      return envelope ? send(envelope) : send(fixture("character-spec-up-goal-step-not-found.json"), 404);
    }
    const goal = fixture("character-spec-up-goal.json").data;
    const step = goal.steps.find((s) => s.order === Number(goalStepPath[1]));
    if (!step) return send(fixture("character-spec-up-goal-step-not-found.json"), 404);
    const envelope = fixture("character-spec-up-goal-step.json");
    const d = envelope.data;
    Object.assign(d, { characterName: who, fetchedAt: goal.fetchedAt, pricesAt: goal.pricesAt });
    Object.assign(d.candidate, { id: step.candidateId, kind: step.kind, target: step.target, from: step.from, to: step.to });
    const level = (text) => String(text).replace(/\D/g, "");
    if (step.kind === "GEM_LEVEL") {
      d.market[0].itemName = `${level(step.to)}레벨 겁화의 보석`;
      d.market[1].itemName = `${level(step.from)}레벨 겁화의 보석`;
    } else d.market = null;
    if (who === "스펙목표단계바뀜") d.fetchedAt = "2026-11-30T00:00:00Z";
    return send(envelope);
  }
  const stepPath = url.pathname.match(/^\/api\/v1\/characters\/spec-up\/path\/steps\/(\d+)$/);
  if (stepPath) {
    counts.specUpPathStep = (counts.specUpPathStep || 0) + 1;
    const who = url.searchParams.get("characterName");
    if (who === "스펙단계옛") return send({ code: "NOT_FOUND", message: "", data: null }, 404);
    const fixture = (name) => JSON.parse(readFileSync(new URL(`../spec-up-fixtures/${name}`, import.meta.url), "utf8"));
    const order = Number(stepPath[1]);
    if (who === "코어단계") {
      const own = coreAnswers.get(`path|${url.searchParams.get("sort") ?? "EFFICIENCY"}`);
      const envelope = coreStepDetail(own, order, fixture("character-spec-up-path-step.json"), who);
      return envelope ? send(envelope) : send(fixture("character-spec-up-path-step-not-found.json"), 404);
    }
    // '점수순서서폿' (KRAKEN, krakenScoreRole SUPPORT): the step of its own path answer, with no combat power anywhere
    // (combatPowerBefore/After and the candidate's ΔCP null), as the api sends a supporter's step (W-SO walk 12-01).
    if (who === "점수순서서폿") {
      const own = fixture("character-spec-up-path-kraken-supporter.json").data;
      const step = own.steps.find((s) => s.order === order);
      if (!step) return send(fixture("character-spec-up-path-step-not-found.json"), 404);
      const envelope = fixture("character-spec-up-path-step.json");
      Object.assign(envelope.data, { characterName: who, fetchedAt: own.fetchedAt, pricesAt: own.pricesAt, combatPowerBefore: null, combatPowerAfter: null, stats: [], market: null });
      Object.assign(envelope.data.candidate, { id: step.candidateId, kind: step.kind, target: step.target, from: step.from, to: step.to, deltaCombatPower: null, deltaPercent: null, combatPowerPer10kGold: null });
      return send(envelope);
    }
    const path = fixture("character-spec-up-path.json").data;
    const step = path.steps.find((s) => s.order === order);
    if (!step) return send(fixture("character-spec-up-path-step-not-found.json"), 404);
    const envelope = fixture("character-spec-up-path-step.json");
    const d = envelope.data;
    // The path mock moves its steps to slot 1 (GEM_LEVEL:1:…), as the rows show.
    const id = step.candidateId.replace(/^GEM_LEVEL:0:/, "GEM_LEVEL:1:");
    Object.assign(d, { characterName: who, fetchedAt: path.fetchedAt, pricesAt: path.pricesAt });
    Object.assign(d.candidate, { id, from: step.from, to: step.to });
    // BUY the step's target level, SELL the level it starts from (api #1208: 9→10 after 8→9 is BUY 10, SELL 9).
    const level = (text) => String(text).replace(/\D/g, "");
    d.market[0].itemName = `${level(step.to)}레벨 겁화의 보석`;
    d.market[1].itemName = `${level(step.from)}레벨 겁화의 보석`;
    if (who === "스펙단계바뀜") d.fetchedAt = "2026-11-30T00:00:00Z";
    return send(envelope);
  }
  // 스펙업 줄 상세 (#887, api #550): the backend's contract examples. The
  // gem example is the list's first gem (8→9); the other OK rows get the same
  // shape with their own candidate; an id not in the list is the 404.
  const detailPath = url.pathname.match(/^\/api\/v1\/characters\/spec-up\/candidates\/([^/]+)$/);
  if (detailPath) {
    counts.specUpDetail = (counts.specUpDetail || 0) + 1;
    const id = decodeURIComponent(detailPath[1]);
    const fixture = (name) => JSON.parse(readFileSync(new URL(`../spec-up-fixtures/${name}`, import.meta.url), "utf8"));
    const list = fixture("character-spec-up.json");
    // The 2부 guard (api B2): a guarded character's detail is the existing 404 (only a stale link reaches it).
    if (url.searchParams.get("characterName") === GUARDED) return send(fixture("character-spec-up-detail-not-found.json"), 404);
    if (id.startsWith("ENGRAVING_LEVEL:")) return send(fixture("character-spec-up-detail-engraving.json"));
    const candidate = list.data.candidates.find((c) => c.id === id && c.status === "OK");
    if (!candidate) return send(fixture("character-spec-up-detail-not-found.json"), 404);
    const who = url.searchParams.get("characterName");
    // api #592: the gem cost takes off the current gem's lowest price, the sale
    // fee apart (sellFeeGold). The backend's own answer, as it is.
    if (who === "스펙업수수료" && id === "GEM_LEVEL:0:9")
      return send({ ...fixture("character-spec-up-detail-gem-fee.json"), data: { ...fixture("character-spec-up-detail-gem-fee.json").data, characterName: who } });
    const envelope = fixture("character-spec-up-detail-gem.json");
    Object.assign(envelope.data, { characterName: who, candidate: { ...envelope.data.candidate, ...candidate } });
    if (candidate.kind !== "GEM_LEVEL") Object.assign(envelope.data, { stats: [], market: null });
    else if (id !== "GEM_LEVEL:0:9") envelope.data.market[0].itemName = `${String(candidate.to).replace(/\D/g, "")}레벨 겁화의 보석`;
    return send(envelope);
  }
  if (url.pathname === "/api/v1/characters/spec-up") {
    const specUp = (name) =>
      JSON.parse(readFileSync(new URL(`../spec-up-fixtures/${name}`, import.meta.url), "utf8"));
    const who = url.searchParams.get("characterName");
    // The list's echo (api #1162): the groups asked for, in the api's order; 재화새값 also gets a group this web does not
    // know yet (the web must ignore it).
    const freeEchoOf = () => {
      const FREE = ["SHARD", "LAVA_BREATH", "GLACIER_BREATH", "BOOK", "FUSION", "DESTRUCTION", "GUARDIAN", "LEAPSTONE"];
      const raw = url.searchParams.get("freeCurrencies");
      if (!raw) return undefined;
      const asked = raw.split(",");
      const echo = FREE.filter((v) => asked.includes(v));
      return who === "재화새값" ? [...echo, "FUTURE_GROUP"] : echo;
    };
    if (who === "스펙업꺼짐") return send(specUp("character-spec-up-disabled.json"), 404);
    if (who === "미존재") return send(specUp("character-spec-up-not-cached.json"), 404);
    // SPEC_UP_LIST_BUSY (api #1146: list builds all taken, 429 + Retry-After 1). 스펙업몰림한번: busy on the first
    // request for that name, the list after; 스펙업몰림: busy every time (the web's one retry fails too). A name starting
    // with either is its own visitor (parallel test projects).
    const listBusy = { code: "SPEC_UP_LIST_BUSY", message: "스펙업 목록 요청이 몰려 지금 계산하지 못했습니다. 잠시 뒤 다시 요청해 주세요.", data: null };
    if (who?.startsWith("스펙업몰림한번")) {
      counts.specUpBusyOnce = counts.specUpBusyOnce || {};
      counts.specUpBusyOnce[who] = (counts.specUpBusyOnce[who] || 0) + 1;
      if (counts.specUpBusyOnce[who] === 1) return send(listBusy, 429, { "Retry-After": "1" });
    } else if (who?.startsWith("스펙업몰림")) return send(listBusy, 429, { "Retry-After": "1" });
    // The 2부 guard (api B2 after #1127, PM 총괄 02:57), any sort: no candidate at all (rows built from today's tables
    // would carry numbers), the one top-level reason in krakenSortUnavailableReason.
    if (who === GUARDED) {
      const guarded = specUp("character-spec-up.json");
      Object.assign(guarded.data, { characterName: who, candidates: [], total: 0, krakenSortUnavailableReason: GUARD_CODE });
      return send(guarded);
    }
    // v0.3.15 real LIST answers (계산 검증 06:08, stub api on develop c76685dc, blinded): '실목록1~4' are the answers to the
    // web's own limit=50 request. '실목록2전체' is 실목록2's limit=200 KRAKEN answer, for the weapon 상급 재련 row a limit-50
    // answer never carries.
    // api #1042: '실목록1사유' is 실목록1's answer (any sort) with the score reason the api now gives its empty gem
    // slots (OK, ΔK null, emptySlot true): code + sentence as api #1042 sends them.
    if (who === "실목록1사유") {
      const answer = specUp(`v0315-list/실목록1-${url.searchParams.get("sort") ?? "EFFICIENCY"}.json`);
      for (const c of answer.data.candidates)
        if (c.emptySlot && c.deltaKrakenScore == null)
          Object.assign(c, {
            krakenScoreReasonCode: "KRAKEN_SCORE_EMPTY_GEM_SLOT",
            krakenScoreReason: "빈 보석 칸은 넣을 스킬이 정해지지 않아 크라켄 점수를 매기지 않아요.",
          });
      return send(answer);
    }
    // '실목록2상급' (api #1081, web #1965): 실목록2's answer with its 상급 재련 rows priced as the api now prices them —
    // status OK, code ADVANCED_REFINE_EXPECTED and the api's own sentence (SpecUpCost). Amounts are synthetic.
    // KRAKEN serves the limit-200 answer ('실목록2전체'), whose 상급 rows are ranked (a Δ점수 each; weapon OK).
    if (who === "실목록2상급") {
      const sort = url.searchParams.get("sort") ?? "EFFICIENCY";
      const answer = specUp(`v0315-list/${sort === "KRAKEN" ? "실목록2전체" : "실목록2"}-${sort}.json`);
      for (const c of answer.data.candidates)
        if (c.change?.kind === "EQUIPMENT_ADVANCED_REFINE")
          c.cost = {
            unit: "GOLD",
            amount: 1_200_000 + c.change.index * 10_000,
            status: "OK",
            code: "ADVANCED_REFINE_EXPECTED",
            basis: ADVANCED_REFINE_BASIS,
            priceObservedAt: null,
            stale: null,
          };
      return send(answer);
    }
    if (who?.startsWith("실목록")) {
      const sort = who === "실목록2전체" ? "KRAKEN" : (url.searchParams.get("sort") ?? "EFFICIENCY");
      return send(specUp(`v0315-list/${who}-${sort}.json`));
    }
    // 크라켄 점수 정렬 (api #573): the backend's own answers. "스펙업점수꺼짐" has the
    // score switched off (the answer comes as EFFICIENCY with a reason), and
    // "스펙업옛응답" is a backend from before #573 (no score fields at all).
    // A supporter (api #722): the same scored list, ranked by the supporter
    // score; combat power is UNSUPPORTED (role reason) on every row.
    // "서포터옛응답" is a backend from before #722: the supporter's 크라켄 answer
    // comes back as EFFICIENCY with SUPPORTER_PENDING.
    // '스펙업코어' (api #1259 · #1261 · #1267): 아크 그리드 코어 rows for the mock's core (slot 0, 테스트 코어, 유물 14P), from the
    // api's own sample row. They replace the single '준비 중' core line, as the api does once a core has rows.
    // - 15P, 16P: cost not confirmed (CORE_COST_UNCONFIRMED), change kept, so '적용해 보기'. 15P +4.74 (Δk +120.50);
    //   16P +9.21 (Δk −449.83: the score engine judged another build, PM 총괄 12-01, so the build-switch line).
    // - 17P, 18P: priced by a gem swap (CORE_GEM_SWAP_EXPECTED, #1267): no change (no button, an expected value over many gem
    //   outcomes), coreGemSwap.label under the target, gold + 페온 + price time. 17P +12.50 per 1만G 0.10 (ranked), Δk −30.25
    //   (#1273's shape: no build-switch line, the drop can come from the swapped gem's options, PM 총괄 12-02); 18P −2.50 (no
    //   per-gold), Δk null with KRAKEN_SCORE_CORE_GEM_SWAP_PENDING (folds unscored in the 크라켄 list).
    const withCoreRows = (envelope) => {
      // '스펙업코어넷' (F1 12-02): 4 cores × 4 points, the api's core row shape (slot · index · name null, told apart by
      // slotIndex), cost not confirmed: one target a core, its other 3 points under it.
      // '스펙업코어넷교체': the same 4 cores, each one's 19P priced by a gem swap (api #1267: the same core row — target the
      // core's own name, to its point — with change null, cost CORE_GEM_SWAP_EXPECTED and coreGemSwap.label).
      if (who === "스펙업코어넷" || who === "스펙업코어넷교체") {
        const sample = JSON.parse(readFileSync(new URL("../spec-up-fixtures/character-spec-up-core-row.json", import.meta.url), "utf8"));
        const names = ["질서의 해 코어 : 넷", "질서의 달 코어 : 넷", "혼돈의 해 코어 : 넷", "혼돈의 달 코어 : 넷"];
        const rows = names.flatMap((name, slotIndex) =>
          [17, 18, 19, 20].map((point) => {
            const row = {
              ...structuredClone(sample),
              id: `ARK_GRID_CORE:${slotIndex}:${point}`,
              target: name,
              from: "유물 16P",
              to: `유물 ${point}P`,
              deltaCombatPower: point - 15 + slotIndex,
              deltaPercent: null,
              change: { ...sample.change, slotIndex, grade: "유물", point },
            };
            if (who !== "스펙업코어넷교체" || point !== 19) return row;
            return {
              ...row,
              change: null,
              combatPowerPer10kGold: 0.1 + slotIndex / 100,
              coreGemSwap: { gemIndex: slotIndex, type: slotIndex < 2 ? "안정" : "침식", grade: "HERO", label: `${slotIndex + 1}번 젬을 영웅 젬으로 바꿀 때` },
              cost: { unit: "GOLD", amount: 1_234_567, status: "OK", code: "CORE_GEM_SWAP_EXPECTED", basis: "젬 교체 기대 비용", priceObservedAt: "2026-10-11T07:00:00Z", stale: false, pheonCount: 24 },
            };
          }),
        );
        envelope.data.candidates = [...envelope.data.candidates.filter((c) => c.kind !== "ARK_GRID_CORE"), ...rows];
        return envelope;
      }
      // '스펙업코어서폿' (api #1321): the same rows with the supporter's swap code (CORE_GEM_SWAP_EXPECTED_SUPPORT) on 17P · 18P —
      // the web's drop-line rule reads the code alone — for the switch-off server (SPEC_UP_SUPPORT_CORE_COST unset: as develop,
      // 17P's lower score gets the build-switch line).
      if (who !== "스펙업코어" && who !== "스펙업코어서폿") return envelope;
      const sample = JSON.parse(readFileSync(new URL("../spec-up-fixtures/character-spec-up-core-row.json", import.meta.url), "utf8"));
      // api #1267's basis for a gem swap (#1273 adds 크라켄 점수 to its wording; the web shows the api's sentence as is). The
      // pending sentence below is #1273's (only when the swap's score cannot be measured).
      const SWAP_BASIS =
        "젬 하나를 사서 가공해 바꿔 이 포인트를 맞출 때의 기대 비용(젬 시세·가공 골드)과 기대 전투력 변화예요. 바꾸는 젬의 옵션이 빠지는 것까지 넣었어요. 페온은 골드에 넣지 않았고, 이 방법으로 셈한 기대 비용이라 실제보다 높을 수 있어요.";
      // The api always sends the gem price time on these costs (PM-프론트 #2190 review): the list's own gem price time,
      // so the cell is the real three lines (gold, 페온, price time).
      const observedAt =
        envelope.data.candidates.find((c) => c.kind === "GEM_LEVEL" && c.cost?.priceObservedAt)?.cost.priceObservedAt ?? "2026-10-11T07:00:00Z";
      const core = (point, dcp, dk) => ({
        ...structuredClone(sample),
        id: `ARK_GRID_CORE:0:${point}`,
        target: "테스트 코어",
        from: "유물 14P",
        to: `유물 ${point}P`,
        deltaCombatPower: dcp,
        deltaPercent: null,
        deltaKrakenScore: dk,
        change: { ...sample.change, slotIndex: 0, grade: "유물", point },
      });
      const swap = (point, dcp, per10k, dk, gold, pheonCount, coreGemSwap) => ({
        ...core(point, dcp, dk),
        change: null,
        combatPowerPer10kGold: per10k,
        coreGemSwap,
        cost: { unit: "GOLD", amount: gold, status: "OK", code: who === "스펙업코어서폿" ? "CORE_GEM_SWAP_EXPECTED_SUPPORT" : "CORE_GEM_SWAP_EXPECTED", basis: SWAP_BASIS, priceObservedAt: observedAt, stale: false, pheonCount },
        ...(dk == null
          ? { krakenScoreReasonCode: "KRAKEN_SCORE_CORE_GEM_SWAP_PENDING", krakenScoreReason: "젬 교체의 크라켄 점수 변화는 셀 수 없어 매기지 않았어요." }
          : {}),
      });
      const rows = [
        core(15, 4.74, 120.5),
        core(16, 9.21, -449.83),
        swap(17, 12.5, 0.1, -30.25, 1_234_567, 24.5, { gemIndex: 1, type: "안정", grade: "HERO", label: "2번 젬을 영웅 안정 젬으로 바꿀 때" }),
        swap(18, -2.5, null, null, 2_469_134, 24, { gemIndex: 0, type: "견고", grade: "RARE", label: "1번 젬을 희귀 견고 젬으로 바꿀 때" }),
      ];
      const list = envelope.data.candidates.filter((c) => c.kind !== "ARK_GRID_CORE");
      // One sign row (#2182 P3, synthetic values): the last OK row of another kind goes down in every figure, so the
      // shared sign rule is pinned on ΔCP, its percent and both per-gold cells too ('−', never '+-' or an ASCII '-').
      const sign = [...list].reverse().find((c) => c.status === "OK");
      if (sign)
        Object.assign(sign, {
          deltaCombatPower: -3.21,
          deltaPercent: -0.05,
          combatPowerPer10kGold: -0.42,
          ...(envelope.data.sort === "KRAKEN" ? { deltaKrakenScore: -12.34, krakenScorePer100kGold: -1.5 } : {}),
        });
      envelope.data.candidates = [...list, ...rows];
      return envelope;
    };
    // '스펙업꼬리' (F1, issue #1274 shape, 12-02): a long list cut by its limit. 50 ranked OK rows (each its own target,
    // with a 1만G당 figure) out of total 63, then 16 OK rows with no sort key (4 cores × 4 points, cost not confirmed)
    // that the api always adds after the ranked ones and does not count in total — a real long list's shape.
    const withTailRows = (envelope) => {
      // '스펙업꼬리옛': an api before #1274 cutting the same list (no tail, total counts every OK row: 66). '스펙업꼬리짧음': the
      // new api with a short list (30 ranked, total 30, not cut) and the same 16 tail rows: no 'N개 중' note.
      if (who !== "스펙업꼬리" && who !== "스펙업꼬리옛" && who !== "스펙업꼬리짧음") return envelope;
      const sample = JSON.parse(readFileSync(new URL("../spec-up-fixtures/character-spec-up-core-row.json", import.meta.url), "utf8"));
      // Under 크라켄 점수 (F1 rule, PM 총괄 12-02) the same list: the 50 ranked rows carry a 10만G당 점수; the tail is the 16
      // core rows with no per-gold value, the 9 with a Δ점수 > 0 (②) before the 7 without a gain (③), as the api sends them.
      const kraken = envelope.data.sort === "KRAKEN";
      const gem = envelope.data.candidates.find((c) => c.status === "OK" && c.kind === "GEM_LEVEL" && (kraken || c.combatPowerPer10kGold != null));
      const ranked = Array.from({ length: 50 }, (_, i) => ({
        ...structuredClone(gem),
        id: `GEM_LEVEL:${20 + i}:9`,
        target: `꼬리 보석 ${i + 1}`,
        change: { ...gem.change, slot: 20 + i },
        deltaCombatPower: 50 - i * 0.5,
        combatPowerPer10kGold: 40 - i * 0.5,
        ...(kraken ? { deltaKrakenScore: 30 - i * 0.25, krakenScorePer100kGold: 20 - i * 0.25 } : {}),
        // Under 크라켄 점수 3 of the ranked rows have no combat power (the api ranks them by the score alone).
        ...(kraken && i < 3 ? { deltaCombatPower: null, combatPowerPer10kGold: null, deltaPercent: null } : {}),
      }));
      const cores = ["질서의 해 코어 : 꼬리", "질서의 달 코어 : 꼬리", "혼돈의 해 코어 : 꼬리", "혼돈의 달 코어 : 꼬리"];
      const tail = cores.flatMap((name, slotIndex) =>
        [17, 18, 19, 20].map((point) => ({
          ...structuredClone(sample),
          id: `ARK_GRID_CORE:${slotIndex}:${point}`,
          target: name,
          from: "유물 16P",
          to: `유물 ${point}P`,
          deltaCombatPower: point - 15,
          deltaPercent: null,
          combatPowerPer10kGold: null,
          ...(kraken ? { deltaKrakenScore: slotIndex * 4 + point - 17 < 9 ? 1.5 : 0, krakenScorePer100kGold: null } : {}),
          // ③ rows (no gain) have no combat power either: 7 more without it, after the ranked ones.
          ...(kraken && slotIndex * 4 + point - 17 >= 9 ? { deltaCombatPower: null } : {}),
          change: { ...sample.change, slotIndex, grade: "유물", point },
        })),
      );
      // The rows that fold below the table; under 크라켄 점수 an UNSUPPORTED row with a Δ점수 is listed, so it is not one.
      const rest = envelope.data.candidates.filter((c) => c.status !== "OK" && (!kraken || c.deltaKrakenScore == null));
      if (who === "스펙업꼬리옛") Object.assign(envelope.data, { limit: 50, total: 66, candidates: [...ranked, ...rest] });
      else if (who === "스펙업꼬리짧음") Object.assign(envelope.data, { limit: 50, total: 30, candidates: [...ranked.slice(0, 30), ...tail, ...rest] });
      else if (envelope.data.sort === "DELTA") {
        // 전투력 증가 (the default, #2231 P1): the api ranks every OK row by its Δ — no tail, total counts them all (66),
        // cut at the limit. The cost-unknown core rows (Δ 47.3 down to 24.8) interleave with the gems (Δ 50 down to 25.5).
        const all = [...ranked, ...tail.map((row, i) => ({ ...row, deltaCombatPower: Math.round((47.3 - i * 1.5) * 10) / 10 }))].sort(
          (a, b) => b.deltaCombatPower - a.deltaCombatPower,
        );
        Object.assign(envelope.data, { limit: 50, total: 66, candidates: [...all.slice(0, 50), ...rest] });
      } else Object.assign(envelope.data, { limit: 50, total: 63, candidates: [...ranked, ...tail, ...rest] });
      return envelope;
    };
    // '아바타등급' (api #1313, synthetic values): the api's avatar-grade rows for the mock's avatars (무기 덧입기만 없음 ·
    // 하의 희귀), one a part per higher grade (영웅 · 전설), after the other OK rows: cost not confirmed
    // (AVATAR_COST_UNCONFIRMED, no amount), no per-gold figure, no Δ크라켄 and no score reason code, change with part ·
    // grade (part is sent on these rows only). The web shows them only with SPEC_UP_AVATAR_GRADE on.
    // '아바타비용' (api #1315, synthetic values): the same four rows with the api's avatar costs — 무기 영웅 bought at the
    // cheapest 거래소 listing (AVATAR_BUY, OK, gold, per-gold figure, price time) and ranked first under 효율; 무기 전설 price
    // pending (PRICE_PENDING, no amount); 하의 영웅 no listing (AVATAR_NO_LISTING, UNKNOWN); 하의 전설 bought (ranked second).
    const AVATAR_BUY_BASIS = "거래소에서 같은 직업 · 부위 · 등급의 가장 싼 아바타를 살 때의 값이에요. 지금 입은 아바타 값은 빼지 않았어요.";
    const avatarCost = (row) => {
      const buy = (amount, per10k) => ({
        ...row,
        combatPowerPer10kGold: per10k,
        cost: { unit: "GOLD", amount, status: "OK", code: "AVATAR_BUY", basis: AVATAR_BUY_BASIS, priceObservedAt: "2026-10-11T07:00:00Z", stale: false },
      });
      // Per-gold figures agree with the row (Δ ÷ gold × 10,000): 3.1 ÷ 31 → 1,000; 2.1 ÷ 42 → 500.
      if (row.id === "AVATAR_GRADE:WEAPON:HERO") return buy(31, 1000);
      if (row.id === "AVATAR_GRADE:BOTTOM:LEGENDARY") return buy(42, 500);
      if (row.id === "AVATAR_GRADE:WEAPON:LEGENDARY")
        return { ...row, cost: { ...row.cost, status: "PENDING", code: "PRICE_PENDING", basis: "아바타 거래소 시세를 확인하고 있어요." } };
      return { ...row, cost: { ...row.cost, status: "UNKNOWN", code: "AVATAR_NO_LISTING", basis: "거래소에 같은 등급 아바타 매물이 없어 비용을 셈하지 않았어요." } };
    };
    const withAvatarGradeRows = (envelope) => {
      if (who !== AVATAR_NAME && who !== "아바타비용") return envelope;
      const gem = envelope.data.candidates.find((c) => c.status === "OK" && c.kind === "GEM_LEVEL");
      const row = (part, label, from, to, grade, dcp) => ({
        ...structuredClone(gem),
        id: `AVATAR_GRADE:${part}:${grade}`,
        kind: "AVATAR_GRADE",
        target: `${label} 아바타`,
        from,
        to,
        deltaCombatPower: dcp,
        deltaPercent: null,
        combatPowerPer10kGold: null,
        deltaKrakenScore: null,
        krakenScorePer100kGold: null,
        krakenScoreReasonCode: null,
        krakenScoreReason: null,
        gemType: null,
        change: { kind: "AVATAR_GRADE", slot: null, index: null, level: null, refine: null, quality: null, name: null, grade, part },
        cost: {
          unit: "GOLD",
          amount: null,
          status: "UNKNOWN",
          code: "AVATAR_COST_UNCONFIRMED",
          basis: "아바타는 부위와 모양마다 값이 달라 비용을 셈하지 않았어요.",
          priceObservedAt: null,
          stale: null,
        },
      });
      const rows = [
        row("WEAPON", "무기", "없음", "영웅", "HERO", 3.1),
        row("WEAPON", "무기", "없음", "전설", "LEGENDARY", 6.2),
        row("BOTTOM", "하의", "희귀", "영웅", "HERO", 1.05),
        row("BOTTOM", "하의", "희귀", "전설", "LEGENDARY", 2.1),
      ];
      const ok = envelope.data.candidates.filter((c) => c.status === "OK");
      const rest = envelope.data.candidates.filter((c) => c.status !== "OK");
      if (who === "아바타비용") {
        // Priced rows rank first (the largest per-gold figures in the list, so the api puts them ahead of every
        // other row under 효율); the two without a figure go after the other OK rows, as before.
        // Under 크라켄 점수 (api #1319): the priced rows carry a score too (Δk ÷ gold × 100,000: 4.2 ÷ 31, 2.0 ÷ 42) and rank
        // first; 하의 영웅 (no listing) has no score with KRAKEN_SCORE_AVATAR_MISMATCH; 무기 전설 none and no reason.
        const kraken = envelope.data.sort === "KRAKEN";
        const scoreOf = { "AVATAR_GRADE:WEAPON:HERO": [4.2, 13548.39], "AVATAR_GRADE:BOTTOM:LEGENDARY": [2, 4761.9] };
        const costed = rows.map(avatarCost).map((c) => {
          if (!kraken) return c;
          if (scoreOf[c.id]) return { ...c, deltaKrakenScore: scoreOf[c.id][0], krakenScorePer100kGold: scoreOf[c.id][1] };
          if (c.id === "AVATAR_GRADE:BOTTOM:HERO")
            return { ...c, krakenScoreReasonCode: "KRAKEN_SCORE_AVATAR_MISMATCH", krakenScoreReason: "아바타 효과 두 읽기가 맞지 않아 크라켄 점수를 매기지 않았어요." };
          return c;
        });
        const priced = costed.filter((c) => c.combatPowerPer10kGold != null);
        envelope.data.candidates = [...priced, ...ok, ...costed.filter((c) => c.combatPowerPer10kGold == null), ...rest];
        return envelope;
      }
      envelope.data.candidates = [...ok, ...rows, ...rest];
      return envelope;
    };
    if (url.searchParams.get("sort") === "KRAKEN") {
      const off = who === "스펙업점수꺼짐" || who === "서포터옛응답";
      const kraken = specUp(off ? "character-spec-up-kraken-unavailable.json" : "character-spec-up-kraken.json");
      kraken.data.characterName = who;
      kraken.data.cooldownGemsIncluded = url.searchParams.get("includeCooldownGems") === "true";
      if (who === "서포터옛응답") kraken.data.krakenSortUnavailableReason = "SUPPORTER_PENDING";
      if (who === "상세서포터" || who === "점수순서서폿" || who === "코어단계서폿")
        for (const c of kraken.data.candidates)
          Object.assign(c, { deltaCombatPower: null, combatPowerPer10kGold: null, deltaPercent: null });
      if (who === "점수순서딜러" || who === "점수순서빈칸" || who?.startsWith("점수순서방어구") || who === "점수순서서폿" || who === "코어단계점수" || who === "코어단계서폿")
        Object.assign(kraken.data, { supportOrderAvailable: true, krakenScoreRole: who === "점수순서서폿" || who === "코어단계서폿" ? "SUPPORT" : "DEALER" });
      if (freeEchoOf()) kraken.data.freeCurrencies = freeEchoOf();
      return send(withAvatarGradeRows(withTailRows(withCoreRows(kraken))));
    }
    const envelope = specUp(who === "스펙업시세" ? "character-spec-up-pending.json" : "character-spec-up.json");
    if (who === "점수순서딜러" || who === "점수순서빈칸" || who === "코어단계점수" || who?.startsWith("점수순서방어구") || who?.startsWith("실표본")) envelope.data.supportOrderAvailable = true;
    // 스펙업무기재련 (#1567): the weapon's refine step is computed (api #884) and an
    // armour one comes OK too, so the screen's own gate (weapon only) is what keeps
    // '적용해 보기' off the armour row.
    if (who === "스펙업무기재련") {
      const weapon = envelope.data.candidates.find((c) => c.id === "EQUIPMENT_REFINE:0:21");
      Object.assign(weapon, { status: "OK", deltaCombatPower: 46.68, deltaPercent: 1.147, reasonCode: null, reason: null, reasonDetail: null });
      envelope.data.candidates.push({
        ...weapon,
        id: "EQUIPMENT_REFINE:1:20",
        target: "+19 테스트 투구",
        from: "+19",
        to: "+20",
        change: { ...weapon.change, index: 1, refine: 20 },
        deltaCombatPower: 12.5,
        deltaPercent: 0.4,
      });
    }
    // An 업화 weapon's 상급 재련 candidate (the list's +1 step), computed (PM 총괄 11-21).
    if (who === UPGRADE_WEAPON) {
      const weapon = envelope.data.candidates.find((c) => c.id === "EQUIPMENT_REFINE:0:21");
      envelope.data.candidates.push({
        ...weapon,
        id: "EQUIPMENT_ADVANCED_REFINE:0:22",
        kind: "EQUIPMENT_ADVANCED_REFINE",
        target: "+16 업화 테스트 무기",
        from: "상급 재련 21단계",
        to: "상급 재련 22단계",
        change: { ...weapon.change, kind: "EQUIPMENT_ADVANCED_REFINE", index: 0, refine: null, level: 22 },
        status: "OK",
        deltaCombatPower: 9.12,
        deltaPercent: 0.228,
        reasonCode: null,
        reason: null,
        reasonDetail: null,
      });
    }
    // The armour CP gate (PR3): a 투구 재련 and a 투구 상급 재련 candidate. Inside, computed like any row (ΔCP and
    // per 10k); outside, held with the gate's code and sentence (folded at the end of the list).
    if (ARMOR_GATE_NAMES.includes(who)) {
      const weapon = envelope.data.candidates.find((c) => c.id === "EQUIPMENT_REFINE:0:21");
      const open = who === ARMOR_OPEN;
      const armour = (id, kind, target, from, to, change, deltaCombatPower) => ({
        ...weapon,
        id,
        kind,
        target,
        from,
        to,
        change: { ...weapon.change, ...change },
        status: open ? "OK" : "UNSUPPORTED",
        deltaCombatPower: open ? deltaCombatPower : null,
        deltaPercent: open ? Math.round((deltaCombatPower / 4000) * 100_000) / 1000 : null,
        combatPowerPer10kGold: open && weapon.cost?.amount ? Math.round((deltaCombatPower / weapon.cost.amount) * 1_000_000) / 100 : null,
        reasonCode: open ? null : ARMOR_RESIDUAL_CODE,
        reason: open ? null : ARMOR_RESIDUAL_TEXT,
        reasonDetail: null,
      });
      envelope.data.candidates.push(
        armour("EQUIPMENT_REFINE:1:20", "EQUIPMENT_REFINE", "+19 테스트 투구", "+19", "+20", { index: 1, refine: 20, level: null }, 12.5),
        // 상급 재련 (업화 gear only), the list's +1 step: kind and id as the api sends them (백엔드 11-21).
        armour(
          "EQUIPMENT_ADVANCED_REFINE:1:11",
          "EQUIPMENT_ADVANCED_REFINE",
          "+19 테스트 투구",
          "상급 재련 10단계",
          "상급 재련 11단계",
          { kind: "EQUIPMENT_ADVANCED_REFINE", index: 1, refine: null, level: 11 },
          8.25,
        ),
      );
    }
    if (who !== "스펙업옛응답")
      Object.assign(envelope.data, {
        krakenScore: who === "스펙업점수꺼짐" ? null : 3977.02,
        krakenRuleVersion: who === "스펙업점수꺼짐" ? null : "spec-up-kraken-v1",
        cooldownGemsIncluded: true,
        krakenSortUnavailableReason: who === "스펙업점수꺼짐" ? "DISABLED" : null,
      });
    envelope.data.characterName = who;
    // 스펙업광휘: one skill with two 6레벨 광휘 gems, one in the damage role and
    // one in the cooldown role (gemType), as on a real character; the rows
    // otherwise read the same.
    if (who === "스펙업광휘") {
      const gem = envelope.data.candidates.find((c) => c.change?.kind === "GEM_LEVEL");
      envelope.data.candidates.unshift(
        ...["DAMAGE", "COOLDOWN"].map((gemType, i) => ({
          ...gem,
          // Slots 17·18: unused by the fixtures (a slot holds one gem; a shared slot groups as one target, #26).
          id: `GEM_LEVEL:${17 + i}:7`,
          target: "터닝 슬래쉬 · 6레벨 광휘",
          from: "6레벨",
          to: "7레벨",
          gemType,
          change: { ...gem.change, slot: 17 + i, level: 7 },
        })),
      );
    }
    // 스펙업이전시세 (api #759): gem costs carry their price time; the first
    // gem row's price is a last-known one (stale), the second is fresh.
    if (who === "스펙업이전시세") {
      const gems = envelope.data.candidates.filter((c) => c.change?.kind === "GEM_LEVEL" && c.cost?.status === "OK");
      gems.forEach((c, i) =>
        Object.assign(c.cost, {
          priceObservedAt: new Date(Date.now() - (i === 0 ? 3 * 3_600_000 : 60_000)).toISOString(),
          stale: i === 0,
        }),
      );
    }
    // The same combat power the mock simulator starts from (the backend's
    // spec-up and simulator read one character), so the L31 goal path adds up.
    envelope.data.combatPower = read("character-full-data.json").combatPower;
    // The sample's gem is the mock simulator character's slot-1 gem (level 8).
    // Only that gem (slot 0): the other mock gems keep their own slots, since
    // one slot is one target in the list (stages grouped, #26).
    for (const c of envelope.data.candidates)
      if (c.change?.kind === "GEM_LEVEL" && c.change.slot === 0) c.change.slot = 1;
    // An OK candidate costing 0 (a bound gem kept, say): no per-gold figure, after
    // the rest (the backend's order, api #596).
    if (who === "스펙업0골드") {
      const ok = envelope.data.candidates.filter((c) => c.status === "OK");
      const free = { ...ok[0], id: "GEM_LEVEL:9:9", target: "무료 보석 칸", change: { ...ok[0].change, slot: 9 }, cost: { ...ok[0].cost, amount: 0 }, combatPowerPer10kGold: null };
      envelope.data.candidates = [...ok, free, ...envelope.data.candidates.filter((c) => c.status !== "OK")];
    }
    if (url.searchParams.get("sort") === "DELTA") {
      envelope.data.sort = "DELTA";
      const ok = envelope.data.candidates.filter((c) => c.status === "OK");
      ok.sort((a, b) => b.deltaCombatPower - a.deltaCombatPower);
      envelope.data.candidates = [...ok, ...envelope.data.candidates.filter((c) => c.status !== "OK")];
    }
    if (freeEchoOf()) envelope.data.freeCurrencies = freeEchoOf();
    return send(withAvatarGradeRows(withTailRows(withCoreRows(envelope))));
  }
  return NEXT;
}
