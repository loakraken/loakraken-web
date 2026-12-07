"use client";

import { Popover } from "@base-ui/react/popover";
import { InfoCircle } from "@/components/ui/icons/info-circle";
import { pendingProps } from "@/lib/api/pending";
import { conditionsText, whole, type StatsMeta } from "@/lib/stats/model";
import { lazyDateFormat } from "@/lib/time/lazy-format";
import styles from "./basis-note.module.css";

const kst = lazyDateFormat("ko-KR", {
  timeZone: "Asia/Seoul",
  month: "long",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

export type Basis = {
  /** Characters the numbers are over; null when the response does not say. */
  population: number | null;
  conditions: StatsMeta["conditions"];
  /** null while the answer is on its way: the line keeps its shape with dashes (the box is held from the tap, A7). */
  aggregatedAt: string | null;
  minSample: number | null;
  /** What is counted after the number: "명" (default), "개 원정대", "개 길드". */
  unit?: string;
  /** What happens under the sample minimum when it is not "shown as reference values" (class builds hide them). */
  belowMin?: string;
};

/**
 * How the ranks and statistics are made (user, 23:58): the official API has
 * no character list or ranks, so LOAKraken counts the characters it has seen
 * — not the game's population. Who is counted, as of when, and how to opt out.
 * Never names another site.
 */
function NoteBody({ basis, hold }: { basis: Basis; hold?: StatsMeta["conditions"] }) {
  const unit = basis.unit ?? "명";
  // One text node per line (a split node after a number counts as moved, A7).
  const line = (conditions: StatsMeta["conditions"], population: string | null, at: string, min: string) =>
    `집계 대상 ${population != null ? `${population}${unit} · ` : ""}${conditionsText(conditions)} · ${at} 기준. ${
      basis.belowMin ?? `표본이 ${min}${unit} 미만인 항목은 참고값으로 보여요.`
    }`;
  const pending = basis.aggregatedAt == null;
  const text = pending
    ? line(basis.conditions, "-", "-월 -일 --:--", "-")
    : line(basis.conditions, basis.population != null ? whole(basis.population) : null, kst.format(new Date(basis.aggregatedAt!)), `${basis.minSample}`);
  return (
    <>
      <p className={styles.title}>이 순위와 통계는 이렇게 만들어요</p>
      <ul>
        <li>
          로스트아크 공식 API는 전체 캐릭터 목록과 순위를 주지 않아요. LOAKraken이 검색된 캐릭터와 그
          원정대 캐릭터를 모아 직접 계산해요.
        </li>
        <li>그래서 게임 전체 인구나 공식 순위가 아니라, LOAKraken이 확인한 캐릭터 안에서의 순위예요.</li>
        {/* Keyed by what it says: new numbers draw a new line, so the text
            after them does not count as moving (A7). */}
        {/* Pending: the answer's shape with dashes, not read aloud (the box says it is loading). */}
        <li key={pending ? "pending" : `${basis.population}-${conditionsText(basis.conditions)}-${basis.aggregatedAt}`} aria-hidden={pending || undefined}>
          {hold ? (
            // Held (#2274 review): an unseen twin with the widest values sits in the same cell, so the line is as tall
            // before the answer (dashes) as after it, whatever the numbers' widths — nothing below it moves.
            <span className={styles.held}>
              <span>{text}</span>
              <span className={styles.sizer} aria-hidden="true">
                {line(hold, "8,888,888", "12월 28일 20:00", "888")}
              </span>
            </span>
          ) : (
            text
          )}
        </li>
        <li>검색되는 캐릭터가 늘수록 집계 대상도 늘어나요.</li>
      </ul>
    </>
  );
}

/** Under a stats or rankings table: small gray text, always open. */
export function BasisNote({
  basis,
  stale = false,
  hold,
}: {
  basis: Basis;
  stale?: boolean;
  /** Hold the count line's height for these conditions from before the answer (a tab drawn ahead of its answer). */
  hold?: StatsMeta["conditions"];
}) {
  return (
    <section className={styles.note} aria-label="집계 기준 안내" {...pendingProps({ isPlaceholderData: stale })}>
      <NoteBody basis={basis} hold={hold} />
    </section>
  );
}

/** The same text behind a small ⓘ (the character rank panel). */
export function BasisInfo({ basis }: { basis: Basis }) {
  return (
    <Popover.Root>
      <Popover.Trigger className={`${styles.info} hit-44`} aria-label="집계 기준 안내">
        <InfoCircle size={16} aria-hidden="true" />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner side="bottom" align="end" sideOffset={6} collisionPadding={12} className={styles.positioner}>
          <Popover.Popup className={`${styles.note} ${styles.popup}`}>
            <NoteBody basis={basis} />
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}

/** A help text behind a small ⓘ that opens on press (touch too), e.g. 카드 기록 도움말. */
export function HelpInfo({ label, title, children }: { label: string; title: string; children: React.ReactNode }) {
  return (
    <Popover.Root>
      <Popover.Trigger className={`${styles.info} hit-44`} aria-label={label}>
        <InfoCircle size={16} aria-hidden="true" />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner side="bottom" align="start" sideOffset={6} collisionPadding={12} className={styles.positioner}>
          <Popover.Popup className={`${styles.note} ${styles.popup}`}>
            <Popover.Title className={styles.title}>{title}</Popover.Title>
            {children}
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
