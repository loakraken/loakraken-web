"use client";
// 스펙업 후보 줄 상세 (사용자 결정 10-18, 이슈 #887): the row's target opens
// the shared item card — beside the row on a pointer, a bottom sheet on touch —
// with what the candidate costs in detail: the market listing (gems, books),
// the refining materials and gold, and the stats before and after. Read only
// when a row is opened; every number is the backend's, and the material total
// matches the row's cost (the server keeps them equal).

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ItemDetail,
  ItemDetailSection,
  ItemLine,
  ItemStat,
  ItemTooltip,
  ItemTooltipContent,
  ItemTooltipTrigger,
} from "@/components/ui/item-tooltip";
import { itemGrade } from "@/components/character/item-tooltip";
import { rateLimitCopy } from "@/lib/api/rate-limit";
import {
  LIST_BUSY,
  SpecUpQueryError,
  fetchSpecUpDetail,
  fetchSpecUpGoalStep,
  fetchSpecUpPathStep,
  listBusyRetry,
  seatRetry,
  seatRetryDelay,
} from "@/lib/spec-up/client";
import { freeParam } from "@/lib/spec-up/free-currencies";
import { stepGainText, stepSpanText, type PathSort, type StepExpected } from "@/lib/spec-up/path";
import {
  breathLabel,
  materialsTotal,
  refiningLink,
  specUpDetailQuery,
  type DetailStat,
  type SpecUpDetail,
} from "@/lib/spec-up/detail";
import { candidateKindLabel, costPriceNote, gemTarget, koreanGold, notCachedText, polishBasis, type Candidate } from "@/lib/spec-up/model";
import { MINUTE, useClock } from "@/components/home/clock";
import { safeGameImage } from "@/lib/character/model";
import { GameIcon } from "./imagery";
import { useMarkExpired } from "./spec-up-expired";
import { kstTime } from "./parts";
import styles from "./detail.module.css";
import { signedTwo } from "@/lib/spec-up/format";

/** A list row, or a step with no expected value. */
const NOT_EXPECTED: StepExpected = { gain: false, after: false };

/** Prices refresh by the minute, like every market screen. */
const DETAIL_STALE_MS = 60_000;

const two = (value: number) =>
  value.toLocaleString("ko-KR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const gold = (value: number | null | undefined) => (value == null ? "시세 확인 중" : `${koreanGold(Math.round(value))}G`);
const qty = (value: number) => value.toLocaleString("ko-KR", { maximumFractionDigits: 2 });

function statValue(value: DetailStat["before"], unit: string | null) {
  if (value == null) return "—";
  const text = typeof value === "number" ? value.toLocaleString("ko-KR", { maximumFractionDigits: 2 }) : value;
  return unit ? `${text}${unit}` : text;
}

function failureText(error: unknown) {
  const code = error instanceof SpecUpQueryError ? error.info.code : "";
  if (code === "SPEC_UP_CANDIDATE_NOT_FOUND") return "이 후보가 바뀌었어요. 목록을 새로 불러오고 있어요.";
  if (code === "CLIENT_RATE_LIMITED") return rateLimitCopy({ code }).text;
  if (code === "CHARACTER_NOT_CACHED") return notCachedText("열어");
  // api #1146: list builds all taken, even after one more try; a 추천 순서 step: its computing seats (api #1208).
  if (code === LIST_BUSY || code === "SPEC_UP_BUSY") return "계산이 몰려 있어요. 잠시 뒤 다시 열어 주세요.";
  return "상세를 불러오지 못했어요. 잠시 뒤 다시 열어 주세요.";
}

/**
 * A scored (KRAKEN) 추천 순서 step's own figures, from its path row: the score's name and the step's gain, after and per
 * gold, and the score before it as the api gave it (the step before's after, or the path's start). All api values; the
 * web computes none of them.
 */
export type StepScore = { name: string; gain: number | null; before: number | null; after: number | null; perGold: number | null };

function DetailBody({
  detail,
  characterName,
  score,
  expected,
}: {
  detail: SpecUpDetail;
  characterName: string;
  score: StepScore | null;
  expected: StepExpected;
}) {
  const c = detail.candidate;
  const total = materialsTotal(detail);
  const link = refiningLink(characterName, detail.refine);
  const before = detail.combatPowerBefore;
  const after = detail.combatPowerAfter;
  // A gem cost's price time (api #759); a last-known price says so.
  const now = useClock(MINUTE);
  const priceNote = now == null ? null : costPriceNote(c.cost, now);
  const cpKnown = (before != null && after != null) || c.deltaCombatPower != null;
  return (
    <>
      {!cpKnown && score ? (
        // A step with no combat power (a supporter's: the score is its only figure, W-SO 12-01) shows the score the
        // row ranked it by, from the row itself (no other answer to wait for).
        <ItemDetailSection label={score.name}>
          {score.gain != null && score.before != null && score.after != null ? (
            <ItemStat
              label={stepSpanText(score.before, score.after, expected.after, two)}
              value={stepGainText(score.gain, expected.gain, signedTwo)}
              tone="up"
              emphasis
            />
          ) : (
            <ItemStat label={`오르는 ${score.name}`} value={stepGainText(score.gain, expected.gain, signedTwo)} tone="up" emphasis />
          )}
          {score.perGold != null && <ItemStat label="10만 골드당 점수" value={two(score.perGold)} />}
        </ItemDetailSection>
      ) : (
        // A core step's gain is an expected value, and every value from it on includes one (the core-path note): the
        // card says so as its row does, on a shown number only.
        <ItemDetailSection label="전투력">
          {before != null && after != null ? (
            <ItemStat
              label={stepSpanText(before, after, expected.after, two)}
              value={stepGainText(after - before, expected.gain, signedTwo)}
              tone="up"
              emphasis
            />
          ) : (
            <ItemStat label="오르는 전투력" value={stepGainText(c.deltaCombatPower, expected.gain, signedTwo)} tone="up" emphasis />
          )}
        </ItemDetailSection>
      )}
      {detail.stats.length > 0 && (
        <ItemDetailSection label="바뀌는 능력치">
          {detail.stats.map((s) => (
            <ItemStat key={s.name} label={s.name} value={`${statValue(s.before, s.unit)} → ${statValue(s.after, s.unit)}`} />
          ))}
        </ItemDetailSection>
      )}
      {detail.market && detail.market.length > 0 && (
        <ItemDetailSection label="시세">
          {detail.market.map((m) => {
            // SELL: the gem in the slot now, taken off the cost. An answer with
            // sellFeeGold (api #592) takes off its lowest price (the fee is not
            // in the cost); an older one took off the expected sale after the fee.
            const sell = m.role === "SELL";
            const byLowest = sell && m.sellFeeGold !== undefined;
            return (
              <div key={`${m.role}:${m.itemName}`} className={styles.specUpDetailItem}>
                <GameIcon src={m.icon} grade={m.grade} size={28} />
                <ItemStat
                  label={
                    <>
                      {byLowest ? "판매 최저가" : sell ? "판매 기대" : "구매"} · {m.itemName}
                      {m.quantity > 1 && <span className={styles.specUpDetailSub}> ×{m.quantity}</span>}
                    </>
                  }
                  value={
                    <>
                      {byLowest
                        ? `−${gold(m.price)}`
                        : sell
                          ? `−${gold(m.expectedSalePrice)}`
                          : gold(m.price == null ? null : m.price * m.quantity)}
                      {m.listedCount != null && (
                        <small className={styles.specUpDetailSub}> · 매물 {m.listedCount.toLocaleString("ko-KR")}개</small>
                      )}
                    </>
                  }
                />
              </div>
            );
          })}
          {c.cost?.status === "OK" && c.cost.amount != null && <ItemStat label="기대 비용" value={gold(c.cost.amount)} emphasis />}
          {priceNote && (
            <ItemLine tone="muted">
              {priceNote.stale
                ? `${priceNote.text}로 계산했어요. 새 시세를 받지 못해 마지막으로 알던 값이에요.`
                : `${priceNote.text}로 계산했어요.`}
            </ItemLine>
          )}
          {(() => {
            const sold = detail.market.find((m) => m.role === "SELL");
            if (!sold) return null;
            if (sold.sellFeeGold === undefined)
              return <ItemLine tone="muted">판매 기대는 최저가에서 거래소 수수료 5%를 뺀 값이에요.</ItemLine>;
            return sold.sellFeeGold != null && sold.sellFeeGold > 0 ? (
              <ItemLine tone="muted">팔 때 거래소 수수료 {gold(sold.sellFeeGold)}는 기대 비용에 넣지 않았어요.</ItemLine>
            ) : null;
          })()}
        </ItemDetailSection>
      )}
      {detail.refine && (
        <ItemDetailSection label={`재련 +${detail.refine.fromStage} → +${detail.refine.toStage}`}>
          {detail.refine.expectedAttempts != null && (
            <ItemStat label="기대 시도" value={`${qty(detail.refine.expectedAttempts)}회`} />
          )}
          {detail.refine.firstAttemptSuccessRateBp != null && (
            <ItemStat label="첫 시도 성공 확률" value={`${qty(detail.refine.firstAttemptSuccessRateBp / 100)}%`} />
          )}
          {breathLabel(detail.refine.breath) && <ItemStat label="숨결" value={breathLabel(detail.refine.breath)} />}
        </ItemDetailSection>
      )}
      {detail.materials && detail.materials.length > 0 && (
        <ItemDetailSection label="필요 재료 (기대값)">
          {detail.materials.map((m) => (
            <div key={m.itemName} className={styles.specUpDetailItem}>
              <GameIcon src={m.icon} size={28} />
              <ItemStat
                label={
                  <>
                    {m.itemName} <span className={styles.specUpDetailSub}>×{qty(m.quantity)}</span>
                  </>
                }
                value={m.priceStatus === "OK" && m.gold != null ? gold(m.gold) : "시세 확인 중"}
              />
            </div>
          ))}
          {detail.goldFee != null && detail.goldFee > 0 && <ItemStat label="재련 골드" value={gold(detail.goldFee)} />}
          {total != null && <ItemStat label="기대 비용" value={gold(total)} emphasis />}
        </ItemDetailSection>
      )}
      {(detail.pricesAt || link) && (
        <ItemDetailSection>
          {detail.pricesAt && <ItemLine tone="muted">시세 {kstTime(detail.pricesAt)} 기준</ItemLine>}
          {link && (
            <Link href={link} className={`${styles.specUpDetailLink} hit-44`}>
              재련 계획에서 단계별로 보기
            </Link>
          )}
        </ItemDetailSection>
      )}
    </>
  );
}

/** A 추천 순서 row's step: its order and the path answer it came from (sort, character and price times). */
export type PathStepSource = { order: number; sort: PathSort; fetchedAt: string | null; pricesAt: string | null };
/** A 목표 전투력 row's step (api #1218): its order, the goal's target and the goal answer's character and price times. */
export type GoalStepSource = { goal: true; order: number; target: number; fetchedAt: string | null; pricesAt: string | null };

/**
 * The target cell of a candidate row as a button that opens its detail. Opens
 * on a press only (moving across the table must not fetch or pop cards).
 * With `step` (a 추천 순서 row, api #1208, or a 목표 전투력 row, api #1218) it opens that step's own detail, counted after the
 * earlier steps.
 */
export function SpecUpRowDetail({
  characterName,
  fetchedAt,
  candidate,
  cooldownGemsIncluded = null,
  free = [],
  step,
  inline = false,
  krakenScoreNote = null,
  score = null,
  expected = NOT_EXPECTED,
}: {
  characterName: string;
  fetchedAt: string | null | undefined;
  candidate: Candidate;
  /**
   * A KRAKEN 추천 순서 step that fills or raises an empty gem slot: which skill its 크라켄 점수 assumed the gem goes on
   * (api #1222, the api's own sentence, shown as it is). From the path row, so it is in the card from the first frame it
   * opens, before or without the step's detail answer.
   */
  krakenScoreNote?: string | null;
  /** A KRAKEN 추천 순서 step's score figures (its row's): the card shows them where the step has no combat power. */
  score?: StepScore | null;
  /** A 추천 순서 or 목표 경로 step's expected state, from its row (deltaKind): the card marks its figures as the row does. */
  expected?: StepExpected;
  /** The list's applied cooldown-gem choice, sent with the detail (api #588). */
  cooldownGemsIncluded?: boolean | null;
  /** The list's own 재화 가치 (its echo, api #1162), sent with the detail so its cost matches the row's. */
  free?: readonly string[];
  step?: PathStepSource | GoalStepSource;
  /**
   * The target as text in the row's own line (the 목표 전투력 list): no icon or table width, so the row keeps the height its
   * skeleton held; the card still shows the picture.
   */
  inline?: boolean;
}) {
  // Asked to open; the card itself opens once its detail (or an error) is in,
  // so it opens at its final size. Opening first with a one-line "loading"
  // card and growing it moved the phone popover's top edge (PM-프론트 #901 P1).
  const [wanted, setWanted] = useState(false);
  const queryClient = useQueryClient();
  const detail = useQuery({
    queryKey: step
      ? "goal" in step
        ? ["spec-up-goal-step", characterName, step.fetchedAt, step.pricesAt, step.target, step.order, freeParam(free)]
        : ["spec-up-path-step", characterName, step.fetchedAt, step.pricesAt, step.sort, step.order, freeParam(free)]
      : specUpDetailQuery(characterName, fetchedAt, candidate.id, cooldownGemsIncluded, free),
    queryFn: ({ signal }) =>
      step
        ? "goal" in step
          ? fetchSpecUpGoalStep(characterName, step.order, step.target, candidate.id, signal, free)
          : fetchSpecUpPathStep(characterName, step.order, step.sort, candidate.id, signal, free)
        : fetchSpecUpDetail(characterName, candidate.id, signal, cooldownGemsIncluded, free),
    enabled: wanted,
    staleTime: DETAIL_STALE_MS,
    // Busy: a list detail once more after its Retry-After (SPEC_UP_LIST_BUSY); a step, whose expired path is built
    // again, as the path itself (SPEC_UP_BUSY, a few times); then the line below.
    retry: step ? seatRetry : listBusyRetry,
    retryDelay: seatRetryDelay,
  });
  // A step answer counted from another path than the row's (the path was built again: new character or price times,
  // api #1208 copies both from the path answer it used) does not match the row: shown as a changed candidate.
  const answer = detail.data;
  const fallback = !!step && !!answer && "step" in answer && answer.step === false;
  const mismatch =
    !!step &&
    !!answer &&
    !fallback &&
    ((step.fetchedAt != null && answer.data.fetchedAt !== step.fetchedAt) || (answer.data.pricesAt ?? null) !== step.pricesAt);
  const data = mismatch ? undefined : answer?.data;
  useMarkExpired(detail.error);
  const ready = !!data || detail.isError || mismatch;
  const open = wanted && ready;
  // A candidate no longer in the list, or a step no longer on the path: the list (or the path) is read again by
  // itself (PM-프론트 #901 P2), the card says so meanwhile.
  const gone =
    mismatch || (detail.error instanceof SpecUpQueryError && detail.error.info.code === "SPEC_UP_CANDIDATE_NOT_FOUND");
  // Read again once per changed answer (codex P1 on #2117): the deps are primitives (the row's `step` object is new on
  // every render), and the key names the answer that did not match, so a path read again with the same times does
  // not start another read; a later, different answer may.
  // The answer to read again: the list, the path or the goal path (each keyed by its own root).
  const readRoot = step ? ("goal" in step ? "spec-up-goal" : "spec-up-path") : "spec-up";
  const goneKey = gone
    ? mismatch
      ? `mismatch ${answer?.data.fetchedAt} ${answer?.data.pricesAt ?? ""}`
      : `gone ${detail.errorUpdatedAt}`
    : null;
  const readAgain = useRef<string | null>(null);
  useEffect(() => {
    if (goneKey == null || readAgain.current === goneKey) return;
    readAgain.current = goneKey;
    void queryClient.invalidateQueries({ queryKey: [readRoot, characterName] });
  }, [goneKey, readRoot, queryClient, characterName]);
  // A 추천 순서 step may come without its picture (a new engraving, 0 → 1, user
  // 11-08); the card then takes the detail answer's own (사용자 결정 02:2x).
  const icon = safeGameImage(candidate.icon || data?.candidate.icon);
  // A 광휘 gem row names its role (겁화·작열), like the rest of the site.
  const target = gemTarget(candidate.target, candidate.gemType);
  const basis = polishBasis(candidate);
  return (
    <ItemTooltip open={open} onOpenChange={(next) => setWanted(next)}>
      <ItemTooltipTrigger
        openOnHover={false}
        className={inline ? styles.specUpTargetInline : styles.specUpTargetButton}
        aria-busy={(wanted && !ready) || undefined}
        data-loading={(wanted && !ready) || undefined}
      >
        {inline ? (
          target
        ) : (
          <span className={styles.specUpTarget}>
            <GameIcon src={candidate.icon} grade={candidate.grade} size={28} />
            <span>{target}</span>
          </span>
        )}
      </ItemTooltipTrigger>
      <ItemTooltipContent aria-label={`${target} 상세`}>
        <ItemDetail
          grade={itemGrade(candidate.grade)}
          title={target}
          icon={
            icon ? (
              // eslint-disable-next-line @next/next/no-img-element -- official CDN icon at a fixed size
              <img src={icon} alt="" width={56} height={56} referrerPolicy="no-referrer" />
            ) : undefined
          }
          lines={[`${candidateKindLabel(candidate)} · ${candidate.from ?? "—"} → ${candidate.to ?? "—"}`]}
        >
          {/* What a 연마 row's combat power assumes (shown only with a ΔCP). */}
          {basis && <ItemLine tone="muted">{basis}</ItemLine>}
          {/* What a KRAKEN step's score assumed for its gem (api #1222): wraps in the card, never cut. */}
          {krakenScoreNote?.trim() && <ItemLine tone="muted">{krakenScoreNote.trim()}</ItemLine>}
          {/* An api before #1208: the candidate as it is now, and the card says so. */}
          {data && fallback && <ItemLine tone="muted">앞 단계를 올리기 전, 지금 장비 기준이에요.</ItemLine>}
          {data ? (
            <DetailBody detail={data} characterName={characterName} score={score} expected={expected} />
          ) : (
            // Loading and failure are announced; the loaded card is read on its own.
            <div role="status">
              {mismatch ? (
                <ItemLine tone="warn">{failureText(new SpecUpQueryError({ code: "SPEC_UP_CANDIDATE_NOT_FOUND", status: 404 }))}</ItemLine>
              ) : detail.isError ? (
                <ItemLine tone="warn">{failureText(detail.error)}</ItemLine>
              ) : (
                <ItemLine tone="muted">상세를 불러오는 중…</ItemLine>
              )}
            </div>
          )}
        </ItemDetail>
      </ItemTooltipContent>
    </ItemTooltip>
  );
}
