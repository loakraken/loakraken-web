"use client";

// The weekly schedule board: the home card and the dedicated /schedule page
// share it (the page adds category routes and shows every official category).

import { useEffect, useId, useRef, useState, type CSSProperties, type MouseEvent } from "react";
import { flushSync } from "react-dom";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { keepPreviousData, useQueries, useQuery } from "@tanstack/react-query";
import { ArrowRight } from "@/components/ui/icons/arrow-right";
import { ChevronRight } from "@/components/ui/icons/chevron-right";
import { safeGameImage } from "@/lib/character/model";
import { fetchSchedule, homeScheduleKey } from "@/lib/home/client";
import {
  dayLabel,
  kstDate,
  kstTime,
  goldFirst,
  rewardGroupLabel,
  rewardLabel,
  rewardSummary,
  sectionStatus,
  tomorrowInWeek,
  weekDays,
  type Island,
  type Reward,
  type RewardGroup,
  type Schedule,
} from "@/lib/home/model";
import {
  SCHEDULE_CATEGORIES,
  categoryLabel,
  categoryOfPath,
  dayKinds,
  weekDayKinds,
  highestFirst,
  mergeSameRounds,
  running,
  scheduleGroups,
  schedulePath,
  type Place,
  type Row,
  type ScheduleCategory,
} from "@/lib/home/schedule";
import { Countdown, useNow } from "@/components/home/clock";
import { FpEnd } from "@/components/ui/fp-end";
import styles from "@/components/home/home.module.css";
import expand from "@/components/site/expand.module.css";
import own from "./schedule.module.css";
import { countdownText, retryLabel } from "@/lib/api/rate-limit";
import { pendingProps } from "@/lib/api/pending";
import { useRateLimit } from "@/lib/api/use-rate-limit";
import { MY_ROOM_SCRIPT, type ScheduleShow } from "@/lib/home/my-schedule";
import { useSavedMySchedule } from "@/lib/home/my-schedule-store";
import { useNonce } from "@/components/site/nonce";
import { MySchedule } from "./my-schedule";

/** One schedule day; null is "today" (the key the server prefetch fills). */
export const useSchedule = (date: string | null) =>
  useQuery({
    queryKey: homeScheduleKey(date),
    queryFn: ({ signal }) => fetchSchedule(date, signal),
    staleTime: 5 * 60_000,
    placeholderData: keepPreviousData,
  });

/**
 * Chaos gate / field boss days for the week strip dots. The week answer carries them (api #645 weekKinds); an api
 * before it does not, so then each day's own answer is asked — the same query and cache as picking that day, so a
 * later pick shows at once. Unknown days stay null.
 */
function useWeekKinds(days: string[], today: string | null, known: Schedule["weekKinds"]) {
  const fromWeek = new Map((known ?? []).map((entry) => [entry.date, weekDayKinds(entry)] as const));
  // Every day of the strip in the week answer: no per-day request at all (seven before).
  const covered = days.length > 0 && days.every((day) => fromWeek.has(day));
  const results = useQueries({
    queries: (covered ? [] : days).map((day) => {
      const date = day === today ? null : day;
      return {
        queryKey: homeScheduleKey(date),
        queryFn: ({ signal }: { signal: AbortSignal }) => fetchSchedule(date, signal),
        staleTime: 5 * 60_000,
      };
    }),
  });
  if (covered) return new Map(days.map((day) => [day, fromWeek.get(day) ?? null] as const));
  return new Map(
    days.map((day, i) => {
      const data = results[i]?.data?.data;
      return [day, data && data.date === day ? dayKinds(data) : null] as const;
    }),
  );
}

/**
 * Category links on the schedule page: real URLs (shareable, server-rendered),
 * but a plain click only pushes the history entry, which Next syncs into
 * usePathname, so the picked day and toggles stay as they are.
 */
export function useCategoryNav() {
  const category = categoryOfPath(usePathname());
  const go = (slug: ScheduleCategory | null) => (event: MouseEvent<HTMLAnchorElement>) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    // The 공식 / 내 일정 view (?show) stays with the move.
    if (slug !== category) window.history.pushState(null, "", `${schedulePath(slug)}${window.location.search}`);
  };
  return { category, go };
}

export function Rewards({ kinds }: { kinds: Island["rewardKinds"] }) {
  if (!kinds.length) return null;
  return (
    // Drawn once whole (data-fp-whole, A7 rest sweep): each kind's word arriving grew the chips at the row's end.
    <span className={styles.rewards} data-fp-whole="">
      {kinds.map((kind) => (
        <i key={kind} data-kind={kind}>
          {rewardLabel(kind)}
        </i>
      ))}
      <FpEnd />
    </span>
  );
}

/** Name in body ink; the grade shows as the dot or icon ring colour and as hidden text. */
function RewardItem({ reward }: { reward: Reward }) {
  const icon = safeGameImage(reward.icon);
  return (
    <li data-grade={reward.grade ?? undefined} title={reward.grade ? `${reward.name} · ${reward.grade}` : reward.name}>
      {icon ? (
        // eslint-disable-next-line @next/next/no-img-element -- official CDN icon at a fixed size
        <img src={icon} alt="" width={20} height={20} loading="lazy" referrerPolicy="no-referrer" />
      ) : (
        <i aria-hidden="true" />
      )}
      <span>{reward.name}</span>
      {reward.grade && <span className={styles.srOnly}>({reward.grade})</span>}
    </li>
  );
}

/** One reward list inside the expanded panel; titled only when both kinds show. */
function RewardList({ title, rewards }: { title: string | null; rewards: Reward[] }) {
  if (!rewards.length) return null;
  return (
    <div>
      {title && <h4>{title}</h4>}
      <ul className={styles.rewardItems}>
        {rewards.map((reward) => (
          <RewardItem key={reward.name} reward={reward} />
        ))}
      </ul>
    </div>
  );
}

/**
 * Rewards on a schedule row: the top three inline, "+N" opens the
 * full list by item-level group (chaos gates differ by level), with rewards
 * tied to that day's rounds apart from the common ones.
 */
function RowRewards({
  name,
  groups: given,
  entry,
  gold = false,
}: {
  name: string;
  groups: RewardGroup[];
  entry?: Entry;
  /**
   * 카오스게이트: the official 골드·귀속 골드 lead the line and each group
   * (user 11-02). As the official list has them, with no amount.
   */
  gold?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const id = useId();
  // Higher entry level first (user 11-02); groups without a level keep their order.
  const groups = highestFirst(given);
  const { top, rest } = rewardSummary(groups, 3, gold);
  // 자세히 only when it shows more than the row (#1096): rewards cut off at
  // three, or a merged row's places. Otherwise it repeated the same icons.
  const more = rest > 0 || (!!entry && "places" in entry && entry.places.length > 0);
  if (!top.length && !more) return null;
  return (
    <>
      <ul className={styles.rewardItems} aria-label={`${name} 보상`}>
        {top.map((reward) => (
          <RewardItem key={reward.name} reward={reward} />
        ))}
        {more && <li>
          <button
            type="button"
            className={styles.rewardMore}
            aria-expanded={open}
            aria-controls={id}
            aria-label={
              open ? `${name} 보상 접기` : rest > 0 ? `${name} 보상 ${rest}개 더 보기` : `${name} 보상 자세히 보기`
            }
            onClick={() => setOpen((value) => !value)}
          >
            {/* Both labels in one cell, one shown: the button is as wide open as
                closed, so '접기' (wider than '+3') never wraps it to the next
                line of the rewards — the pressed button stays put (A7). */}
            <span className={styles.rewardLabels}>
              <span data-on={!open || undefined}>{rest > 0 ? `+${rest}` : "자세히"}</span>
              <span data-on={open || undefined}>접기</span>
            </span>
          </button>
        </li>}
      </ul>
      {open && more && (
        <div id={id} className={styles.rewardPanel}>
          {entry && <EntryInfo entry={entry} />}
          {groups.map((group, i) => {
            const label = rewardGroupLabel(group);
            const rewards = gold ? goldFirst(group.rewards) : group.rewards;
            const timed = rewards.filter((reward) => reward.timed);
            const common = rewards.filter((reward) => !reward.timed);
            return (
              <section key={`${group.minItemLevel}-${i}`} aria-label={label ?? "보상"}>
                {label && <h3>{label}</h3>}
                <RewardList title="이 날 회차 보상" rewards={timed} />
                <RewardList title={timed.length ? "공통 보상" : null} rewards={common} />
              </section>
            );
          })}
        </div>
      )}
    </>
  );
}

/** Where a merged chaos gate or field boss row runs (its 자세히 panel). */
type Entry = { places: Place[] };

const levelText = (level: number | null | undefined) =>
  level && level > 1 ? `${level.toLocaleString("ko-KR")} 이상` : "레벨 제한 없음";

/**
 * Rows by their first round, then the higher entry level first within the
 * same time (#1096). Fixed by the data, not the clock: rows never reorder as
 * rounds pass (A7). Rows with no round today go last.
 */
function byTimeThenLevel(items: Row[]) {
  const first = (item: Row) => (item.startTimes.length ? Date.parse(item.startTimes[0]) : Infinity);
  return [...items].sort((a, b) => first(a) - first(b) || (b.minItemLevel ?? 0) - (a.minItemLevel ?? 0));
}

function EntryInfo({ entry }: { entry: Entry }) {
  return (
    <section aria-label="지역">
      <h3>지역 {entry.places.length}곳</h3>
      <ul className={own.places}>
        {entry.places.map((place) => (
          <li key={place.name}>
            <span>{place.name}</span>
            <small>{levelText(place.minItemLevel)}</small>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Times({
  times,
  now,
  hidePast,
}: {
  times: string[];
  now: number | null;
  hidePast: boolean;
}) {
  if (!times.length)
    return <span className={styles.times}>오늘 회차 없음</span>;
  // Hidden past rounds keep their place: the rounds left never move when
  // the toggle flips or a round passes (A7), they are only not shown or read.
  // A row whose rounds are all over says so over its hidden times, so it
  // does not read as a future one and keeps its height (PM-프론트 10-13).
  const over = hidePast && now !== null && times.every((at) => Date.parse(at) < now);
  return (
    <span className={styles.times}>
      {over && <span className={styles.ended}>오늘 종료</span>}
      {times.map((at) => {
        const past = now !== null && Date.parse(at) < now;
        return (
          <time
            key={at}
            dateTime={at}
            data-past={past || undefined}
            data-hidden={(hidePast && past) || undefined}
            aria-hidden={(hidePast && past) || undefined}
          >
            {kstTime(at)}
          </time>
        );
      })}
    </span>
  );
}

function Section({
  title,
  items,
  live,
  clock,
  hidePast,
  onShowTomorrow,
  withPlaces = false,
  gold = false,
}: {
  title: string;
  items: Row[];
  /** Chaos gates and field bosses: a merged row lists its places (last line, 자세히). */
  withPlaces?: boolean;
  /** Chaos gates: clear gold in the reward line (user 11-02). */
  gold?: boolean;
  live: boolean;
  /** The board clock (server render time until the client clock starts), so
   *  past rounds are already hidden in the first HTML (CLS, QA #181). */
  clock: number | null;
  hidePast: boolean;
  onShowTomorrow?: () => void;
}) {
  const now = live ? clock : null;
  if (!items.length) return null;
  const status = now !== null ? sectionStatus(items, now) : null;
  // Every row stays, the toggle or the clock never adds or drops one (A7);
  // a row whose rounds are all over reads "오늘 종료" (Times).
  const left =
    now !== null
      ? items.filter(
          (item) =>
            !item.startTimes.length ||
            item.startTimes.some((at) => Date.parse(at) >= now),
        ).length
      : items.length;
  return (
    <section className={styles.section} aria-label={title}>
      {/* Drawn once whole (data-fp-whole, QA v0.3.14 RC P1-2): after a day's last round the head ends in the
          '내일 일정 보기' button; a first HTML cut inside it drew the empty button (its 44px press area) at the end of
          the status line, then its text wrapped it under the line and the status re-laid (CLS 0.006–0.0076 at
          320/390, 23:00–24:00 KST). Holding the head until its end mark keeps the parts from placing each other. */}
      <header data-fp-whole="">
        <h3>{title}</h3>
        {/* Drawn anew when it changes: a different count rewritten in place
            moves what follows it in the head (A7). */}
        <span key={left}>
          {left > 0 && left < items.length
            ? `${items.length}개 중 ${left}개 남음`
            : `${items.length}개`}
        </span>
        {status && now !== null && (status.next || status.state === "done") && (
          // The status and the '내일 일정 보기' button stay together on one line (#1799 follow-up): its own line in a
          // narrow head, the title's line in a wide one, the same in every state (home.module.css). The board shows
          // the server's hour until the client clock starts; when the two sit on either side of the day's last round
          // (a device clock off, or staying on the page through the round), the state changes after the page woke.
          // On the old wrapping line that change re-wrapped the head (320: one line → three) and pushed the rows
          // down. The done line is short enough for the button at 320 (no countdown to tomorrow: the time is enough).
          <span className={styles.statusLine}>
            {/* Drawn once whole (data-fp-whole, A7 rest sweep): the countdown arriving after the time re-laid the
                line in a phone's own font. */}
            <span className={styles.next} data-state={status.state} data-fp-whole="">
              {status.state === "done" ? (
                <>
                  오늘 일정 종료
                  {status.next && ` · ${dayLabel(status.next, now)} ${kstTime(status.next)}`}
                </>
              ) : (
                status.next && (
                  <>
                    {status.state !== "upcoming" && `${dayLabel(status.next, now)} `}
                    {kstTime(status.next)} · <Countdown to={status.next} fallback={now} />
                    {status.state !== "upcoming" && " 후"}
                  </>
                )
              )}
              <FpEnd />
            </span>
            {status.state === "done" && onShowTomorrow && (
              // A text button 17px high: its press area is 44 on phones and touch (A36, QA 10-14 23시).
              <button type="button" className={`${styles.textButton} hit-44`} onClick={onShowTomorrow}>
                내일 일정 보기
              </button>
            )}
          </span>
        )}
        <FpEnd />
      </header>
      <ul className={styles.rows}>
        {byTimeThenLevel(items).map((item) => (
          // Drawn once whole (data-fp-whole, A7 rest sweep): in a phone's own font the name and level wrapped to
          // two lines when the reward kinds and times came in after them, and the row grew (#1618 follow-on).
          <li key={`${"category" in item ? item.category : ""}${item.name}`} data-fp-whole="">
            <RowIcon src={item.icon} />
            <span className={styles.rowName}>
              <strong>{item.name}</strong>
              {/* The level stays on the row; a merged row's places go last (#1096). */}
              <small>
                {"category" in item && `${item.category} · `}
                {levelText(item.minItemLevel)}
              </small>
            </span>
            {"rewardKinds" in item && <Rewards kinds={item.rewardKinds} />}
            <Times times={item.startTimes} now={now} hidePast={hidePast} />
            <RowRewards
              name={item.name}
              groups={item.rewardGroups}
              entry={withPlaces && item.places ? { places: item.places } : undefined}
              gold={gold}
            />
            {withPlaces && item.places && <small className={own.placeLine}>지역 {item.places.length}곳</small>}
            <FpEnd />
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * "오늘: 카오스게이트 · 필드 보스 없음" (or "이 날:" for another day): both
 * kinds always, the one not running said plainly. Each name carries its week
 * strip dot colour, so the line is also the dots' legend.
 */
function DayKinds({ kinds, today }: { kinds: ReturnType<typeof dayKinds>; today: boolean }) {
  return (
    <>
      {/* Each piece is its own 20px box (flex items): the line keeps its
          height whatever fonts draw bold and regular glyphs. */}
      <span>{today ? "오늘" : "이 날"}: </span>
      {kinds.map((kind, i) => (
        <span key={kind.key} data-kind={kind.key} data-on={kind.on || undefined}>
          {i > 0 && <span aria-hidden="true"> · </span>}
          <i aria-hidden="true" />
          {kind.on ? <b>{kind.label}</b> : `${kind.label} 없음`}
        </span>
      ))}
    </>
  );
}

/** The chaos gate and field boss dots on a week strip day; empty slots until that day is known. */
function KindDots({ kinds }: { kinds: ReturnType<typeof dayKinds> | null }) {
  return (
    <span className={own.kindDots} aria-hidden="true">
      {kinds?.map((kind) => kind.on && <i key={kind.key} data-kind={kind.key} />)}
    </span>
  );
}

/** "10월 10일 토요일" for a schedule date. */
function dateTitle(date: string) {
  const [, m, d] = date.split("-").map(Number);
  const weekday = weekDays(date, date)[0]?.weekday;
  return `${m}월 ${d}일${weekday ? ` ${weekday}요일` : ""}`;
}

/** A row icon, official CDN only (safeGameImage); anything else shows none. */
function RowIcon({ src }: { src: string | null | undefined }) {
  const safe = safeGameImage(src);
  // eslint-disable-next-line @next/next/no-img-element -- official CDN icon at a fixed size
  return safe ? <img src={safe} alt="" width={36} height={36} loading="lazy" referrerPolicy="no-referrer" /> : null;
}

/**
 * Past rounds are hidden from the server render time until the client clock
 * starts, so the first HTML already has the final row heights (CLS, QA #181).
 * On the page every official category gets its own section and the category
 * links filter them; the home card keeps the three main lists.
 */
const SHOWS: { value: ScheduleShow; label: string }[] = [
  { value: "all", label: "전체" },
  { value: "official", label: "공식" },
  { value: "mine", label: "내 일정" },
];

export function ScheduleBoard({
  renderedAt,
  variant = "home",
  show = "all",
  onShow,
}: {
  renderedAt?: number;
  variant?: "home" | "page";
  /** /schedule: the official calendar, 내 일정 (N29), or both. */
  show?: ScheduleShow;
  onShow?: (show: ScheduleShow) => void;
}) {
  const page = variant === "page";
  const now = useNow(renderedAt);
  const today = now === null ? null : kstDate(now);
  const [picked, setPicked] = useState<string | null>(null);
  const [hidePast, setHidePast] = useState(true);
  const { category, go } = useCategoryNav();
  const shownCategory = page ? category : null;
  const date = picked === today ? null : picked;
  // "today" is a fixed key so the server-prefetched schedule hydrates.
  const query = useSchedule(date);
  const limit = useRateLimit(query.error);
  const data: Schedule | undefined = query.data?.data;
  const stale = date === null && !!data && !!today && data.date !== today;
  const { refetch } = query;
  useEffect(() => {
    if (stale) refetch();
  }, [stale, refetch]);
  const gold = new Set(data?.goldIslandDays.map((day) => day.date));
  const live = !!data && data.date === today;
  const tomorrow = live && now !== null ? tomorrowInWeek(data.coveredTo, now) : null;
  const showTomorrow = tomorrow ? () => setPicked(tomorrow) : undefined;
  const week = data ? weekDays(data.coveredFrom, data.coveredTo) : [];
  const weekKinds = useWeekKinds(page ? week.map((day) => day.date) : [], today, data?.weekKinds);
  const groups = page && data ? scheduleGroups(data) : [];
  const shownGroups = shownCategory
    ? groups.filter((group) => group.slug === shownCategory)
    : groups.filter((group) => group.items.length > 0);
  const nonce = useNonce();
  // 내 일정 (N29): not tied to the official answer (codex P2-2 on #2385): shown while it loads, fails or waits on
  // the visitor limit, on the picked day (or the answer's day, else today).
  const mineShown = page && show !== "official";
  const savedMine = useSavedMySchedule();
  // Once held while 내 일정 is shown, the room stays: deleting the last entry does not pull the page up under the user.
  // Hidden (공식), it lets go, so entries deleted in another tab meanwhile leave no empty room (codex P3-2 on #2385).
  const [heldMine, setHeldMine] = useState(false);
  const holdMine = mineShown && (heldMine || !!savedMine);
  if (holdMine !== heldMine) setHeldMine(holdMine);
  const myDate = picked ?? data?.date ?? today;
  // A view switch keeps the board at least as tall as it was just before the press (data-kept, schedule.module.css): a
  // shorter view (내 일정 with nothing saved, or late in the day when the past rounds are hidden) would otherwise pull
  // what is under the board up under the user: the side column, on one column (A7). A taller view grows past it; the
  // next switch keeps the height at its own press. Let go only on a width change (a resize or a turned phone, when the
  // page reflows anyway); kept through day and category picks and a new day, since letting go then would pull the
  // side column up with nothing pressed.
  const board = useRef<HTMLDivElement>(null);
  const [kept, setKept] = useState<{ height: number; width: number } | null>(null);
  const keptHeight = kept?.height ?? null;
  useEffect(() => {
    if (!kept) return;
    // Let go inside the resize event itself (flushSync), so the first frame at the new width is laid out without the
    // kept height. A plain state update commits in a task of its own a few ms later: that frame was laid out at the new
    // width still kept, then again without it (#2513).
    const release = () => {
      if (window.innerWidth !== kept.width) flushSync(() => setKept(null));
    };
    window.addEventListener("resize", release);
    return () => window.removeEventListener("resize", release);
  }, [kept]);
  // Only the part of the board on the screen at the press is kept (from its top, or the screen's top, to the screen's
  // bottom): what is below the screen is not seen, so a tall view (many 내 일정 entries) does not leave a blank of
  // its whole height under a short one. Nothing on the screen: nothing kept. Pressing the view already shown keeps
  // nothing new (codex P2/P3 #2495).
  const switchView = (next: ScheduleShow) => {
    if (next === show) return;
    const el = board.current;
    const height = el ? Math.min(el.offsetHeight, Math.floor(window.innerHeight - el.getBoundingClientRect().top)) : 0;
    setKept(height > 0 ? { height, width: window.innerWidth } : null);
    onShow?.(next);
  };
  // The view rides along on the category links too, so a new tab or a copied link keeps it (codex P3-3).
  const showQuery = show === "all" ? "" : `?show=${show}`;
  const official = query.isPending ? (
    <p className={styles.muted}>일정을 불러오고 있어요…</p>
  ) : !data ? (
    <div className={styles.muted}>
      <p>{limit.limited ? countdownText(limit.seconds) : "일정을 불러오지 못했어요."}</p>
      <button
        type="button"
        className={`${styles.textButton} hit-44`}
        onClick={() => query.refetch()}
        disabled={limit.seconds > 0}
      >
        {retryLabel(limit.seconds)}
      </button>
    </div>
  ) : page ? (
    <div
      // Drawn anew for another day: rows rewritten in place count as
      // moving when their text starts elsewhere, new rows do not (A7).
      key={data.date}
      className={styles.sections}
      {...pendingProps(query)}
    >
      {show !== "mine" && shownGroups.map((group) => (
        <Section
          key={group.key}
          title={group.label}
          hidePast={hidePast}
          onShowTomorrow={showTomorrow}
          withPlaces={group.key === "chaos-gate" || group.key === "field-boss"}
          gold={group.key === "chaos-gate"}
          items={group.items}
          live={live}
          clock={now}
        />
      ))}
      {show !== "mine" && !shownGroups.some((group) => group.items.length > 0) && (
        <p className={styles.muted}>
          {shownCategory
            ? `이 날은 ${categoryLabel(shownCategory)} 일정이 없어요.`
            : "이 날은 일정이 없어요."}
        </p>
      )}
    </div>
  ) : (
    <div
      // Drawn anew for another day: rows rewritten in place count as
      // moving when their text starts elsewhere, new rows do not (A7).
      key={data.date}
      className={styles.sections}
      {...pendingProps(query)}
    >
      <Section
        title="모험 섬"
        hidePast={hidePast}
        onShowTomorrow={showTomorrow}
        items={data.adventureIslands}
        live={live}
        clock={now}
      />
      <Section
        title="카오스게이트"
        hidePast={hidePast}
        onShowTomorrow={showTomorrow}
        withPlaces
        gold
        items={mergeSameRounds(running(data.chaosGates), "카오스게이트")}
        live={live}
        clock={now}
      />
      <Section
        title="필드 보스"
        hidePast={hidePast}
        onShowTomorrow={showTomorrow}
        withPlaces
        items={mergeSameRounds(running(data.fieldBosses), "필드 보스")}
        live={live}
        clock={now}
      />
      {data.others.length > 0 && (
        <details className={`${styles.others} ${expand.expand}`}>
          <summary>
            기타 일정 <span>{data.others.length}개</span>
            <ChevronRight size={14} aria-hidden="true" />
          </summary>
          <Section
            title="기타 일정"
            hidePast={hidePast}
            items={data.others}
            live={live}
            clock={now}
          />
        </details>
      )}
      {!data.adventureIslands.length &&
        !running(data.chaosGates).length &&
        !running(data.fieldBosses).length && (
          <p className={styles.muted}>
            이 날은 모험 섬·카오스게이트·필드 보스 일정이 없어요.
          </p>
        )}
    </div>
  );

  return (
    <section
      id={page ? undefined : "schedule"}
      className={styles.panel}
      aria-labelledby="schedule-heading"
    >
      <div className={page ? `${styles.panelHead} ${own.pageHead}` : `${styles.panelHead} ${styles.scheduleHead}`}>
        {/* The home card's heading, legend and toggle are sized from their start
            tags (data-fp-label): a first HTML cut inside them draws the final
            boxes, so the tools on the right never slide (A7, home sweep). */}
        <h2 id="schedule-heading" data-fp-label={page ? undefined : "주간 일정표"}>
          {page ? (data ? dateTitle(data.date) : "일정") : <span className={styles.fpText}>주간 일정표</span>}
          {page && live && <span className={own.todayMark}>오늘</span>}
        </h2>
        {/* The tools sit at the right end, so the rightmost (the toggle) comes
            first in the page and the legend joins on its left (row-reverse): a
            later part never pushes one already drawn (A7, home sweep). */}
        {/* Drawn once whole (data-fp-whole, A7 rest sweep): on /schedule the tools keep their own width, so the legend joining moved the
            toggle (320, 360: 26 → 85px). */}
        <span className={`${styles.headTools} ${styles.headToolsReverse}`} data-fp-whole="">
          <button
            type="button"
            className={styles.toggle}
            aria-pressed={hidePast}
            onClick={() => setHidePast(!hidePast)}
            data-fp-label="지난 회차 숨김"
          >
            <span className={styles.fpText}>지난 회차 숨김</span>
          </button>
          <span className={styles.legend} data-fp-label="골드 섬">
            <i data-kind="GOLD" /><span className={styles.legendText}>골드 섬</span>
          </span>
          <FpEnd />
        </span>
      </div>
      {page && (
        // One line, there from the first HTML, so the answer or another day
        // never moves the day buttons below it (A7).
        <p className={own.dayKinds}>
          {/* Drawn anew per day: words rewritten in place slide the rest of
              the line sideways, which counts as moving (A7); new nodes do not. */}
          {data && <DayKinds key={`${data.date}-${live}`} kinds={dayKinds(data)} today={live} />}
        </p>
      )}
      {data && (
        // As many columns as days (8 for a week that ends on its reset day):
        // a fixed 7 put the last day alone on a second line (#1096).
        <div className={styles.days} role="group" aria-label="요일 선택" style={{ "--days": week.length } as CSSProperties}>
          {week.map((day) => {
            const kinds = weekKinds.get(day.date) ?? null;
            const running = kinds?.filter((kind) => kind.on).map((kind) => `, ${kind.label}`).join("") ?? "";
            return (
              <button
                key={day.date}
                type="button"
                aria-pressed={day.date === data.date}
                aria-label={`${day.day}일 ${day.weekday}요일${gold.has(day.date) ? ", 골드 섬" : ""}${running}${day.date === today ? ", 오늘" : ""}`}
                title={running ? running.slice(2).replaceAll(", ", "·") : undefined}
                data-today={day.date === today || undefined}
                data-gold={gold.has(day.date) || undefined}
                data-weekend={
                  day.weekday === "토" || day.weekday === "일" || undefined
                }
                onClick={() => setPicked(day.date)}
              >
                <b>{day.day}</b>
                <span>{day.weekday}</span>
                {page && <KindDots kinds={kinds} />}
              </button>
            );
          })}
        </div>
      )}
      {page && onShow && (
        // Which calendar (N29): kept in the address (?show), so the first HTML is already the view asked for.
        <div className={own.chips} role="group" aria-label="일정 보기" data-fp-whole="">
          {SHOWS.map((item) => (
            <button key={item.value} type="button" aria-pressed={show === item.value} onClick={() => switchView(item.value)}>
              {item.label}
            </button>
          ))}
          <FpEnd />
        </div>
      )}
      {page && (
        // Drawn once whole (data-fp-whole, A7 rest sweep): the chips wrap, so a later one changed the lines (320).
        <nav className={own.chips} aria-label="일정 분류" data-fp-whole="">
          <a
            href={`${schedulePath(null)}${showQuery}`}
            aria-current={shownCategory === null ? "page" : undefined}
            onClick={go(null)}
          >
            전체
          </a>
          {SCHEDULE_CATEGORIES.map((item) => (
            <a
              key={item.slug}
              href={`${schedulePath(item.slug)}${showQuery}`}
              aria-current={shownCategory === item.slug ? "page" : undefined}
              onClick={go(item.slug)}
            >
              {item.label}
            </a>
          ))}
          <FpEnd />
        </nav>
      )}
      {page ? (
        // The board and 내 일정 (last, after the official groups). With anything saved, the script holds a screen of
        // room before the first paint (data-mine), so the entries coming after the page wakes only move what is
        // below the fold; with nothing saved no room is held (codex P3-5 on #2385).
        <div
          ref={board}
          className={own.board}
          data-mine={holdMine ? "" : undefined}
          data-kept={keptHeight ? "" : undefined}
          style={keptHeight ? ({ "--kept": `${keptHeight}px` } as CSSProperties) : undefined}
          suppressHydrationWarning
        >
          {mineShown && <script nonce={nonce} dangerouslySetInnerHTML={{ __html: MY_ROOM_SCRIPT }} suppressHydrationWarning />}
          {show !== "mine" && official}
          {mineShown && <MySchedule date={myDate} today={today} alone={show === "mine"} />}
        </div>
      ) : (
        official
      )}
      {!page && (
        <Link href="/schedule" className={own.all}>
          주간 일정 전체 보기 <ArrowRight size={14} aria-hidden="true" />
        </Link>
      )}
    </section>
  );
}
