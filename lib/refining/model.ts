// T4 refining expected cost (#70). The backend returns per-stage attempt
// statistics and the material/gold cost of the expected and worst case; every
// attempt of a stage costs the same, so other percentiles scale linearly.
import type { components } from "../api/refining-schema";
import type { Character } from "../character/model";
import type { MaterialPrice } from "../market/model";
import { rateLimitCopy } from "../api/rate-limit";
import { GAME_UPDATE_COPY, GAME_UPDATE_UNSUPPORTED, isGameUpdate } from "../api/game-update";

type Schemas = components["schemas"];
// openapi-typescript makes a field with a default required; the failure count
// must stay unsent so the api reads it from 현재 성공 확률. growthCost and
// expResearch (api defaults false / true) stay unsent too, so the plan total
// keeps its current meaning until the web adds the growth-cost toggle.
export type PlanRequest = Omit<
  Schemas["RefiningPlanRequest"],
  "currentFailedAttempts" | "growthCost" | "expResearch"
> & {
  currentFailedAttempts?: number;
  growthCost?: boolean;
  expResearch?: boolean;
};
export type Plan = Schemas["RefiningPlanResponse"];
export type PlanStage = Schemas["StageResponse"];
export type Quantity = Schemas["QuantityResponse"];
export type PlanEnvelope = { code: string; message: string; data: Plan };
export type Grade = NonNullable<PlanRequest["grade"]>;
export type EquipmentType = PlanRequest["equipmentType"];

export const MIN_STAGE = 10;
export const MAX_STAGE = 25;
/** 완갑 (api 완갑 PR, 11-02): its own table, stages 0~25. */
export const ARM_GUARD_MIN_STAGE = 0;
/**
 * Each refining stage adds 5 item level to one of the six parts; 완갑 adds none.
 * Sources (official, read 2026-11-22, codex P3 on #1922):
 * - +5 per stage: notice 13339 (2026-01-07), its '재련 단계 · 아이템 레벨 · 기본 재련 성공 확률' table — 운명의 전율
 *   +11→25 = 1730, 1735 … 1800 and 업화 (상급 40) +20→25 = 1730 … 1755, +5 every stage.
 *   https://lostark.game.onstove.com/News/Notice/Views/13339 (the table covers 업화 20–25 and 전율 11–25).
 * - The character item level is the average of six parts ('무기 1부위, 방어구 5부위'): game guide '장비'
 *   (최근수정일 2026-08-05), https://lostark.game.onstove.com/GameGuide/Pages/장비 — 완갑 is not among them, so it
 *   adds none (no page says so outright; it follows from the six-part rule).
 */
export const ITEM_LEVEL_PER_STAGE = 5;

/** Lowest current stage a part can be at. */
export const minStage = (type: EquipmentType) =>
  type === "ARM_GUARD" ? ARM_GUARD_MIN_STAGE : MIN_STAGE;

export const GRADES: { value: Grade; label: string }[] = [
  { value: "UPHWA", label: "운명의 업화" },
  { value: "JEONYUL", label: "운명의 전율" },
];

export const PARTS = [
  { id: "weapon", slot: "무기", label: "무기", type: "WEAPON" },
  { id: "helmet", slot: "투구", label: "머리", type: "ARMOR" },
  { id: "chest", slot: "상의", label: "상의", type: "ARMOR" },
  { id: "pants", slot: "하의", label: "하의", type: "ARMOR" },
  { id: "gloves", slot: "장갑", label: "장갑", type: "ARMOR" },
  { id: "shoulder", slot: "어깨", label: "어깨", type: "ARMOR" },
  { id: "armGuard", slot: "완갑", label: "완갑", type: "ARM_GUARD" },
] as const satisfies readonly {
  id: string;
  slot: string;
  label: string;
  type: EquipmentType;
}[];
export type PartId = (typeof PARTS)[number]["id"];

export type PartState = {
  /** Excluded parts are neither requested nor counted in the item level. */
  enabled: boolean;
  grade: Grade;
  current: number;
  target: number;
  artisanEnergy: number;
  /**
   * 현재 성공 확률 (%) before breaths and books, as the game shows it; null when
   * not entered. The api finds the failure count from it (사용자 11-02: a
   * failure count was confusing; PM 총괄 option A).
   */
  successRate: number | null;
};

export type Options = {
  weaponBreath: boolean;
  armorBreath: boolean;
  armGuardBreath: boolean;
  weaponBook: boolean;
  armorBook: boolean;
  growthSupport: boolean;
};

export const MODES = [
  {
    id: "expected",
    label: "평균",
    hint: "확률 분포의 평균이에요. 여러 번 해 보면 이 값에 가까워져요.",
  },
  {
    id: "median",
    label: "50%",
    hint: "단계마다 절반의 확률로 이 시도 안에 성공해요. 단계별 값을 더했어요.",
  },
  {
    id: "p90",
    label: "90%",
    hint: "단계마다 90% 확률로 이 시도 안에 성공해요. 단계별 값을 더했어요.",
  },
  {
    id: "max",
    label: "장인의 기운",
    hint: "모든 단계가 장인의 기운 100%로 확정될 때까지 실패한 경우예요.",
  },
] as const;
export type Mode = (typeof MODES)[number]["id"];

export function gradeFromName(name: string | null | undefined): Grade | null {
  if (!name) return null;
  if (name.includes("운명의 업화")) return "UPHWA";
  if (name.includes("운명의 전율")) return "JEONYUL";
  return null;
}

export const defaultPart = (grade: Grade = "UPHWA"): PartState => ({
  enabled: true,
  grade,
  current: 18,
  target: 18,
  artisanEnergy: 0,
  successRate: null,
});

export type CharacterParts = {
  parts: Record<PartId, PartState>;
  /** Parts that could not be read (not T4 업화/전율, or no refine level). */
  unsupported: string[];
  itemLevel: number | null;
};

/** Current stage and grade per part from the character's equipment tooltips. */
export function partsFromCharacter(data: Character): CharacterParts {
  const parts = {} as Record<PartId, PartState>;
  const unsupported: string[] = [];
  for (const part of PARTS) {
    const item = data.loadout.equipment.find((e) => e.type === part.slot);
    const level = item?.detail?.refineLevel;
    // 완갑 has one table, so no grade to read; the others need 업화/전율.
    const grade = part.type === "ARM_GUARD" && item ? "UPHWA" : gradeFromName(item?.name);
    if (grade && level != null && level >= minStage(part.type) && level <= MAX_STAGE)
      parts[part.id] = { ...defaultPart(grade), current: level, target: level };
    else {
      parts[part.id] = { ...defaultPart(), enabled: false };
      // The note names parts that are not 업화·전율 gear; a character without
      // 완갑 just leaves it out.
      if (part.type !== "ARM_GUARD") unsupported.push(part.label);
    }
  }
  return { parts, unsupported, itemLevel: data.itemLevel ?? null };
}

export function toRequest(
  part: (typeof PARTS)[number],
  state: PartState,
  options: Options,
): PlanRequest | null {
  if (!state.enabled || state.target <= state.current) return null;
  // 완갑: no grade (one table), no book, no growth support (api 완갑 PR).
  if (part.type === "ARM_GUARD")
    return {
      equipmentType: part.type,
      fromStage: state.current,
      toStage: state.target,
      useBreath: options.armGuardBreath,
      useBook: false,
      growthSupport: false,
      currentArtisanEnergy: state.artisanEnergy,
      ...successRate(state),
    };
  const weapon = part.type === "WEAPON";
  return {
    grade: state.grade,
    equipmentType: part.type,
    fromStage: state.current,
    toStage: state.target,
    useBreath: weapon ? options.weaponBreath : options.armorBreath,
    useBook:
      (weapon ? options.weaponBook : options.armorBook) &&
      state.grade === "UPHWA" &&
      state.current < 20,
    growthSupport: options.growthSupport && state.grade === "UPHWA",
    currentArtisanEnergy: state.artisanEnergy,
    ...successRate(state),
  };
}

/**
 * The failure count is never sent: an explicit one would win over the rate
 * (api). Without a rate the api starts the stage at 0 failures.
 */
const successRate = (state: PartState) =>
  state.successRate != null ? { currentSuccessRate: state.successRate } : {};

/**
 * 0~100 with three decimals at most, as the api takes it (#830: "6.000" as
 * typed). A rate off the game's 0.01 grid still reaches the api, which answers
 * REFINING_SUCCESS_RATE_MISMATCH with its own message.
 */
export const isPercent = (value: unknown): value is number =>
  typeof value === "number" &&
  Number.isFinite(value) &&
  value >= 0 &&
  value <= 100 &&
  Math.abs(Math.round(value * 1000) - value * 1000) < 1e-6;

/** Stable cache key: identical armor plans are requested once. */
export const requestKey = (request: PlanRequest) =>
  JSON.stringify([
    request.grade,
    request.equipmentType,
    request.fromStage,
    request.toStage,
    request.useBreath,
    request.useBook,
    request.growthSupport,
    request.currentArtisanEnergy,
    request.currentSuccessRate ?? null,
    request.currentFailedAttempts ?? null,
  ]);

const isInt = (value: unknown, min: number, max: number) =>
  Number.isInteger(value) && (value as number) >= min && (value as number) <= max;

/** Server-side allow-list before any backend call. */
export function parsePlanRequest(body: unknown): PlanRequest | null {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  const input = body as Record<string, unknown>;
  const type = input.equipmentType;
  if (type !== "WEAPON" && type !== "ARMOR" && type !== "ARM_GUARD") return null;
  const armGuard = type === "ARM_GUARD";
  // 완갑 ignores the grade, so it is not passed on; the others need one.
  if (!armGuard && input.grade !== "UPHWA" && input.grade !== "JEONYUL") return null;
  const low = minStage(type);
  if (!isInt(input.fromStage, low, MAX_STAGE - 1)) return null;
  if (!isInt(input.toStage, low + 1, MAX_STAGE)) return null;
  if ((input.toStage as number) <= (input.fromStage as number)) return null;
  const flag = (key: string) => {
    const value = input[key] ?? false;
    return typeof value === "boolean" ? value : null;
  };
  const useBreath = flag("useBreath");
  const useBook = flag("useBook");
  const growthSupport = flag("growthSupport");
  if (useBreath === null || useBook === null || growthSupport === null)
    return null;
  if (armGuard && (useBook || growthSupport)) return null;
  const energy = input.currentArtisanEnergy ?? 0;
  if (
    typeof energy !== "number" ||
    !Number.isFinite(energy) ||
    energy < 0 ||
    energy > 100
  )
    return null;
  // Both optional and passed on only when sent: a failure count sent by
  // default would win over the success rate at the api.
  const failed = input.currentFailedAttempts;
  if (failed !== undefined && !isInt(failed, 0, 10)) return null;
  const rate = input.currentSuccessRate;
  if (rate !== undefined && !isPercent(rate)) return null;
  return {
    ...(armGuard ? {} : { grade: input.grade as Grade }),
    equipmentType: type,
    fromStage: input.fromStage as number,
    toStage: input.toStage as number,
    useBreath,
    useBook,
    growthSupport,
    currentArtisanEnergy: energy,
    ...(rate !== undefined ? { currentSuccessRate: rate } : {}),
    ...(failed !== undefined ? { currentFailedAttempts: failed as number } : {}),
  };
}

export function attemptsAt(stage: PlanStage, mode: Mode) {
  switch (mode) {
    case "expected":
      return stage.expectedAttempts;
    case "median":
      return stage.medianAttempts;
    case "p90":
      return stage.p90Attempts;
    case "max":
      return stage.maxAttempts;
  }
}

/** Fraction of the worst case a mode represents for one stage. */
const share = (stage: PlanStage, mode: Mode) =>
  stage.maxAttempts > 0 ? attemptsAt(stage, mode) / stage.maxAttempts : 0;

export function stageMaterials(stage: PlanStage, mode: Mode): Quantity[] {
  if (mode === "expected") return stage.expectedMaterials;
  if (mode === "max") return stage.worstCaseMaterials;
  const ratio = share(stage, mode);
  return stage.worstCaseMaterials.map((item) => ({
    name: item.name,
    amount: item.amount * ratio,
  }));
}

export function stageGold(stage: PlanStage, mode: Mode) {
  if (mode === "expected") return stage.expectedGold;
  if (mode === "max") return stage.worstCaseGold;
  return stage.worstCaseGold * share(stage, mode);
}

/** Merge quantities by name, keeping first-seen order. */
export function sumQuantities(lists: Quantity[][]): Quantity[] {
  const totals = new Map<string, number>();
  for (const list of lists)
    for (const item of list)
      totals.set(item.name, (totals.get(item.name) ?? 0) + item.amount);
  return [...totals].map(([name, amount]) => ({ name, amount }));
}

export type PartPlan = { part: (typeof PARTS)[number]; plan: Plan };

export function summarize(plans: PartPlan[], mode: Mode) {
  const stages = plans.flatMap(({ plan }) => plan.stages);
  const materials = sumQuantities(
    stages.map((stage) => stageMaterials(stage, mode)),
  ).map((item) => ({
    ...item,
    amount: Math.ceil(item.amount - 1e-9),
    expected: item.amount,
  }));
  const rawGold = stages.reduce((sum, stage) => sum + stageGold(stage, mode), 0);
  const gold = Math.max(0, Math.ceil(rawGold - 1e-9));
  const attempts = stages.reduce(
    (sum, stage) => sum + attemptsAt(stage, mode),
    0,
  );
  return { materials, gold, rawGold, attempts, stageCount: stages.length };
}

/**
 * Item level after refining: the average of six parts moves by 5 per stage.
 * 완갑 stages add none (계산 검증 item-level formula record).
 */
export function targetItemLevel(
  current: number | null,
  parts: Record<PartId, PartState>,
) {
  if (current == null) return null;
  const stages = PARTS.reduce(
    (sum, part) =>
      sum +
      (part.type !== "ARM_GUARD" && parts[part.id].enabled
        ? Math.max(0, parts[part.id].target - parts[part.id].current)
        : 0),
    0,
  );
  return Math.round((current + (stages * ITEM_LEVEL_PER_STAGE) / 6) * 100) / 100;
}

export const formatLevel = (value: number) =>
  value.toLocaleString("ko-KR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

export function formatCount(value: number, digits = 0) {
  return value.toLocaleString("ko-KR", {
    maximumFractionDigits: digits,
    minimumFractionDigits: 0,
  });
}

/** Whether asking again can bring another answer: not while the api runs on the 2부 rules (422). */
export const refiningRetryable = (error: { code: string }) => !isGameUpdate(error.code);

export function refiningFailureCopy(error: { code: string }) {
  switch (error.code) {
    case "INVALID_REQUEST":
      return {
        title: "단계 설정을 확인해 주세요",
        text: "현재 단계는 10~24(완갑은 0~24), 목표 단계는 현재보다 높은 25 이하로 입력해 주세요.",
      };
    case "REFINING_SUCCESS_RATE_MISMATCH":
      return {
        title: "현재 성공 확률을 확인해 주세요",
        text: "이 단계에서 나올 수 없는 값이에요. 숨결·책을 올리기 전 재련 창의 성공 확률을 넣어 주세요.",
      };
    // The rate fixes the failure count; this energy cannot follow that many failures (api #830).
    case "REFINING_ARTISAN_ENERGY_MISMATCH":
      return {
        title: "장인의 기운을 확인해 주세요",
        text: "성공 확률과 장인의 기운이 맞지 않아요. 숨결·책을 올리기 전 값을 넣어 주세요.",
      };
    case "FRONTEND_API_NOT_CONFIGURED":
      return {
        title: "계산 서비스 연결을 준비하고 있어요",
        text: "서비스 연결 설정이 완료되면 재련 비용을 계산할 수 있어요.",
      };
    case "LOST_ARK_RATE_LIMITED":
      return rateLimitCopy(error);
    case "LOST_ARK_API_TIMEOUT":
      return {
        title: "응답이 늦어지고 있어요",
        text: "계산 시간이 초과됐어요. 잠시 후 다시 시도해 주세요.",
      };
    // The api on the 2부 rules (422): 상급 and 돌파석 fall through to here too.
    case GAME_UPDATE_UNSUPPORTED:
      return GAME_UPDATE_COPY.refining;
    default:
      return {
        title: "재련 비용을 계산하지 못했어요",
        text: "잠시 후 다시 시도해 주세요. 자동으로 재요청하지 않아요.",
      };
  }
}

/** What one listing on the exchange holds: bundle × items per pouch. */
export const itemsPerPurchase = (price: MaterialPrice) =>
  Math.max(1, price.bundleCount ?? 1) * Math.max(1, price.contentsPerItem ?? 1);

export type Purchase = {
  /** Listings to buy (bundles, or pouches for 운명의 파편). */
  units: number;
  perUnit: number;
  gold: number;
  /** Items left over after rounding up to whole listings. */
  leftover: number;
};

export type CostLine = {
  name: string;
  amount: number;
  owned: number;
  missing: number;
  price: MaterialPrice | null;
  /** Missing quantity rounded up to whole listings; null when unpriced. */
  purchase: Purchase | null;
  /** Expected consumption × unit price; null when unpriced. */
  value: number | null;
};

/**
 * Two named values (PM 총괄 2026-10-10 01:30, #235): 구매 골드 rounds the
 * missing quantity up to whole exchange listings (what is actually paid,
 * method); 소모 가치 is expected consumption × 1개 단가.
 * Unpriced materials stay out of both totals.
 */
export function costLines(
  materials: (Quantity & { expected?: number })[],
  owned: Record<string, number>,
  prices: MaterialPrice[] | null,
) {
  const lines: CostLine[] = materials.map((item) => {
    const have = Math.max(0, owned[item.name] ?? 0);
    const missing = Math.max(0, item.amount - have);
    const price = prices?.find((p) => p.name === item.name) ?? null;
    const priced = price?.status === "PRICED" && price.unitPriceGold != null;
    const perUnit = priced ? itemsPerPurchase(price) : 1;
    const units = Math.ceil(missing / perUnit - 1e-9);
    const purchase: Purchase | null =
      missing === 0
        ? { units: 0, perUnit, gold: 0, leftover: 0 }
        : priced
          ? {
              units,
              perUnit,
              // Without a listing price, whole listings at the unit price.
              gold:
                price.bundlePrice != null
                  ? units * price.bundlePrice
                  : units * perUnit * price.unitPriceGold!,
              leftover: units * perUnit - missing,
            }
          : null;
    return {
      name: item.name,
      amount: item.amount,
      owned: have,
      missing,
      price,
      purchase,
      value: priced ? (item.expected ?? item.amount) * price.unitPriceGold! : null,
    };
  });
  const sum = (pick: (line: CostLine) => number | null) =>
    // Clamped: ceil(0 − 1e-9) is −0, shown as "-0" (계산 검증 #1127 P2).
    Math.max(0, Math.ceil(lines.reduce((total, line) => total + (pick(line) ?? 0), 0) - 1e-9));
  return {
    lines,
    buyGold: sum((line) => line.purchase?.gold ?? null),
    // 소모 가치 stays unrounded so a total adds raw values and rounds once
    // (계산 검증 #238 P2: rounding each part made it 1~2G high).
    valueRaw: lines.reduce((total, line) => total + (line.value ?? 0), 0),
    // Out of either total: no unit price (소모 가치), or still missing and
    // impossible to buy (구매 골드).
    unpriced: lines
      .filter((line) => line.value === null || (line.purchase === null && line.missing > 0))
      .map((l) => l.name),
  };
}
