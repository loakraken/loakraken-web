"use client";
// 스펙업 목표 (checklist L31, api #455): type a target combat power, get the
// backend's path — spec-up steps in efficiency order, the same item possibly
// several steps up — until the target. Every combat power on it is the
// simulator's; the screen only formats the answer (lib/spec-up/goal.ts).
import { useContext, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { TabLink } from "./tab-link";
import { keepPreviousData, useIsFetching, useQuery } from "@tanstack/react-query";
import { RATE_LIMITED, failureOf, rateLimitCopy, retryLabel } from "@/lib/api/rate-limit";
import { useRateLimit } from "@/lib/api/use-rate-limit";
import type { Character } from "@/lib/character/model";
import { SpecUpQueryError, fetchSpecUpGoal, seatRetry, seatRetryDelay } from "@/lib/spec-up/client";
import {
  PATH_STOPS,
  parseTarget,
  coreSwapSteps,
  simulatorLeftOut,
  simulatorPath,
  stepCost,
  stepKindLabel,
  targetError,
  type Goal,
} from "@/lib/spec-up/goal";
import { EXPECTED_STEPS_NOTE, firstExpectedStep, isExpectedStep, stepCandidate } from "@/lib/spec-up/path";
import { gearTypeOf, koreanGold, notCachedText, tryPathParam, type GearType } from "@/lib/spec-up/model";
import { SpecUpRowDetail } from "./spec-up-detail";
import { SpecUpExpired, useMarkExpired } from "./spec-up-expired";
import styles from "./spec-up-goal.module.css";
import { ArmorSimEnabled, KarmaSimEnabled, SimulatorEnabled } from "./tabs";
import { SimRemovedKinds } from "@/components/tools/sim-removed";
import { freeParam } from "@/lib/spec-up/free-currencies";

const two = (value: number) =>
  value.toLocaleString("ko-KR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const BUSY = "SPEC_UP_BUSY";

function failureText(code: string | null, limit?: "client") {
  switch (code) {
    case "CHARACTER_NOT_CACHED":
      return notCachedText("다시 찾아");
    case "SPEC_UP_GOAL_OUT_OF_RANGE":
      return "목표는 지금 전투력의 2배까지 넣을 수 있어요.";
    case "SPEC_UP_DISABLED":
      return "스펙업 목표는 아직 열리지 않았어요.";
    case BUSY:
      return "경로를 찾는 요청이 몰려 지금은 계산하지 못했어요. 잠시 뒤 다시 눌러 주세요.";
    case RATE_LIMITED:
      return `${rateLimitCopy({ limit }).title}. ${rateLimitCopy({ limit }).text}`;
    default:
      return "경로를 계산하지 못했어요. 잠시 뒤 다시 시도해 주세요.";
  }
}

export function SpecUpGoal({ data, free = [] }: { data: Character; free?: readonly string[] }) {
  const name = data.characterName;
  const inputId = useId();
  const [text, setText] = useState("");
  const [asked, setAsked] = useState<number | null>(null);
  const current = data.combatPower ?? null;
  const freeKey = freeParam(free);
  // How many steps the held room shows (folded): measured before paint, one step fewer until the answer fits
  // (its '단계 모두 보기' line counted), so it is never drawn cut or taller than the room. Per answer and width.
  // Declared before the query: an expanded list is not read again by the minute refresh (below).
  const [expanded, setExpanded] = useState(false);

  const goal = useQuery({
    // 재화 가치 (api #1162): the list's choice; another choice is another answer.
    queryKey: ["spec-up-goal", name, data.fetchedAt, asked, freeKey],
    queryFn: ({ signal }) => fetchSpecUpGoal(name, asked!, signal, free),
    enabled: asked !== null,
    // Costs follow the cached prices, as the list's (Wave B #3): read again every minute while the tab is visible,
    // after a rate limit's retryAt, and not again after another failure — the path shown stays meanwhile.
    staleTime: 60_000,
    placeholderData: keepPreviousData,
    // A new target while the last one is still computing: this client's seat is taken (api #989), asked again.
    retry: seatRetry,
    retryDelay: seatRetryDelay,
    refetchOnWindowFocus: false,
    refetchInterval: (q) => {
      // The list the user opened ('단계 모두 보기') has no held room: a new answer with other steps would resize it under
      // the reader (PM-프론트 P3 on #2251). Read again once it is folded.
      if (expanded) return false;
      const retryAt = failureOf(q.state.error)?.retryAt;
      if (retryAt) return Math.max(60_000, retryAt - Date.now());
      return q.state.error ? false : 60_000;
    },
  });
  const simulator = useContext(SimulatorEnabled);
  const limit = useRateLimit(goal.error, [BUSY]);
  useMarkExpired(goal.error);
  const { expired } = useContext(SpecUpExpired);
  const failure = goal.error instanceof SpecUpQueryError ? goal.error.info.code : goal.error ? "ERROR" : null;

  const target = parseTarget(text);
  const error = targetError(target, current);
  const blocked = current == null ? "지금 전투력이 없어 경로를 계산할 수 없어요." : null;
  // The minute refresh reads the same path quietly: no busy button, no "계산하는 중…", no aria-busy. Only a fetch the
  // user started (a new target, the first read, a retry after a failure) shows as one.
  const quietRefresh = goal.isFetching && !!goal.data && !goal.isPlaceholderData && !goal.error;
  const asking = goal.isFetching && !quietRefresh;
  const busy = asking || limit.seconds > 0;
  const blockedId = `${inputId}-blocked`;

  // An action of the user's that will replace the answer folds the grown list on that action's own render, so the new
  // answer, coming later, lands in the held room and moves nothing (PM 총괄 P3 on #2211): another 재화 가치 choice (a
  // chip above), and 갱신 (the only reader of ['character', name]: its fetch starts on the press). A new target folds
  // in onSubmit. A step detail that finds its step gone reads the goal again when its own answer comes, not on an
  // input: folding then would itself move the page, so the list stays as the user opened it.
  const [freeSeen, setFreeSeen] = useState(freeKey);
  if (freeSeen !== freeKey) {
    setFreeSeen(freeKey);
    setExpanded(false);
  }
  // On the press only (the start of the fetch): '단계 모두 보기' tapped while it runs still opens the list.
  const refreshing = useIsFetching({ queryKey: ["character", name] }) > 0;
  const [wasRefreshing, setWasRefreshing] = useState(refreshing);
  if (wasRefreshing !== refreshing) {
    setWasRefreshing(refreshing);
    if (refreshing) setExpanded(false);
  }
  const [fit, setFit] = useState<{ key: string; shown: number } | null>(null);
  const [width, setWidth] = useState(0);
  const layerRef = useRef<HTMLDivElement>(null);
  const answerKey = goal.data ? `${goal.dataUpdatedAt}:${goal.data.data.steps.length}:${width}` : null;
  const shown = !expanded && fit && fit.key === answerKey ? fit.shown : undefined;
  useLayoutEffect(() => {
    const layer = layerRef.current;
    if (!layer || expanded || !answerKey || !goal.data) return;
    const total = goal.data.data.steps.length;
    const now = fit && fit.key === answerKey ? fit.shown : total;
    const overflowing = layer.scrollHeight > layer.clientHeight + 0.5;
    // Nothing left to fold and still taller than the room: the answer takes its own height rather than be cut.
    if (overflowing && now === 0) return setExpanded(true);
    const over = overflowing && now > 0;
    // Sized from the drawn room (the DOM), before paint.
    if (over || !fit || fit.key !== answerKey) setFit({ key: answerKey, shown: over ? now - 1 : now });
  }, [expanded, answerKey, goal.data, fit]);
  // Another width wraps the lines differently: count again.
  useEffect(() => {
    const layer = layerRef.current;
    if (!layer) return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.round(entry.contentRect.width)));
    observer.observe(layer);
    return () => observer.disconnect();
  }, []);

  return (
    <section className={styles.goal} aria-labelledby="spec-up-goal">
      <h3 id="spec-up-goal">목표 전투력</h3>
      <p className={styles.lead}>
        목표를 넣으면 효율이 높은 단계부터 차례로 올려, 목표에 닿을 때까지의 단계를 보여 드려요. 같은 항목을 여러 단계
        올릴 수도 있어요.
      </p>
      <form
        className={styles.form}
        onSubmit={(event) => {
          event.preventDefault();
          if (target === null || error || blocked || busy) return;
          // A new ask folds a grown answer back into its room on the press itself (the user's own input), so the
          // answer arriving later lands in the held room and moves nothing.
          setExpanded(false);
          // The same target after a failed read (a busy 429 once its wait is over, a timeout): ask again.
          // setAsked with the same value would change nothing (codex on api #922).
          if (target === asked && goal.isError) void goal.refetch();
          else setAsked(target);
        }}
      >
        <div className={styles.field}>
          <label htmlFor={inputId}>목표 전투력</label>
          <input
            id={inputId}
            name="goal"
            value={text}
            onChange={(event) => setText(event.target.value)}
            inputMode="decimal"
            autoComplete="off"
            placeholder={current != null ? `예: ${two(Math.ceil(current + 50))}…` : "예: 2,500…"}
            maxLength={13}
            aria-invalid={!!error}
            aria-describedby={`${inputId}-hint`}
          />
          {/* Always one line high, so a message never moves what follows (A7). */}
          <span id={`${inputId}-hint`} className={styles.hint} role={error ? "alert" : undefined}>
            {error ?? (current != null ? `지금 ${two(current)}` : "")}
          </span>
        </div>
        <button
          type="submit"
          aria-disabled={!!blocked || target === null || !!error || busy || undefined}
          aria-describedby={blocked ? blockedId : undefined}
        >
          {asking ? "계산하는 중…" : retryLabel(limit.seconds, "경로 찾기")}
        </button>
      </form>

      {/* The answer's room is held from the first paint (N1, PM 총괄 12-02): the 3-step skeleton, drawn hidden, sets the
          height, and what shows sits over it. An answer shows the steps that fit there and '단계 모두 보기'; only that
          tap grows the room. So neither the press nor a late answer moves the lists below (11-03 placement kept). */}
      <div className={styles.result} data-expanded={expanded || undefined}>
        <div className={styles.reserve} aria-hidden="true">
          <GoalSkeleton simulator={simulator} />
        </div>
        <div ref={layerRef} className={styles.layer} aria-live="polite" aria-busy={asking || undefined}>
          {failure && !asking ? (
            <p className={styles.muted} role="alert">
              {failureText(failure, goal.error instanceof SpecUpQueryError ? goal.error.info.limit : undefined)}
            </p>
          ) : goal.data ? (
            // Another target keeps the last answer, dimmed, until its own arrives (A7).
            <div className={styles.answer} data-stale={goal.isPlaceholderData || expired || undefined}>
              <GoalAnswer
                name={name}
                goal={goal.data.data}
                gearType={gearTypeOf(data)}
                fetchedAt={data.fetchedAt}
                free={free}
                shown={shown}
                onShowAll={() => setExpanded(true)}
              />
            </div>
          ) : asked !== null && goal.isPending ? (
            <GoalSkeleton simulator={simulator} />
          ) : (
            <p id={blockedId} className={styles.muted}>
              {blocked ?? "목표를 넣으면 여기에 단계가 나와요."}
            </p>
          )}
        </div>
      </div>
    </section>
  );
}

/**
 * The first answer's room, shown on the press itself: a three-step answer's
 * lines with stand-in text of a usual length (the same wraps at 320 as at 1280),
 * drawn as still bars, so a late answer fills it instead of pushing the 추천
 * 순서 list down (PM 총괄 11-03; a cold cache answered in ~5 s, QA 11-01).
 */
function GoalSkeleton({ simulator }: { simulator: boolean }) {
  return (
    <div className={styles.skeleton} aria-hidden="true">
      {/* Stand-ins as long as a real three-step answer's longest lines (an unpriced step's cost words, the simulator
          line's skip clause), so a three-step answer fits the held room whole (N1). */}
      <p className={styles.summary}>
        <span>3단계까지 올려도 전투력 00,000.00, 목표까지 0,000.00 남아요 · 기대 비용 미정(비용을 모르는 단계 0개)</span>
      </p>
      {/* A path that stops short of the target says why under its summary: its line is in the room too. */}
      <p className={styles.note}>
        <span>더 올릴 수 있는 후보가 없어요</span>
      </p>
      <ol className={styles.steps}>
        {/* Zero-digit stand-ins as long as real rows, never a real answer's text (the room is always in the page, and a
            wait for an answer's words must not find them here). */}
        {[
          ["보석", "스킬 이름 · 0레벨 겁화", "0레벨 → 0레벨", "000만G"],
          ["보석", "스킬 이름 · 0레벨 겁화", "0레벨 → 00레벨", "0,000만G"],
          ["장비", "+00 장비 이름", "품질 00 → 품질 000", "000만G"],
        ].map(([kind, target, change, cost], i) => (
          <li key={i}>
            <span className={styles.kind}>{kind}</span>
            <span className={styles.target}>{target}</span>
            <span className={styles.change}>{change}</span>
            <span className={styles.cost}>{cost}</span>
          </li>
        ))}
      </ol>
      {simulator && (
        <p className={styles.note}>
          {/* Filler as long as the skip clause, never its words (the room is never read). */}
          <span>이 경로를 시뮬레이터에서 열기 · 0개 단계는 가가가가가에서 가가 가가 가 가가 가가 가가가.</span>
        </p>
      )}
      <p className={styles.note}>
        <span>전투력은 단계를 차례로 시뮬레이터에 넣어 계산한 값이에요. 기대 비용은 단계별 기대 비용의 합이에요.</span>
      </p>
    </div>
  );
}

function GoalAnswer({
  name,
  goal,
  gearType,
  fetchedAt,
  free,
  shown,
  onShowAll,
}: {
  name: string;
  goal: Goal;
  gearType: GearType;
  /** The character's own read time (the card's list-detail fallback keys on it). */
  fetchedAt: string | null | undefined;
  /** The 재화 가치 the goal was counted with: its steps' details ask with it, so their cost matches. */
  free: readonly string[];
  /** Steps shown in the held room (the rest behind '단계 모두 보기'); all when undefined. */
  shown?: number;
  onShowAll: () => void;
}) {
  const steps = goal.steps;
  const visible = shown == null ? steps : steps.slice(0, shown);
  // '단계 모두 보기' goes away on its own tap: focus moves to the first step it showed, never to the page.
  const listRef = useRef<HTMLOListElement>(null);
  const focusFrom = useRef<number | null>(null);
  useEffect(() => {
    const from = focusFrom.current;
    if (from == null || shown != null) return;
    focusFrom.current = null;
    listRef.current?.children[from]?.querySelector<HTMLElement>("button, a")?.focus({ preventScroll: true });
  }, [shown]);
  const known = (PATH_STOPS as readonly string[]).includes(goal.stopReasonCode);
  const final = goal.finalCombatPower;
  // From the first core step on, the combat power after it, the final and the reached line include an expected value.
  const expectedFrom = firstExpectedStep(steps);
  const expected = expectedFrom >= 0;
  const cost = goal.totalCost != null ? `${koreanGold(goal.totalCost)}G` : null;
  const costLine =
    cost ?? (goal.unpricedSteps > 0 ? `미정(비용을 모르는 단계 ${goal.unpricedSteps}개)` : null);
  // A removed kind's step (WEB_REMOVED_KINDS) is left out of the simulator link (PM-프론트 #2321).
  const path = simulatorPath(steps, gearType, useContext(KarmaSimEnabled), useContext(ArmorSimEnabled), useContext(SimRemovedKinds));
  // The simulator tab exists only with COMBAT_POWER_SIM on (#1260).
  const simulator = useContext(SimulatorEnabled);

  if (goal.stopReasonCode === "ALREADY_REACHED")
    return <p className={styles.summary}>이미 목표 전투력({two(goal.targetCombatPower)}) 이상이에요.</p>;
  // Supporters and unjudged roles: 200 with no steps and the guide's reason (api #455).
  if (!known || final == null)
    return <p className={styles.summary}>{goal.stopReason}</p>;

  return (
    <>
      <p className={styles.summary}>
        {goal.reached ? (
          <>
            <b>{steps.length}단계</b>면 전투력 <b>{two(final)}</b>{expected && " 기대값 포함 "}(목표 {two(goal.targetCombatPower)})
          </>
        ) : (
          <>
            {steps.length}단계까지 올려도 전투력 <b>{two(final)}</b>{expected && " 기대값 포함"}, 목표까지{" "}
            <b>{two(goal.targetCombatPower - final)}</b> 남아요
          </>
        )}
        {costLine && (
          <>
            {" "}
            · 기대 비용 <b>{costLine}</b>
          </>
        )}
      </p>
      {!goal.reached && <p className={styles.note}>{goal.stopReason}</p>}
      {steps.length > 0 && (
        <ol ref={listRef} className={styles.steps} aria-label="효율 순으로 고른 경로">
          {visible.map((step, i) => (
            <li key={`${step.order}-${step.candidateId}`}>
              <span className={styles.kind}>{stepKindLabel(step.kind)}</span>
              {/* The target opens this step's own detail, counted after the earlier steps with this goal's target and
                  재화 가치 (api #1218); an api before it opens the candidate as it is now and the card says so. */}
              <span className={styles.target}>
                <SpecUpRowDetail
                  characterName={name}
                  fetchedAt={fetchedAt}
                  candidate={stepCandidate(step)}
                  free={free}
                  inline
                  step={{ goal: true, order: step.order, target: goal.targetCombatPower, fetchedAt: goal.fetchedAt ?? null, pricesAt: goal.pricesAt ?? null }}
                  // The card marks its gain and its before → after as the path does (code review P2 on #2509); visible is a
                  // head of steps, so its index is the step's.
                  expected={{ gain: isExpectedStep(step), after: expected && i >= expectedFrom }}
                />
                {/* A core step: the gem swap its cost and gain assume (coreGemSwap.label) and that the gain is expected. */}
                {isExpectedStep(step) && (
                  <small className={styles.expected}>
                    {[step.coreGemSwap?.label?.trim(), "전투력 증가는 기대값"].filter(Boolean).join(" · ")}
                  </small>
                )}
              </span>
              <span className={styles.change}>
                {step.from} → {step.to}
              </span>
              <span className={styles.cost}>{stepCost(step, koreanGold, goal.ruleVersion)}</span>
            </li>
          ))}
        </ol>
      )}
      {visible.length < steps.length && (
        <button
          type="button"
          className={`${styles.showAll} hit-44`}
          onClick={() => {
            focusFrom.current = visible.length;
            onShowAll();
          }}
        >
          단계 모두 보기
        </button>
      )}
      {simulator && steps.length > 0 && (
        <p className={styles.note}>
          {path.changes.length > 0 ? (
            // In place, like the tab links (web #2551): not a server render, so the character view stays.
            <TabLink tab="simulator" params={{ try: tryPathParam(path.changes) }}>
              이 경로를 시뮬레이터에서 열기
            </TabLink>
          ) : (
            path.skipped > 0 && <span>이 경로의 단계는 시뮬레이터에서 아직 바꿀 수 없어요.</span>
          )}
          {simulatorLeftOut(path, coreSwapSteps(steps))}
        </p>
      )}
      <p className={styles.note}>
        전투력은 단계를 차례로 시뮬레이터에 넣어 계산한 값이에요. 기대 비용은 단계별 기대 비용의 합이에요.
      </p>
      {expected && <p className={styles.note}>{EXPECTED_STEPS_NOTE}</p>}
    </>
  );
}
