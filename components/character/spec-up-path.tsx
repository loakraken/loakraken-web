"use client";
// 추천 순서 (api #794): the first chip of the spec-up list (사용자 결정 layout A,
// 11-02; it was its own section under the list). The backend picks the best
// next step, applies it, measures again, up to 30 steps. Its rows are the
// list's rows — item image, the target opening its detail — one row per step in
// its order (user 11-08: no folding of a target's later steps), with the
// running 전투력 and 골드 under each figure. Asked for while this chip is chosen: each answer is up to a
// thousand simulator runs on the backend (10-minute cache there).
import { useContext, useMemo, useState } from "react";
import Link from "next/link";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { RATE_LIMITED, rateLimitCopy, retryLabel } from "@/lib/api/rate-limit";
import { useRateLimit } from "@/lib/api/use-rate-limit";
import { positionOf } from "@/lib/character/detail";
import type { Character } from "@/lib/character/model";
import { SpecUpQueryError, fetchSpecUpPath, seatRetry, seatRetryDelay } from "@/lib/spec-up/client";
import { coreSwapSteps, simulatorLeftOut, simulatorPath, stepKindLabel } from "@/lib/spec-up/goal";
import {
  EXPECTED_STEPS_NOTE,
  PATH_FIRST_ROWS,
  PATH_KRAKEN_SORT,
  PATH_SORTS,
  extraCosts,
  firstExpectedStep,
  isExpectedStep,
  isPathSort,
  pathCostNote,
  pathCpStopNote,
  pathFigures,
  pathScopeLead,
  pathScopeNote,
  pathTotal,
  stepCandidate,
  stepAfterText,
  stepFigures,
  stepGainText,
  type PathSort,
  type SpecUpPath as Path,
} from "@/lib/spec-up/path";
import { gearTypeOf, koreanGold, notCachedText, tryPathParam } from "@/lib/spec-up/model";
import detail from "./detail.module.css";
import { signedTwo } from "@/lib/spec-up/format";
import styles from "./spec-up-path.module.css";
import { SpecUpRowDetail } from "./spec-up-detail";
import { SpecUpExpired, useMarkExpired } from "./spec-up-expired";
import { ArmorSimEnabled, KarmaSimEnabled, SimulatorEnabled } from "./tabs";
import { SimRemovedKinds } from "@/components/tools/sim-removed";
import { freeParam, knownFree, type FreeCurrency } from "@/lib/spec-up/free-currencies";

const BUSY = "SPEC_UP_BUSY";

const two = (value: number) =>
  value.toLocaleString("ko-KR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/**
 * One step's extra gold: 0 or less (a gem whose next level sells for less) adds nothing.
 * Unknown reads '비용 모름', the word the total line counts (api #993, PM 총괄 11-19).
 */
const stepGold = (amount: number | null) =>
  amount === null ? "비용 모름" : amount <= 0 ? "추가 비용 없음" : `+${koreanGold(amount)}G`;

function failureText(code: string, limit?: "client") {
  switch (code) {
    case "CHARACTER_NOT_CACHED":
      return notCachedText("다시 계산을 눌러");
    case "SPEC_UP_DISABLED":
      return "추천 순서는 아직 열리지 않았어요.";
    case BUSY:
      return "추천 순서를 찾는 요청이 몰려 지금은 계산하지 못했어요. 잠시 뒤 다시 눌러 주세요.";
    case RATE_LIMITED:
      return `${rateLimitCopy({ limit }).title}. ${rateLimitCopy({ limit }).text}`;
    default:
      return "추천 순서를 계산하지 못했어요. 잠시 뒤 다시 시도해 주세요.";
  }
}

/** The table head, the same for the answer and its skeleton (same column widths). */
/** Column names; a KRAKEN answer is told in its score (api #967), as the list's KRAKEN view. */
function Head({ name = "전투력", perGold = "1만G당 전투력" }: { name?: string; perGold?: string }) {
  return (
    <thead>
      <tr>
        <th scope="col">순서</th>
        <th scope="col">종류</th>
        <th scope="col">대상</th>
        <th scope="col">전 → 후</th>
        <th scope="col">{name === "전투력" ? "전투력 증가" : name}</th>
        <th scope="col">추가 비용</th>
        <th scope="col">{perGold}</th>
      </tr>
    </thead>
  );
}

/**
 * Rows at the answer's own height while it is worked out (QA 11-01 P3: at 320
 * on a cold cache the list came ~5 s later and pushed everything below, CLS
 * 0.293). Same cells and sub-lines as a real row, so a phone card is as tall.
 */
function Skeleton() {
  return (
    <div className={detail.tableWrap} aria-hidden="true">
      <table className={`${detail.table} ${detail.specUpTable} ${styles.skeleton}`}>
        <Head />
        <tbody>
          {Array.from({ length: PATH_FIRST_ROWS }, (_, i) => (
            <tr key={i}>
              <td data-cell="rank">{i + 1}</td>
              <td data-cell="kind">
                <i />
              </td>
              <th scope="row" data-cell="target">
                <i />
              </th>
              <td data-cell="change">
                <i />
              </td>
              <td data-cell="gain" data-label="전투력" data-figure="">
                <i />
                <small className={detail.specUpCostTime}>
                  <i />
                </small>
              </td>
              <td data-cell="cost" data-label="추가 비용" data-figure="">
                <i />
                <small className={detail.specUpCostTime}>
                  <i />
                </small>
              </td>
              <td data-cell="eff" data-label="1만G당" data-figure="">
                <i />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** A path answer with the 재화 가치 it was asked with (its steps' details ask with the same, #2033). */
async function fetchPathWithFree(
  name: string,
  sort: PathSort,
  signal: AbortSignal,
  free: readonly string[],
): Promise<Awaited<ReturnType<typeof fetchSpecUpPath>> & { free: FreeCurrency[] }> {
  const envelope = await fetchSpecUpPath(name, sort, signal, free);
  return { ...envelope, free: knownFree(free) };
}

export function SpecUpPathList({ data, sort, free = [] }: { data: Character; sort: PathSort; free?: readonly string[] }) {
  const name = data.characterName;
  const path = useQuery({
    // 재화 가치 (api #1162): the list's choice; another choice is another answer.
    queryKey: ["spec-up-path", name, data.fetchedAt, sort, freeParam(free)],
    // The answer keeps the choice it was counted with, so its steps' details ask with that same choice, also while
    // a new choice's answer loads and this one stays on screen (keepPreviousData below).
    queryFn: ({ signal }) => fetchPathWithFree(name, sort, signal, free),
    // Same snapshot, prices and rule: the backend caches the answer for 10 minutes.
    staleTime: 600_000,
    // Another rule keeps the shown order until the new one arrives (A7).
    placeholderData: keepPreviousData,
    // Another rule while the last one is still computing: this client's seat is taken (api #989), asked again.
    retry: seatRetry,
    retryDelay: seatRetryDelay,
    refetchOnWindowFocus: false,
    // PM 총괄 11-02: asked only while this chip is shown, one at a time (the query
    // dedupes), and not again within the backend's cache window.
    refetchOnReconnect: false,
  });
  const limit = useRateLimit(path.error, [BUSY]);
  useMarkExpired(path.error);
  const { expired } = useContext(SpecUpExpired);
  // WEB_REMOVED_KINDS (2부 day): the lead and the answer's scope note name no kind the update removes (F2).
  const removed = useContext(SimRemovedKinds);
  const failure = path.error instanceof SpecUpQueryError ? path.error.info : path.error ? { code: "ERROR" } : null;
  const busy = path.isFetching || limit.seconds > 0;
  const answer = path.data?.data;
  // Nothing of the page sits under this area but the footer (목표 전투력 is
  // above it since 11-03, PM 총괄 B): the answer takes its own height, no floor.
  return (
    <section className={styles.result} aria-label="추천 순서" aria-busy={path.isFetching || undefined}>
      <p className={styles.lead}>
        가장 좋은 한 단계를 올리고, 올린 상태에서 다시 재어 다음 단계를 고른 순서예요.
      </p>
      {/* The kinds every path takes (PM 총괄 11-01). 장신구 연마 and 깨달음 카르마 depend on api switches, so the answer's own
          note says whether this one takes them (pathScopeNote, PM 총괄 11-21). */}
      <p className={styles.lead}>{pathScopeLead(removed)}</p>
      {failure && !path.isFetching ? (
        <div className={detail.specUpFailure} role="alert">
          <p>{failureText(failure.code, "limit" in failure ? failure.limit : undefined)}</p>
          <button
            type="button"
            aria-disabled={busy || undefined}
            onClick={() => !busy && void path.refetch()}
          >
            {retryLabel(limit.seconds, "다시 계산")}
          </button>
        </div>
      ) : answer ? (
        <PathAnswer data={data} path={answer} free={path.data?.free ?? NO_FREE} stale={path.isPlaceholderData || expired} />
      ) : (
        <>
          <p className={styles.summary} role="status">
            추천 순서를 계산하고 있어요…
          </p>
          <Skeleton />
        </>
      )}
    </section>
  );
}

const NO_FREE: readonly FreeCurrency[] = [];

function PathAnswer({
  data,
  path,
  free,
  stale,
}: {
  data: Character;
  path: Path;
  /** The 재화 가치 this answer was counted with (api #1162): its steps' details ask with it, so their cost matches. */
  free: readonly FreeCurrency[];
  stale: boolean;
}) {
  const name = data.characterName;
  const [all, setAll] = useState(false);
  const steps = path.steps;
  const supporter = positionOf(data) === "SUPPORT";
  // A KRAKEN answer is told in its score; on a supporter's the combat power is null (api #967).
  const figures = pathFigures(path, supporter);
  const { start, final } = figures;
  const total = pathTotal(path);
  const cpStop = pathCpStopNote(path);
  // From the first core step on, the values after a step and the final figure include an expected value.
  const expectedFrom = firstExpectedStep(steps);
  const removed = useContext(SimRemovedKinds);
  const scope = pathScopeNote(path, removed);
  // A removed kind's step (WEB_REMOVED_KINDS) is left out of the simulator link (PM-프론트 #2321).
  const sim = simulatorPath(steps, gearTypeOf(data), useContext(KarmaSimEnabled), useContext(ArmorSimEnabled), removed);
  const simulator = useContext(SimulatorEnabled);
  // One list row per step, numbered by its order (user 11-08): a target's later
  // steps keep their own place instead of folding under the first one.
  const rows = useMemo(() => {
    const extras = extraCosts(steps);
    return steps.map((step, i) => ({ step, extra: extras[i], candidate: stepCandidate(step), prev: i > 0 ? steps[i - 1] : null }));
  }, [steps]);
  const shown = all ? rows : rows.slice(0, PATH_FIRST_ROWS);
  // The answer a row's step detail is asked from: its rule and its character and price times (api #1208).
  const stepSource = isPathSort(path.sort) ? { sort: path.sort, fetchedAt: path.fetchedAt ?? null, pricesAt: path.pricesAt ?? null } : null;

  // Supporters, unjudged roles, no official combat power: no steps and the guide's reason.
  // No step but unpriced ones (QA 11-01 P3): the backend's "all picked" sentence read as
  // if the list were done, so the screen says why it is empty instead.
  if (steps.length === 0 || start == null || final == null)
    return (
      <>
        <p className={styles.summary}>
          {steps.length === 0 && path.unpriced.length > 0
            ? `올릴 수 있는 항목 ${path.unpriced.length}개 모두 시세를 몰라 순서를 만들 수 없어요. 시세가 모이면 다시 계산해 주세요.`
            : (path.stopReason ?? "올릴 수 있는 단계를 찾지 못했어요.")}
        </p>
        <Unpriced items={path.unpriced} scored={figures.scored} />
      </>
    );

  return (
    <div data-stale={stale || undefined} className={styles.answer}>
      <p className={styles.summary}>
        <b>{steps.length}단계</b>를 차례로 올리면 {figures.name} {two(start)} → <b>{two(final)}</b>(+{two(final - start)})
        {expectedFrom >= 0 && " 기대값 포함"}
        {" · "}
        합계 <b>{total.gold != null ? `${koreanGold(total.gold)}G` : "미정"}</b>
        {/* api #993: the known gold plus the steps with no cost, or only their count when no step has a cost
            (PM 총괄 11-19); an older api's null total keeps the old words. */}
        {total.unknownSteps > 0 ? (
          <span className={styles.unknownSteps}>
            {total.gold != null ? ` + 비용 모름 ${total.unknownSteps}단계` : ` (비용 모름 ${total.unknownSteps}단계)`}
          </span>
        ) : (
          total.gold == null && "(비용을 모르는 단계가 있어요)"
        )}
      </p>
      <p className={styles.note}>
        {/* Codes the screen words itself; any other (NO_CANDIDATE, a new one) reads the backend's sentence. */}
        {path.stopReasonCode === "STEP_LIMIT"
          ? `앞에서부터 ${path.limit}단계까지 보여 드려요.`
          : path.stopReasonCode === "TIME_LIMIT"
            ? "계산 시간이 다 되어 여기까지 골랐어요."
            : path.stopReason}
      </p>
      {/* The order's rule in words (PM 총괄 · PM-프론트 #1734 P2): per 100,000 gold, not the raw gain. */}
      {figures.scored && <p className={styles.note}>{PATH_KRAKEN_SORT.describe}</p>}
      <div className={detail.tableWrap}>
        <table className={`${detail.table} ${detail.specUpTable}`}>
          <caption className={detail.sr}>
            추천 순서, {figures.scored ? figures.name : (PATH_SORTS.find((s) => s.id === path.sort)?.label ?? "")} 기준
          </caption>
          <Head name={figures.name} perGold={figures.perGold} />
          <tbody>
            {shown.map(({ step, extra, candidate: c, prev }, i) => {
              const f = stepFigures(step, figures.scored);
              return (
                <tr key={c.id}>
                  <td data-cell="rank">{step.order}</td>
                  <td data-cell="kind">{stepKindLabel(c.kind)}</td>
                  <th scope="row" data-cell="target">
                    {/* The target opens this step's own detail (시세·재료·전후 능력치), counted after the earlier
                        steps with this answer's own rule and 재화 가치 (api #1208). */}
                    <SpecUpRowDetail
                      characterName={name}
                      fetchedAt={data.fetchedAt}
                      candidate={c}
                      free={free}
                      step={stepSource ? { ...stepSource, order: step.order } : undefined}
                      // api #1222: null except on a KRAKEN step that fills or raises an empty gem slot (absent before it).
                      krakenScoreNote={step.krakenScoreNote ?? null}
                      // The score before this step is the api's own value, never after − gain (each is rounded from
                      // its own unrounded value, PM-프론트 #2172 P2): the step before's after, or the path's start.
                      score={figures.scored ? { name: figures.name, ...f, before: prev ? (prev.krakenScoreAfter ?? null) : start } : null}
                      // The card marks its gain and its before → after as this row does (code review P2 on #2509).
                      expected={{ gain: isExpectedStep(step), after: expectedFrom >= 0 && i >= expectedFrom }}
                    />
                    {/* Which gem swap a core step's cost and gain assume (coreGemSwap.label, the api's own sentence), as
                        on the list row. Drawn with the row, so nothing moves. */}
                    {c.coreGemSwap?.label?.trim() && <small className={detail.specUpRowNote}>{c.coreGemSwap.label.trim()}</small>}
                  </th>
                  <td data-cell="change">
                    {c.from} → {c.to}
                  </td>
                  <td data-cell="gain" data-label={figures.name} className={detail.specUpGain} data-figure="">
                    {/* A core step's gain is an expected value (deltaKind), said on the number; from that step on the
                        value after it includes one (the core-path note). '—' never carries the word. */}
                    {stepGainText(f.gain, isExpectedStep(step), signedTwo)}
                    {f.after != null && (
                      <small className={detail.specUpCostTime}>{stepAfterText(f.after, expectedFrom >= 0 && i >= expectedFrom, two)}</small>
                    )}
                  </td>
                  <td data-cell="cost" data-label="추가 비용" data-figure="">
                    {stepGold(extra)}
                    {step.cumulativeCost != null && <small className={detail.specUpCostTime}>누적 {koreanGold(step.cumulativeCost)}G</small>}
                  </td>
                  <td data-cell="eff" data-label={figures.scored ? "10만G당" : "1만G당"} data-figure="">
                    {f.perGold == null ? "—" : two(f.perGold)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {rows.length > PATH_FIRST_ROWS && (
        <button type="button" className={styles.more} aria-expanded={all} onClick={() => setAll(!all)}>
          {all ? `앞 ${PATH_FIRST_ROWS}줄만 보기` : `${rows.length}줄 모두 보기`}
        </button>
      )}
      {/* Only where the simulator tab exists (COMBAT_POWER_SIM): with it off the
          link opened a hidden tab and fell back to 전투 (v0.3.4, #1216). */}
      {/* The simulator is combat power: not for a supporter (as the list). */}
      {simulator && !supporter && (
        <p className={styles.note}>
          {sim.changes.length > 0 ? (
            <Link
              href={`/character/${encodeURIComponent(name)}?${new URLSearchParams({ tab: "simulator", try: tryPathParam(sim.changes) })}`}
              scroll={false}
              className="hit-44"
            >
              이 순서를 시뮬레이터에서 열기
            </Link>
          ) : (
            sim.skipped > 0 && <span>이 순서의 단계는 시뮬레이터에서 아직 바꿀 수 없어요.</span>
          )}
          {simulatorLeftOut(sim, coreSwapSteps(steps))}
        </p>
      )}
      <p className={styles.note}>
        {/* How the costs were counted depends on the order (api #993, PM 총괄 11-20 P1): see pathCostNote. */}
        {`${figures.scored ? `${figures.name}는` : "전투력은"} 앞 단계를 모두 올린 상태에서 다시 계산한 값이에요. ${pathCostNote(path, removed)}`}
      </p>
      {/* An answer with a core step: its gain is expected, and so is every value from it on (the core-path note). */}
      {expectedFrom >= 0 && <p className={styles.note}>{EXPECTED_STEPS_NOTE}</p>}
      {/* Whether this answer takes 장신구 연마 · 깨달음 카르마 steps (api switches, both off on production). */}
      {scope && <p className={styles.note}>{scope}</p>}
      {/* Where combat power stops (api #1029): armor refine and arm guard steps in a dealer's 점수 효율 path. */}
      {cpStop && <p className={styles.note}>{cpStop}</p>}
      <Unpriced items={path.unpriced} scored={figures.scored} />
    </div>
  );
}

/** An excluded item has only its combat power (api #967): a KRAKEN answer, told in its score, leaves it out. */
function Unpriced({ items, scored }: { items: Path["unpriced"]; scored: boolean }) {
  if (items.length === 0) return null;
  return (
    <details className={styles.unpriced}>
      <summary>시세를 몰라 순서에서 뺀 항목 {items.length}개</summary>
      <ul>
        {items.map((item) => (
          <li key={item.candidateId}>
            <span>
              {item.target} ({item.from} → {item.to})
            </span>
            {!scored && <span className={styles.delta}>지금 기준 +{two(item.deltaCombatPower)}</span>}
          </li>
        ))}
      </ul>
    </details>
  );
}
