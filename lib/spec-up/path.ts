// 추천 순서 (api #794): with no target, the backend picks the best next step,
// applies it, measures again, up to 30 steps. Every step is the goal path's
// step (same costs, same simulator); a target may come back at a later step.
// Since 11-02 (사용자 결정 layout A) it is the first chip of the spec-up list and
// its rows are the list's rows: a target's later steps fold under its first one.
// The web only formats it.
import type { components } from "../api/spec-up-schema";
import type { GoalStep } from "./goal";
import type { Candidate } from "./model";

type Schemas = components["schemas"];
export type SpecUpPath = Schemas["SpecUpPathResponse"];
export type PathUnpriced = Schemas["SpecUpPathExcludedResponse"];
export type PathEnvelope = { code: string; message: string; data: SpecUpPath };

export type PathSort = "EFFICIENCY" | "DELTA" | "KRAKEN";
// Own words, not the list's sort buttons above ('전투력 효율 (1만G당)' · '전투력 증가'):
// two controls with one name on one screen read as the same control.
export const PATH_SORTS: readonly { id: PathSort; label: string }[] = [
  { id: "EFFICIENCY", label: "효율 우선" },
  { id: "DELTA", label: "전투력 우선" },
];
/**
 * 크라켄 점수 (서포터는 서포터 점수) order, api #967; shown only where the api says it runs (api #971).
 * Named for what the api ranks by, score per 100,000 gold, not the raw gain (PM 총괄 · PM-프론트
 * #1734 P2). Since api #993 (PM 총괄 11-19) steps with no rate, costing nothing more (extra cost
 * ≤ 0) or an unknown cost, come after the rated ones (SpecUpGoalService.krakenPreferred); before
 * it they came first. Same rule for dealers and supporters.
 */
export const PATH_KRAKEN_SORT = {
  id: "KRAKEN",
  label: "점수 효율",
  describe: "10만 골드당 점수가 많이 오르는 순서예요. 더 드는 비용이 없거나 비용을 모르는 단계는 그 뒤에 와요.",
} as const satisfies { id: PathSort; label: string; describe: string };
export const isPathSort = (value: unknown): value is PathSort =>
  value === "EFFICIENCY" || value === "DELTA" || value === "KRAKEN";

/**
 * The 추천 순서 rules on screen. KRAKEN only where the api says sort=KRAKEN really
 * runs for this character (supportOrderAvailable, api #971; the web never asks
 * to find out, 백엔드 11-15). A supporter has no combat-power order, so their
 * path is the score one or none at all.
 */
export function pathSortsFor(
  supportOrder: boolean,
  supporter: boolean,
): readonly { id: PathSort; label: string; describe?: string }[] {
  if (supporter) return supportOrder ? [PATH_KRAKEN_SORT] : [];
  return supportOrder ? [...PATH_SORTS, PATH_KRAKEN_SORT] : PATH_SORTS;
}

/**
 * Whose score formula an answer used: the api's own word (krakenScoreRole, api #971;
 * a string whose values may grow), else the web's position check (PM-프론트 P3 on #1731).
 */
export const scoredAsSupporter = (role: string | null | undefined, fallback: boolean) =>
  role === "SUPPORT" ? true : role === "DEALER" ? false : fallback;

/**
 * The figures a path is told in (api #967). A KRAKEN answer orders by the Kraken
 * score, so it is told in that score, as the list's KRAKEN view is; on a
 * supporter's KRAKEN path the combat power is null (no CP number on screen).
 * Every other answer is told in combat power, as before. The web does not ask
 * for sort=KRAKEN on the path yet (백엔드 11-15: only after this ships).
 */
export function pathFigures(
  path: Pick<SpecUpPath, "sort" | "combatPower" | "finalCombatPower" | "krakenScore" | "finalKrakenScore" | "krakenScoreRole">,
  /** The web's own position check, used only when the answer does not name its score role. */
  supporter: boolean,
) {
  const scored = path.sort === "KRAKEN";
  return {
    scored,
    /** The figure's name: the list's own words for the same score, by the answer's own role. */
    name: scored ? (scoredAsSupporter(path.krakenScoreRole, supporter) ? "서포터 점수" : "크라켄 점수") : "전투력",
    perGold: scored ? "10만G당 점수" : "1만G당 전투력",
    start: (scored ? path.krakenScore : path.combatPower) ?? null,
    final: (scored ? path.finalKrakenScore : path.finalCombatPower) ?? null,
  };
}

/** One step's gain, value after it and gain per gold, in the path's figure; null = not given. */
export function stepFigures(step: GoalStep, scored: boolean) {
  return scored
    ? { gain: step.deltaKrakenScore ?? null, after: step.krakenScoreAfter ?? null, perGold: step.krakenScorePer100kGold ?? null }
    : { gain: step.deltaCombatPower, after: step.combatPowerAfter, perGold: step.combatPowerPer10kGold };
}

/**
 * A step whose gain is an expected value, not a simulator measurement (the frozen core-step note: 백엔드 12-08 03:21 with
 * the 03:22 deltaKind and the 03:27 addendum, PM 총괄 04:16). Today only an 아크 그리드 코어 step (kind ARK_GRID_CORE,
 * change null, changes [], coreGemSwap): its gain is the list line's expected gain over the new gem's outcomes.
 * deltaKind is a string whose values may grow; absent means measured, and any other value is not called expected.
 */
export const isExpectedStep = (step: Pick<GoalStep, "deltaKind">) => step.deltaKind === "EXPECTED";

/**
 * The first expected step's index, or -1. From that step on, every value after a step (combatPowerAfter, in sort=KRAKEN
 * also krakenScoreAfter) and the answer's final figure and reached line include an expected value: a later step's combat
 * power is its measure without the swap × the chosen cores' expected factor, and a later score adds the expected Δ score
 * (api #1436). The api adds no field for this.
 */
export const firstExpectedStep = (steps: readonly Pick<GoalStep, "deltaKind">[]) => steps.findIndex(isExpectedStep);

/** The words under an answer with an expected step (PM 총괄 12-08 03:23: the web words it from deltaKind). */
export const EXPECTED_STEPS_NOTE =
  "아크 그리드 코어 단계의 증가는 새 젬 결과의 기대값이에요(시뮬레이터로 잰 값이 아니에요). 그 단계부터 뒤의 값과 합계에는 기대값이 들어 있어요.";

/**
 * A step's gain in its cell: '—' when the api gave none (a 점수 효율 step past combatPowerStopOrder, a supporter's combat
 * power), else the signed number; an expected step's shown number says so ('기대 +154.45'). Never an expected word with
 * no number (PM 총괄 12-08 04:16 (i): a dealer's core step past the stop order has deltaCombatPower null, deltaKind
 * EXPECTED).
 */
export const stepGainText = (gain: number | null, expected: boolean, signed: (n: number) => string) =>
  // A no-break space: the word stays on the number's line in a narrow gain cell.
  gain == null ? "—" : expected ? `기대 ${signed(gain)}` : signed(gain);

/** The value after a step ('→ 3,812.25'), with '(기대값 포함)' from the first expected step on; null when not given. */
export const stepAfterText = (after: number | null, includesExpected: boolean, fmt: (n: number) => string) =>
  after == null ? null : `→ ${fmt(after)}${includesExpected ? " (기대값 포함)" : ""}`;

/** A step's expected state, from its row: its gain is expected (deltaKind), its value after includes one (first on). */
export type StepExpected = { gain: boolean; after: boolean };

/** A step's before and after in its detail card ('12,369.67 → 12,524.12'), with '(기대값 포함)' as its row's after. */
export const stepSpanText = (before: number, after: number, includesExpected: boolean, fmt: (n: number) => string) =>
  `${fmt(before)} → ${fmt(after)}${includesExpected ? " (기대값 포함)" : ""}`;

/** Rows shown before "모두 보기". */
export const PATH_FIRST_ROWS = 10;

const gemSlot = (step: Pick<GoalStep, "kind" | "candidateId">) =>
  step.kind === "GEM_LEVEL" ? step.candidateId.split(":").slice(0, 2).join(":") : null;

/**
 * A step as a spec-up list row (image, detail, same-target grouping): the
 * candidate the backend names by the same id, with this step's own figures.
 */
export function stepCandidate(step: GoalStep): Candidate {
  return {
    id: step.candidateId,
    kind: step.kind,
    target: step.target,
    from: step.from,
    to: step.to,
    icon: step.icon,
    grade: step.grade,
    skillName: step.skillName,
    suggestedTo: null,
    change: step.change,
    status: "OK",
    deltaCombatPower: step.deltaCombatPower,
    deltaPercent: null,
    cost: step.cost,
    combatPowerPer10kGold: step.combatPowerPer10kGold,
    reasonCode: null,
    reason: null,
    reasonDetail: null,
    // A core step's swap (api core-path note): the same object as on the list line, shown under the target.
    ...(step.coreGemSwap ? { coreGemSwap: step.coreGemSwap } : {}),
  };
}

/**
 * The gold each step adds to the total: the backend's extraCost (api #794
 * @bde1ae4; their sum is cumulativeCost). A goal answer from an api before it
 * gets the same rule from the step costs: a gem step's cost runs from today's
 * gem, so it adds its cost minus the same slot's last earlier step (0 or less
 * when prices run backwards). null = not known (never 0).
 */
export function extraCosts(steps: readonly GoalStep[]): (number | null)[] {
  const lastBySlot = new Map<string, number | null>();
  return steps.map((step) => {
    const slot = gemSlot(step);
    const own = step.cost.status === "OK" && step.cost.unit === "GOLD" ? (step.cost.amount ?? null) : null;
    const before = slot ? lastBySlot.get(slot) : undefined;
    if (slot) lastBySlot.set(slot, own);
    if (step.extraCost !== undefined) return step.extraCost;
    if (own === null) return null;
    if (before === undefined) return own;
    return before === null ? null : own - before;
  });
}

/**
 * The path's total line (api #993, PM 총괄 11-19). KRAKEN and EFFICIENCY now add
 * the steps whose cost is unknown at the end, so totalCost is null on many paths.
 * Then the total is the known gold (knownCostTotal) plus a count of the unknown
 * steps (unknownCostSteps); when every step's cost is unknown there is no gold to
 * show, only the count (never 0G, PM 총괄 11-19). Both fields are optional in the
 * contract (deploy order): without them (an older api) it stays unknown, as before,
 * and a value that cannot be a count or an amount never makes a total up.
 * gold null = no total to show; unknownSteps 0 = no count to show.
 */
export function pathTotal(path: SpecUpPath): { gold: number | null; unknownSteps: number } {
  if (path.totalCost != null) return { gold: path.totalCost, unknownSteps: 0 };
  const known = path.knownCostTotal;
  const unknown = path.unknownCostSteps;
  if (typeof known === "number" && Number.isFinite(known) && known >= 0 && Number.isInteger(unknown) && unknown! > 0)
    return { gold: unknown! >= path.steps.length ? null : known, unknownSteps: unknown! };
  return { gold: null, unknownSteps: 0 };
}

/**
 * The path rules whose step costs pathCostNote describes (api SpecUpGoalService.PATH_RULE_VERSION). v7 (api #1019,
 * level jumps) keeps v6's paidCost and marginal; a 효율 우선 or 점수 효율 step can raise several levels at once, its
 * cost the whole range (rangeCost: refine and arm guard the sum of the stages, an engraving the book cost × levels,
 * a gem its target level's price as before). Accepted before #1019 ships (PM-프론트 11-20 22:53).
 */
export const PATH_COST_RULES: ReadonlySet<string> = new Set(["spec-up-path-v6", "spec-up-path-v7", "spec-up-path-v8"]);
const JUMPS_RULES: ReadonlySet<string> = new Set(["spec-up-path-v7", "spec-up-path-v8"]);
/**
 * v8 fills empty gem slots in the path with the same costs otherwise: an empty slot's gem is a market buy (never
 * bound), so its first fill pays the whole price and a later step on that slot takes that price off.
 */
const FILL_RULE = "spec-up-path-v8";

/**
 * The note under the path on how its step costs were counted, per order (PM 총괄 11-20 P1; api #993,
 * SpecUpGoalService.paidCost / marginal). 효율 우선 and 점수 효율 (KRAKEN) pay each step: a tradeable gem or accessory
 * costs its new price less the price paid in the same slot the step before (never below 0), while a bound gem, a gem
 * for an empty slot, an accessory that cannot be traded and an ability stone cost their whole new price every time.
 * 전투력 우선 (DELTA) adds each step's cost less the same slot's step before for a gem, an ability stone and an
 * accessory (polish) step (marginal, slotCost); accessories are named only when the answer has a polish step.
 * Only an answer on that rule and one of those orders gets the per-step sentence (PM-프론트 #1793 P3): an answer
 * from another rule version or an order the web does not know says only what a step cost means.
 */
export function pathCostNote(path: Pick<SpecUpPath, "sort" | "ruleVersion" | "steps">, removed: readonly string[] = []): string {
  const plain = "비용은 그 단계에서 더 드는 골드예요.";
  if (!PATH_COST_RULES.has(path.ruleVersion)) return plain;
  // 2부 day (WEB_REMOVED_KINDS ABILITY_STONE, walk 2 F3): the stone is not named, as in the lead (pathScopeLead).
  const stone = !removed.includes("ABILITY_STONE");
  // 전투력 우선 raises one level per step on every rule (api #1019 leaves DELTA at +1).
  if (path.sort === "DELTA") {
    const polish = path.steps.some((step) => step.kind === "POLISH");
    return `비용은 그 단계에서 더 드는 골드이고, ${topic(["보석", stone && "어빌리티 스톤", polish && "장신구"])} 같은 칸의 앞 단계 비용을 빼고 셌어요.`;
  }
  if (path.sort === "EFFICIENCY" || path.sort === "KRAKEN") {
    const jumps = JUMPS_RULES.has(path.ruleVersion) ? " 한 단계에 여러 레벨을 올리면 그 레벨까지 드는 비용을 한 번에 셌어요." : "";
    if (path.ruleVersion === FILL_RULE)
      return `${plain} 거래할 수 있는 보석·장신구는 같은 칸의 앞 단계 값을 빼고, ${topic(["귀속 보석", "거래할 수 없는 장신구", stone && "어빌리티 스톤"])} 단계마다 새 값을 다 셌어요. 빈 칸에 처음 넣는 보석은 새 값을 다 세고, 그 칸의 다음 단계부터는 앞 단계 값을 뺐어요.${jumps}`;
    return `${plain} 거래할 수 있는 보석·장신구는 같은 칸의 앞 단계 값을 빼고, ${topic(["귀속 보석", "빈 칸 보석", "거래할 수 없는 장신구", stone && "어빌리티 스톤"])} 단계마다 새 값을 다 셌어요.${jumps}`;
  }
  return plain;
}

/** 'A·B·C' with the topic particle its last word takes: 은 after a final consonant (스톤은), 는 after a vowel (장신구는). */
function topic(names: readonly (string | false)[]): string {
  const list = names.filter((name): name is string => !!name).join("·");
  const code = list.charCodeAt(list.length - 1) - 0xac00;
  return `${list}${code >= 0 && code < 11172 && code % 28 !== 0 ? "은" : "는"}`;
}

/**
 * Why combat power stops, by the api's code (api #1029): words the web vouches for; another code gets none. A Map, so a
 * code that names an Object.prototype member ('__proto__', 'toString') is just an unknown code (codex #1835 P3).
 */
const CP_STOP_REASONS: ReadonlyMap<string, string> = new Map([
  ["ARMOR_REFINE_CP_UNCONFIRMED", "방어구·팔 보호구 재련은 전투력 계산식을 아직 확인하고 있어요. 점수와 비용은 그대로 셌어요."],
  // api #1036 with the armour gate on: the dealer's official and equipment-built CP differ by more than 0.10%; the path
  // stops as for UNCONFIRMED (every step from the stop on, 백엔드 11-21), the simulator's facts in the path's words.
  [
    "ARMOR_CP_RESIDUAL_HIGH",
    "장비로 계산한 전투력이 공식 전투력과 맞지 않아 방어구 재련 · 상급 재련 · 완갑의 전투력은 셀 수 없어요. 점수와 비용은 그대로 셌어요.",
  ],
]);

/**
 * The note on where a path stops giving combat power (api #1029, 백엔드 11-21): a dealer's 점수 효율 path takes armor
 * refine and arm guard steps by score, and from the first of them on (combatPowerStopOrder) the api leaves the steps'
 * combat power out (null; a step's detail and the simulator show '—') while score and cost stay. null when the answer
 * has no stop (null, absent: an api before #1029) or names a step the path does not have.
 */
export function pathCpStopNote(
  path: Pick<SpecUpPath, "steps" | "combatPowerStopOrder" | "combatPowerStopReasonCode">,
): string | null {
  const order = path.combatPowerStopOrder;
  if (order == null || !Number.isInteger(order) || order < 1 || order > path.steps.length) return null;
  const where = order === 1 ? "이 순서는 첫 단계부터 전투력을 계산하지 않았어요." : `${order}단계부터는 전투력을 계산하지 않았어요.`;
  const why = CP_STOP_REASONS.get(path.combatPowerStopReasonCode ?? "");
  return why ? `${where} ${why}` : where;
}

/**
 * Kinds every path takes, in the lead's order, with the WEB_REMOVED_KINDS name that takes each out (2부 day: the update
 * removes 상급 재련 · 품질 · 어빌리티 스톤, and the api leaves those steps out by the same names; 재련 · 각인 · 완갑 only if
 * the update note removes them, PM 총괄 12-04).
 */
const LEAD_KINDS = [
  { name: "보석", removedBy: null },
  { name: "재련", removedBy: "EQUIPMENT_REFINE" },
  { name: "상급 재련", removedBy: "EQUIPMENT_ADVANCED_REFINE" },
  { name: "품질", removedBy: "EQUIPMENT_QUALITY" },
  { name: "각인", removedBy: "ENGRAVING_LEVEL" },
  { name: "완갑", removedBy: "ARM_GUARD" },
  { name: "어빌리티 스톤", removedBy: "ABILITY_STONE" },
] as const;

/**
 * The lead line above the answer (it shows before any answer): the kinds every path takes, built from what is still
 * offered, so a 2부 day names none it removed (F2, PM 총괄 12-02). Nothing removed: '보석·재련·상급 재련·품질·각인·완갑·어빌리티
 * 스톤 단계를 다뤄요.' as before.
 */
export function pathScopeLead(removed: readonly string[] = []): string {
  const kinds = LEAD_KINDS.filter((kind) => kind.removedBy == null || !removed.includes(kind.removedBy));
  return `${kinds.map((kind) => kind.name).join("·")} 단계를 다뤄요.`;
}
/** The lead with nothing removed (today's sentence). */
export const PATH_SCOPE_LEAD = pathScopeLead();

/** The two switch-gated kinds: the answer's field, the step kind that shows one in the path, and its name. */
const SCOPE_KINDS = [
  { field: "polishStepsConsidered", step: "POLISH", name: "장신구 연마" },
  { field: "karmaStepsConsidered", step: "KARMA_LEVEL", name: "깨달음 카르마" },
] as const;

/**
 * What this answer says about 장신구 연마 and 깨달음 카르마 steps (PM 총괄 11-21 05:42). Each joins the path only behind its
 * own api switch (spec-up.polish-path.enabled, api #951; spec-up.karma-cp.enabled, api #1004), both off on production,
 * and the answer says whether it was on (polishStepsConsidered / karmaStepsConsidered, api #1038, optional in the
 * contract until the api ships; for karma the role must take it).
 * Per kind: (c) on and a step of it in the answer → covered; (b) on and none in the answer (karma already at 30, none
 * worth it) → nothing; (a) off, which is anything but true, a missing field (an api before them) included → '… 단계는
 * 아직 추천 순서에 넣지 않아요.' naming only the kinds that are off, with no reason (both are switch-gated now, so the old
 * reasons no longer hold). null when there is nothing to say (no element on screen).
 * `removed` (WEB_REMOVED_KINDS, 2부 day): a kind the update removes is not named either way (the game no longer has it,
 * so 'not yet' would promise it; F2, PM 총괄 12-02).
 */
export function pathScopeNote(
  path: Pick<SpecUpPath, "steps" | "polishStepsConsidered" | "karmaStepsConsidered">,
  removed: readonly string[] = [],
): string | null {
  const on = (kind: (typeof SCOPE_KINDS)[number]) => path[kind.field] === true;
  const kinds = SCOPE_KINDS.filter((kind) => !removed.includes(kind.step));
  const covered = kinds.filter((kind) => on(kind) && path.steps.some((step) => step.kind === kind.step));
  // 깨달음 카르마 first in the 'not yet' sentence, as PM 총괄 worded it.
  const off = kinds.filter((kind) => !on(kind)).reverse();
  const parts = [
    covered.length > 0 ? `이 순서는 ${covered.map((kind) => kind.name).join("·")} 단계도 다뤄요.` : null,
    off.length > 0 ? `${off.map((kind) => kind.name).join(" · ")} 단계는 아직 추천 순서에 넣지 않아요.` : null,
  ].filter((part) => part !== null);
  return parts.length > 0 ? parts.join(" ") : null;
}
