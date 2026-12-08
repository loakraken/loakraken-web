// 스펙업 목표 (checklist L31, api #455): the backend walks the spec-up
// candidates in efficiency order — the same item may go up several steps —
// until the target combat power, and every combat power on the path is the
// simulator's (never a sum of single deltas). The web only formats it.
import { isOpen } from "../combat-power/model";
import type { components } from "../api/spec-up-schema";
import { editsFor, isKarmaChange, SPEC_UP_KIND_LABEL, type GearType, type SpecUpChange } from "./model";
import { NO_EDITS } from "../combat-power/model";
import { isRemovedChange, type SimRemovable } from "../combat-power/removed-kinds";

type Schemas = components["schemas"];
export type Goal = Schemas["SpecUpGoalResponse"];
export type GoalStep = Schemas["SpecUpGoalStepResponse"];
export type GoalEnvelope = { code: string; message: string; data: Goal };

/** Step kinds the path may hold; a newer kind reads "기타 단계" (PM-프론트 10-12 20:28). */
const STEP_KIND_LABEL: Record<string, string> = {
  ...SPEC_UP_KIND_LABEL,
  EQUIPMENT_SUCCESSION: "계승",
  // The path names these apart from the list (ADVANCED_REFINE there): without
  // its own label a 상급 재련 step read "기타 단계".
  EQUIPMENT_ADVANCED_REFINE: "상급 재련",
  // 완갑 steps (api #809) and 스톤 steps (api #812, ABILITY_STONE from the list's labels).
  ARM_GUARD: "완갑",
};
export const stepKindLabel = (kind: string) => (Object.hasOwn(STEP_KIND_LABEL, kind) ? STEP_KIND_LABEL[kind] : "기타 단계");

/** Stop codes the screen words itself; any other code shows the backend's stopReason. */
export const PATH_STOPS = ["REACHED", "ALREADY_REACHED", "NO_CANDIDATE", "STEP_LIMIT", "TIME_LIMIT"] as const;

/**
 * The target as typed: "12,360" or "12360.5" → number; null when empty;
 * NaN when not a number with at most two decimals.
 */
export function parseTarget(text: string): number | null {
  const plain = text.replace(/[,\s]/g, "");
  if (!plain) return null;
  return /^\d+(\.\d{1,2})?$/.test(plain) ? Number(plain) : Number.NaN;
}

/**
 * Why a target cannot be asked for, or null when it can. Same rule as the
 * backend's 400s: above 0, at most two decimals, at most twice today's power.
 */
export function targetError(target: number | null, current: number | null): string | null {
  if (target === null) return null;
  if (Number.isNaN(target) || target <= 0) return "숫자만 입력해 주세요(소수 둘째 자리까지).";
  if (current != null && target > current * 2) return "목표는 지금 전투력의 2배까지 넣을 수 있어요.";
  return null;
}

/**
 * Whether an answer's gem steps cost from now to that level (api #592,
 * spec-up-goal-v2): each is max(that level's lowest price − the current gem's,
 * 0), worked out on its own, so an unknown step leaves the others as they are.
 * v2 and every later version (api #894 is v3, a v4 is coming; they change other
 * rules, not this one). Before v2, no version, or a name we cannot read: no.
 */
export function costsFromNow(ruleVersion?: string | null): boolean {
  const match = /^spec-up-goal-v(\d+)$/.exec(ruleVersion ?? "");
  return match != null && Number(match[1]) >= 2;
}

/** "62만G", "지금부터 260만G" (a gem step of a v2+ answer), "추가 비용 없음" (0), "시세 준비 중" or "비용 미확인" for one step. */
export function stepCost(step: GoalStep, gold: (amount: number) => string, ruleVersion?: string | null): string {
  const cost = step.cost;
  const fromNow = costsFromNow(ruleVersion) && step.kind === "GEM_LEVEL" ? "지금부터 " : "";
  if (cost.status === "OK" && cost.amount === 0) return "추가 비용 없음";
  if (cost.status === "OK" && cost.amount != null)
    return cost.unit === "GOLD" ? `${fromNow}${gold(cost.amount)}G` : `${cost.amount} ${cost.unit}`;
  return cost.status === "PENDING" ? "시세 준비 중" : "비용 미확인";
}

/**
 * The path as simulator input (시뮬레이터에서 열기): only the changes the
 * simulator takes today, in order; `skipped` counts the steps left out
 * (PM-프론트 10-12 20:28 — the /simulate proxy refuses kinds it does not know).
 * Refine is open per slot, not per kind: a weapon step goes in, an armour step
 * is skipped (api #884, #1567), told apart by `gearType`. A 깨달음 카르마 step (api #1004) goes in only where the
 * simulator edits the karma level (`karma`, isKarmaSimEnabled): elsewhere it could not show or undo it.
 * Armour 재련 · 상급 재련 steps go in only with the armour CP gate (`armor`, ARMOR_CP_SIM); editsFor decides per slot.
 */
export function simulatorPath(
  steps: GoalStep[],
  gearType?: GearType,
  karma = false,
  armor = false,
  removed: readonly SimRemovable[] = [],
): { changes: SpecUpChange[]; skipped: number } {
  // A kind WEB_REMOVED_KINDS removes (2부 day) is skipped like any kind the simulator does not take (PM-프론트 #2321).
  const takes = (change: SpecUpChange) =>
    !isRemovedChange(change as never, removed) &&
    (isKarmaChange(change)
      ? karma
      : isOpen(change.kind as never) || change.kind === "EQUIPMENT_REFINE" || change.kind === "EQUIPMENT_ADVANCED_REFINE") &&
    editsFor(change, NO_EDITS, gearType, armor) != null;
  const changes: SpecUpChange[] = [];
  let skipped = 0;
  for (const step of steps) {
    // A step may change more than one thing (api #812: a stone step sets two
    // engravings, `changes`; `change` is only its first). The whole step goes
    // in or none of it: half a stone would be a stone that does not exist.
    // An 아크 그리드 코어 step (the core-path note) has change null and changes []: its gain is an expected value no
    // simulator change gives, so it is left out and never read, and not counted in `skipped` (coreSwapSteps counts it, as the screen says why).
    const all = (step.changes?.length ? step.changes : step.change ? [step.change] : []) as SpecUpChange[];
    if (all.length === 0) continue;
    if (!all.every(takes)) {
      skipped += 1;
      continue;
    }
    // 연마 steps (api #951) merge per line, the later step winning (PM 총괄 11-15, review P1 #1700): a later
    // step's change for a line replaces that line, in its place (path order kept), and a line the later step
    // does not name keeps the earlier one's. Right whether a step lists every line that differs from the worn
    // accessory plus reset lines back to it (the form #951 sends, PM 총괄 11-15) or only what it changes
    // from the step before. A reset line (the worn option and grade) reads as the worn line in the simulator.
    for (const change of all) {
      const at =
        change.kind === "POLISH"
          ? changes.findIndex((c) => c.kind === "POLISH" && c.index === change.index && c.line === change.line)
          : -1;
      if (at < 0) changes.push(change);
      else changes[at] = change;
    }
  }
  // In path order: the simulator applies them one after another, so a later
  // value for the same slot (보석 9 → 10, the same engraving again) wins.
  return { changes, skipped };
}

/** The 아크 그리드 코어 젬 교체 steps of a path (change null, changes []): simulatorPath leaves them out. */
export const coreSwapSteps = (steps: readonly Pick<GoalStep, "change" | "changes">[]) =>
  steps.filter((step) => !step.changes?.length && !step.change).length;

/**
 * What the simulator link leaves out, after the link (or after the line saying no step goes in): the steps of a kind the
 * simulator does not take yet, and the 아크 그리드 코어 젬 교체 steps, whose gain is an expected value the simulator does not
 * apply (PM 총괄 12-08 on #2509: never called '아직 바꿀 수 없어'). '' when nothing is left out.
 */
export function simulatorLeftOut({ changes, skipped }: { changes: readonly unknown[]; skipped: number }, cores: number) {
  const parts: string[] = [];
  if (changes.length > 0 && skipped > 0) parts.push(`${skipped}개 단계는 시뮬레이터에서 아직 바꿀 수 없어 빼고 열어요.`);
  if (cores > 0)
    parts.push(
      changes.length > 0
        ? `아크 그리드 코어 젬 교체 ${cores}개는 기대값이라 시뮬레이터에 넣지 않고 열어요.`
        : "아크 그리드 코어 젬 교체는 기대값이라 시뮬레이터에 넣지 않아요.",
    );
  const lead = changes.length > 0 || skipped > 0;
  return parts.map((part, i) => (i > 0 || lead ? ` · ${part}` : part)).join("");
}
