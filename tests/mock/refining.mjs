// Synthetic backend for e2e: refining (split from tests/mock-backend.mjs, web mock split 12-01).
import { readFileSync } from "node:fs";
import { counts } from "./state.mjs";
import { NEXT } from "./next.mjs";

// Synthetic refining plan with the backend's response shape. Rates and costs
// are invented round numbers, not game data.
export function refiningPlan(request) {
  const weapon = request.equipmentType === "WEAPON";
  // 완갑 (api 완갑 PR, 11-02): its own table, 결정 materials and both breaths, no book or
  // growth support, grade null in the answer.
  const armGuard = request.equipmentType === "ARM_GUARD";
  const round = (v) => Math.round(v * 100) / 100;
  const baseBp = (target) => (armGuard ? Math.max(500, 1500 - target * 50) : Math.max(300, 1500 - (target - 11) * 80));
  // 현재 성공 확률 (api success-rate PR): without an explicit failure count, the k (0~10)
  // with rate = base × (1 + 0.1k); no such k → null (400 REFINING_SUCCESS_RATE_MISMATCH).
  let startFailures = request.currentFailedAttempts ?? 0;
  let failedAttemptsFrom = "REQUEST";
  if (request.currentFailedAttempts == null && request.currentSuccessRate != null) {
    const k = (request.currentSuccessRate / (baseBp(request.fromStage + 1) / 100) - 1) * 10;
    if (Math.abs(k - Math.round(k)) > 0.001 || k < -0.001 || k > 10.001) return null;
    startFailures = Math.round(k);
    failedAttemptsFrom = "SUCCESS_RATE";
    // api #830: the energy must be reachable after those failures, between no breath/book
    // on any try and this mock's breath × book on every try (100% cap, open at 10).
    const base = baseBp(request.fromStage + 1);
    let low = 0, high = 0;
    for (let i = 0; i < startFailures; i++) {
      const rate = base * (1 + 0.1 * i);
      low += Math.floor((rate * 100) / 215) / 100;
      high += Math.floor((Math.min(10000, rate * 1.5 * 1.3) * 100) / 215) / 100;
    }
    const energy = request.currentArtisanEnergy ?? 0;
    if (energy < low - 0.001 || (startFailures < 10 && energy > high + 0.001)) return "ENERGY";
  }
  const stages = [];
  for (let target = request.fromStage + 1; target <= request.toStage; target++) {
    const rate = armGuard
      ? baseBp(target) * (request.useBreath ? 1.5 : 1)
      : baseBp(target) * (request.useBreath ? 1.5 : 1) * (request.useBook && target <= 20 ? 1.3 : 1);
    const maxAttempts = Math.ceil(21500 / rate) + 1;
    const expectedAttempts = round(maxAttempts * 0.42);
    const per = armGuard ? [
      ["운명의 파괴석 결정", 200 + target * 20],
      ["운명의 수호석 결정", 600 + target * 60],
      ["위대한 운명의 돌파석", 10 + target],
      ["상급 아비도스 융화 재료", 8 + target],
      ["운명의 파편", 5000 + target * 300],
      ...(request.useBreath ? [["용암의 숨결", 12], ["빙하의 숨결", 12]] : []),
    ] : [
      [weapon ? "운명의 파괴석" : "운명의 수호석", weapon ? 1000 + target * 30 : 1500 + target * 40],
      ["운명의 돌파석", 20 + target],
      ["아비도스 융화 재료", 12 + target],
      ["운명의 파편", 6000 + target * 200],
      ...(request.useBreath ? [[weapon ? "용암의 숨결" : "빙하의 숨결", 20]] : []),
      ...(request.useBook && target <= 20 ? [[(weapon ? "야금술 : 업화 " : "재봉술 : 업화 ") + (target <= 14 ? "[11-14]" : target <= 18 ? "[15-18]" : "[19-20]"), 1]] : []),
    ];
    const gold = (armGuard ? 3000 : weapon ? 2400 : 1800) + target * 60;
    const goldPer = !armGuard && request.growthSupport && request.grade === "UPHWA" && target <= 18 ? gold * 0.8 : gold;
    stages.push({
      targetStage: target,
      startFailedAttempts: target === request.fromStage + 1 ? startFailures : 0,
      firstAttemptSuccessRateBp: Math.round(rate),
      expectedAttempts,
      medianAttempts: Math.round(maxAttempts * 0.36),
      p90Attempts: Math.round(maxAttempts * 0.88),
      maxAttempts,
      expectedMaterials: per.map(([name, n]) => ({ name, amount: round(n * expectedAttempts) })),
      worstCaseMaterials: per.map(([name, n]) => ({ name, amount: n * maxAttempts })),
      expectedGold: round(goldPer * expectedAttempts),
      worstCaseGold: Math.round(goldPer * maxAttempts),
      // The api's shape for a plain (not OPTIMAL) plan without growth cost:
      // these are all null (contract resync, web #1492).
      growth: null,
      breathPath: null,
      expectedBreaths: null,
      expectedBooks: null,
      expectedCostGold: null,
    });
  }
  const sum = (key) => {
    const totals = new Map();
    for (const stage of stages) for (const item of stage[key]) totals.set(item.name, round((totals.get(item.name) ?? 0) + item.amount));
    return [...totals].map(([name, amount]) => ({ name, amount }));
  };
  return {
    code: "REFINING_PLAN_SUCCESS",
    message: "성공",
    data: {
      ruleVersion: armGuard ? "t4-vambrace-v1" : "t4-refining-v1",
      source: { name: "합성 목 데이터", commit: "mock", license: "테스트 전용", crossCheckedWith: "없음", verifiedOn: "2026-10-05" },
      grade: armGuard ? null : request.grade, equipmentType: request.equipmentType, fromStage: request.fromStage, toStage: request.toStage,
      useBreath: !!request.useBreath, useBook: armGuard ? false : !!request.useBook, growthSupport: armGuard ? false : !!request.growthSupport,
      failedAttemptsFrom,
      // Fields the live api already sends for a plain plan (contract resync, web #1492):
      // no OPTIMAL, no growth cost (api defaults), no market prices needed.
      breath: request.useBreath ? "MAX" : "NONE",
      growthCost: false,
      expResearch: !armGuard,
      growthSource: { ruleVersion: "mock-growth", name: "합성 목 데이터", crossCheckedWith: "없음", researchText: "합성 목 데이터", verifiedOn: "2026-10-05" },
      nonGold: [],
      pricesObservedAt: null,
      expectedCostGold: null,
      stages,
      expectedMaterials: sum("expectedMaterials"),
      worstCaseMaterials: sum("worstCaseMaterials"),
      expectedGold: round(stages.reduce((a, st) => a + st.expectedGold, 0)),
      worstCaseGold: stages.reduce((a, st) => a + st.worstCaseGold, 0),
      assumptions: ["합성 목 데이터: 실제 확률·비용이 아니에요.", "실링과 상급 재련은 포함하지 않아요."],
    },
  };
}

/** Segment 'refining' of the mock's handler (moved as is from tests/mock-backend.mjs). */
export async function refining({ req, url, send }) {
  if (url.pathname === "/api/v1/refining/plans" && req.method === "POST") {
    counts.refining = (counts.refining || 0) + 1;
    let body = "";
    for await (const chunk of req) body += chunk;
    const request = JSON.parse(body);
    if (request.fromStage === 24 && request.toStage === 25 && request.currentFailedAttempts === 10)
      return send({ code: "INVALID_REQUEST" }, 400);
    const plan = refiningPlan(request);
    if (!plan) return send({ code: "REFINING_SUCCESS_RATE_MISMATCH", message: "현재 성공 확률이 이 단계의 값과 맞지 않습니다." }, 400);
    if (plan === "ENERGY") return send({ code: "REFINING_ARTISAN_ENERGY_MISMATCH", message: "현재 성공 확률과 장인의 기운이 맞지 않습니다." }, 400);
    return send(plan);
  }
  // M42 특수 재련 돌파석 가치 (api #1099 special-stone-values): the api's integration-test sample
  // (tests/refining-fixtures/special-stone-values.json, api develop c570b6e7). Every 전율 weapon / armour target 11–24
  // copies the sample's OK row (무기 20 → 21) with the per-try count and base rate of its stage (계산 검증's table) and a
  // synthetic cost that grows with the stage; armour uses its own breath. Prices override the sample's unit prices and
  // the cost follows the one-try cost; a name no row uses is 400 (as the api). 업화, 완갑 and 10 copy the UNSUPPORTED row.
  if (url.pathname === "/api/v1/refining/special-stone-values" && req.method === "POST") {
    counts.refiningSpecial = (counts.refiningSpecial || 0) + 1;
    let body = "";
    for await (const chunk of req) body += chunk;
    const request = JSON.parse(body);
    const sample = JSON.parse(readFileSync(new URL("../refining-fixtures/special-stone-values.json", import.meta.url), "utf8"));
    const [ok, unsupported] = sample.data.rows;
    const perTry = { WEAPON: [30, 30, 35, 35, 35, 40, 40, 40, 45, 45, 50, 50, 60, 60], ARMOR: [12, 12, 14, 14, 14, 16, 16, 16, 18, 18, 20, 20, 24, 24] };
    const rateBp = [500, 500, 400, 400, 400, 300, 300, 300, 150, 150, 100, 100, 50, 50];
    const prices = new Map((request.prices ?? []).map((p) => [p.name, p.unitPriceGold]));
    const used = new Set([...ok.normalTry.materials.map((m) => m.name), ok.normalTry.breath.name, "빙하의 숨결"]);
    if ([...prices.keys()].some((name) => !used.has(name)))
      return send({ code: "INVALID_REQUEST", message: "요청한 단계가 쓰지 않는 재료 이름입니다." }, 400);
    const rows = request.targets.map((t) => {
      const i = t.fromStage - 11;
      if (t.grade !== "JEONYUL" || t.equipmentType === "ARM_GUARD" || i < 0)
        return { ...unsupported, grade: t.grade, equipmentType: t.equipmentType, fromStage: t.fromStage, targetStage: t.fromStage + 1 };
      const armor = t.equipmentType === "ARMOR";
      const materials = ok.normalTry.materials.map((m) => {
        const unit = prices.get(m.name) ?? m.unitPriceGold;
        return { ...m, unitPriceGold: unit, gold: Math.round(m.amount * unit * 100) / 100 };
      });
      const breathName = armor ? "빙하의 숨결" : ok.normalTry.breath.name;
      const breath = { ...ok.normalTry.breath, name: breathName, unitPriceGold: prices.get(breathName) ?? (armor ? 385 : ok.normalTry.breath.unitPriceGold) };
      const without = Math.round(materials.reduce((sum, m) => sum + m.gold, 0) + ok.normalTry.refineGold);
      const scale = (armor ? 0.35 : 1) * (0.4 + 0.06 * i);
      const attempts = Math.round((ok.expectedNormalAttempts * (0.5 + 0.05 * i)) * 100) / 100;
      const cost = Math.round(without * attempts * scale * 100) / 100;
      const averageNeeded = perTry[t.equipmentType][i] / (rateBp[i] / 10_000);
      return {
        ...ok,
        grade: t.grade,
        equipmentType: t.equipmentType,
        fromStage: t.fromStage,
        targetStage: t.fromStage + 1,
        perTry: perTry[t.equipmentType][i],
        baseRateBp: rateBp[i],
        averageNeeded,
        expectedNormalAttempts: attempts,
        expectedNormalCostGold: cost,
        valuePerStoneGold: Math.round((cost / averageNeeded) * 10) / 10,
        normalTry: { ...ok.normalTry, materials, breath, costWithoutBreathGold: without, costWithMaxBreathGold: Math.round(without + breath.max * breath.unitPriceGold) },
      };
    });
    return send({ ...sample, data: { ...sample.data, priceBasis: request.priceBasis ?? "CURRENT_MIN_PRICE", rows } });
  }
  // 상급 재련 (api #1091 advanced-plans, web #1951): the api's CI sample (tests/refining-fixtures/refining-advanced-plan.json),
  // one band per 10 stages crossed. Bands 0·20 copy the sample's first band, 10·30 its second (synthetic numbers, not
  // the model); a band started inside keeps the whole band's numbers. Weapon names its own materials. 전율 400; a
  // request from 39 answers 409 (price pending) so the screen's failure line can be seen.
  if (url.pathname === "/api/v1/refining/advanced-plans" && req.method === "POST") {
    counts.refiningAdvanced = (counts.refiningAdvanced || 0) + 1;
    let body = "";
    for await (const chunk of req) body += chunk;
    const request = JSON.parse(body);
    if (request.grade === "JEONYUL") return send({ code: "REFINING_ADVANCED_UNCONFIRMED", message: "운명의 전율 상급 재련은 아직 확인되지 않았습니다." }, 400);
    if (request.fromStage === 39) return send({ code: "REFINING_PRICE_PENDING", message: "재료 시세를 모으고 있습니다." }, 409);
    const sample = JSON.parse(readFileSync(new URL("../refining-fixtures/refining-advanced-plan.json", import.meta.url), "utf8"));
    const weapon = request.equipmentType === "WEAPON";
    const rename = (name) => (weapon ? { "빙하의 숨결": "용암의 숨결", "운명의 수호석": "운명의 파괴석" }[name] ?? name : name);
    const bands = [];
    for (let start = Math.floor(request.fromStage / 10) * 10; start < request.toStage; start += 10) {
      const template = sample.data.bands[(start / 10) % 2];
      bands.push({
        ...template,
        bandStart: start,
        fromStage: Math.max(request.fromStage, start),
        toStage: Math.min(request.toStage, start + 10),
        growthSupport: start < 20,
        expectedTurns: { ...template.expectedTurns, enhanced: start >= 20 ? 5 : null },
        policy: { ...template.policy, enhanced: start >= 20 ? "BOTH" : null },
        expectedMaterials: template.expectedMaterials.map((item) => ({ ...item, name: rename(item.name) })),
      });
    }
    const sum = (pick) => bands.reduce((total, band) => total + pick(band), 0);
    const materials = new Map();
    for (const band of bands) for (const item of band.expectedMaterials) materials.set(item.name, (materials.get(item.name) ?? 0) + item.amount);
    return send({
      ...sample,
      data: {
        ...sample.data,
        equipmentType: request.equipmentType,
        fromStage: request.fromStage,
        toStage: request.toStage,
        bands,
        temperingStages: [10, 20, 30].filter((stage) => stage > request.fromStage && stage < request.toStage),
        expectedMaterials: [...materials].map(([name, amount]) => ({ name, amount })),
        expectedRefineGold: sum((band) => band.expectedRefineGold),
        expectedCostGold: Math.ceil(sum((band) => band.expectedCostGold)),
      },
    });
  }
  return NEXT;
}
