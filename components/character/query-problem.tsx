"use client";

import { type ReactNode } from "react";
import { CharacterQueryError } from "@/lib/character/client";
import { failureCopy } from "@/lib/character/model";
import styles from "./detail.module.css";
import { isRateLimitCode, rateLimitCopy, retryLabel } from "@/lib/api/rate-limit";
import { RateLimitNote } from "@/components/site/rate-limit-note";
import { useRateLimit } from "@/lib/api/use-rate-limit";

/** A query problem's title and sentence (the same words wherever the problem is said). */
export function queryProblemCopy(error: unknown, subject: string): { title: string; text: string } {
  const info =
    error instanceof CharacterQueryError
      ? error.info
      : { code: "LOST_ARK_API_ERROR", status: 502 };
  return info.code === "CHARACTER_HISTORY_DISABLED"
    ? {
        title: "기록 기능이 꺼져 있어요",
        text: "서비스에서 기록 저장을 사용하지 않고 있어요.",
      }
    : info.code === "CHARACTER_HISTORY_UNAVAILABLE"
      ? {
          title: "기록을 잠시 불러올 수 없어요",
          text: "저장소에 문제가 생겼어요. 잠시 후 다시 시도해 주세요.",
        }
      : isRateLimitCode(info.code)
        ? rateLimitCopy(info)
        : info.code === "LOST_ARK_NOT_CONFIGURED" ||
            info.code === "FRONTEND_API_NOT_CONFIGURED"
          ? failureCopy(info)
          : {
              title: `${subject} 불러오지 못했어요`,
              text: "캐릭터 정보는 그대로예요. 잠시 후 다시 시도해 주세요.",
            };
}

/**
 * Codes where pressing again cannot help (#2229 review P3): the service has the feature off, or the connection is not
 * set up yet. Their sentence says so, and a '다시 시도' button would promise otherwise.
 */
const NO_RETRY = new Set(["CHARACTER_HISTORY_DISABLED", "LOST_ARK_NOT_CONFIGURED", "FRONTEND_API_NOT_CONFIGURED"]);
const retryHelps = (error: unknown) => !(error instanceof CharacterQueryError && NO_RETRY.has(error.info.code));

export function QueryProblem({
  error,
  onRetry,
  subject,
}: {
  error: unknown;
  onRetry: () => void;
  subject: string;
}) {
  const limit = useRateLimit(error);
  const copy = queryProblemCopy(error, subject);

  return (
    <div className={styles.problem}>
      <div role="alert">
        <strong>{copy.title}</strong>
        <p>{copy.text}</p>
      </div>
      {limit.limited && <RateLimitNote seconds={limit.seconds} buttonCounts />}
      {retryHelps(error) && (
        <button
          type="button"
          className={styles.textButton}
          onClick={onRetry}
          disabled={limit.seconds > 0}
        >
          {retryLabel(limit.seconds)}
        </button>
      )}
    </div>
  );
}

/**
 * A query's loading, problem and empty lines in one box held at the problem's height (#2243 review, the #2229
 * pattern): the usual failure's shape (its title, sentence and '다시 시도') sits under them, invisible and out of
 * reach, so a problem arriving after the loading line moves nothing below it.
 */
export function ProblemRoom({ subject, children }: { subject: string; children: ReactNode }) {
  const copy = queryProblemCopy(undefined, subject);
  return (
    <div className={styles.problemRoom}>
      {children}
      <div className={styles.problem} aria-hidden="true" inert>
        <div>
          <strong>{copy.title}</strong>
          <p>{copy.text}</p>
        </div>
        <button type="button" className={styles.textButton} tabIndex={-1}>
          {retryLabel(0)}
        </button>
      </div>
    </div>
  );
}
