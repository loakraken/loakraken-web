"use client";

import { useContext, useId, useMemo, useState, type ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import { writeUrlParam } from "@/lib/tools/url-state";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { ArrowRight } from "@/components/ui/icons/arrow-right";
import { InfoCircle } from "@/components/ui/icons/info-circle";
import { InlineOrb } from "@/components/landing/orb";
import { relativeAgo } from "@/lib/character/detail";
import { characterNameError, normalizeCharacterName, type Character } from "@/lib/character/model";
import { fetchRosterPower, fetchSiblings, fetchTitles } from "@/lib/character/client";
import { MINUTE, useClock } from "@/components/home/clock";
import { Panel } from "./panel";
import { WeeklyGoldPanel } from "./weekly-gold-panel";
import { ReceiptEnabled, ReceiptPanel } from "./receipt-panel";
import { PillTab, PillTabs, PillTabsPanel } from "@/components/ui/pill-tabs";
import { SegmentedControl, SegmentedItem } from "@/components/ui/segmented-control";
import { Switch } from "@/components/ui/switch";
import { classMix, roleMix, ROLE_EMPTY, levelBands, maskName, ROSTER_SORTS, powerByName, ROSTER_TOTAL_MIN, rosterStats, rosterSummary, sixBasis, sortSiblings, type PowerRecord, type RosterSort } from "@/lib/character/roster-list";
import { fetchTitleEquip } from "@/lib/stats/client";
import { equipShare, titleEquipQuery, type EquippedTitle } from "@/lib/stats/title-equip";
import { RosterPower, rosterPowerKey, useRosterPowerRefreshing } from "./roster-power";
import { byObservedOrder, groupByDay } from "@/lib/character/titles";
import { CardCollection } from "./card-collection-panel";
import { handedQueryFn, useHanded } from "./handed-parts";
import { Empty, kstTime, number } from "./parts";
import styles from "./detail.module.css";
import { useTallest } from "@/components/ui/use-tallest";
import { useCrossfade } from "@/lib/motion";
import { FpEnd } from "@/components/ui/fp-end";
import { TitleStatsEnabled } from "./tabs";
import { ProblemRoom, QueryProblem } from "./query-problem";

/**
 * A group of share bars (원정대 구성): label, a bar as wide as the share, and
 * "n명 · x%". Shares add up to 100.0 exactly (roster-list.shares). The bar is
 * drawn once at its width, no animation.
 */
/**
 * Share bars. `empty`: the line shown instead when there are no rows. `reserve`: the height of that many rows is kept
 * whatever is shown (a hidden sizer in the same grid cell), so the rows or the line arriving later move nothing below.
 */
function ShareBars({
  title,
  rows,
  empty,
  reserve,
}: {
  title: string;
  rows: { label: string; count: number; percent: number }[];
  empty?: string;
  reserve?: number;
}) {
  const shown =
    rows.length || empty == null ? (
      <ul>
        {rows.map((row) => (
          <li key={row.label}>
            <span>{row.label}</span>
            <span className={styles.shareTrack} aria-hidden="true">
              <span style={{ width: `${row.percent}%` }} />
            </span>
            <span className={styles.shareValue}>
              {row.count}명 · {row.percent.toFixed(1)}%
            </span>
          </li>
        ))}
      </ul>
    ) : (
      <p className={styles.muted}>{empty}</p>
    );
  return (
    <section className={styles.shareBars} aria-label={title}>
      <h3>{title}</h3>
      {reserve ? (
        <div className={styles.shareSlot}>
          {shown}
          <ul className={styles.shareSizer} aria-hidden="true">
            {Array.from({ length: reserve }, (_, i) => (
              <li key={i}>
                <span>확인 전</span>
                <span className={styles.shareTrack} />
                <span className={styles.shareValue}>000명 · 100.0%</span>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        shown
      )}
    </section>
  );
}

type Sibling = NonNullable<Character["siblings"]>[number];

/**
 * The roster's characters by server (checklist L17·L18): sort (item level,
 * character level, name), a compact view, hiding names for screenshots, and
 * the six-man average with the 1,680+ count. Server panels keep the item
 * level order so switching the sort only reorders inside each server.
 */
function SiblingList({
  siblings,
  current,
  caption,
}: {
  siblings: Sibling[];
  current: string;
  /** When the roster was read, right under the lists. */
  caption?: ReactNode;
}) {
  // Combat power records (L19), records only: no official call until the
  // button. Sorted by combat power by default; until they arrive (or if they
  // fail) that is the item level order, and rows keep their place (key by
  // position), so the answer only changes the text in them (A6). Retries are
  // the app's (app/providers.tsx): once on a failure, never on a 429, which
  // asks to wait (an own `retry: 1` asked again at once, #2340).
  const power = useQuery({
    queryKey: rosterPowerKey(current),
    queryFn: ({ signal }) => fetchRosterPower(current, signal),
    staleTime: 60_000,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  const records = useMemo(
    () => (power.data ? powerByName(power.data.data) : new Map<string, PowerRecord>()),
    [power.data],
  );
  const refreshing = useRosterPowerRefreshing(current);
  const now = useClock(MINUTE);
  const [sort, setSort] = useState<RosterSort>("combatPower");
  const [compact, setCompact] = useState(false);
  const [masked, setMasked] = useState(false);
  const ids = { compact: useId(), masked: useId() };
  const sorted = sortSiblings(siblings, sort, records);
  const servers = [...new Set(sortSiblings(siblings, "itemLevel").map((sibling) => sibling.serverName))];
  const summary = rosterSummary(siblings);
  const stats = rosterStats(siblings);
  const bands = levelBands(siblings);
  const mix = classMix(siblings);
  const roles = roleMix(siblings);
  const shown = (name: string) => (masked ? maskName(name) : name);
  return (
    <>
      <div className={styles.rosterTools}>
        {/* Up to 400px the pills fill the row with one-word names (four sorts
            in the system font are wider than a 360 screen); the full name
            stays the accessible name. Wider, the full names decide in CSS when
            the row stacks against the toolbar's width, as the old measurement
            did (labels); up to 400px it stays one row of short names. */}
        <SegmentedControl
          aria-label="원정대 정렬"
          value={sort}
          onValueChange={(value) => setSort(value as RosterSort)}
          labels={ROSTER_SORTS.map((item) => item.label)}
          // The toolbar (a full-width flex row) is the container, so the switches
          // keep sharing the row with the sort (a frame would take the whole line).
          frame={false}
          className="max-[400px]:w-full! max-[400px]:grid-flow-col! max-[400px]:auto-cols-fr! max-[400px]:rounded-full! max-[400px]:gap-1!"
        >
          {ROSTER_SORTS.map((item) => (
            <SegmentedItem key={item.id} value={item.id} aria-label={item.label} className="max-[400px]:px-2">
              <span className="max-[400px]:hidden">{item.label}</span>
              <span className="hidden max-[400px]:inline">{item.short}</span>
            </SegmentedItem>
          ))}
        </SegmentedControl>
        <span className={styles.rosterSwitch}>
          <Switch id={ids.compact} checked={compact} onCheckedChange={setCompact} />
          <label htmlFor={ids.compact}>축약</label>
        </span>
        <span className={styles.rosterSwitch}>
          <Switch id={ids.masked} checked={masked} onCheckedChange={setMasked} />
          <label htmlFor={ids.masked}>닉네임 가리기</label>
        </span>
      </div>
      {/* The characters first (v0.3.2 feedback): the summaries, combat power,
          make-up and weekly gold follow under the lists. */}
      {servers.map((server) => (
        <Panel
          key={server}
          title={server}
          meta={`${sorted.filter((s) => s.serverName === server).length}명`}
          wide
          dense
        >
          <ul
            // Drawn anew when records arrive (or a read ends): rows rewritten
            // in place count as moving when their text starts elsewhere,
            // new rows do not (A6·A7).
            key={power.dataUpdatedAt}
            className={styles.siblingGrid}
            data-compact={compact || undefined}
            data-stale={refreshing || undefined}
            aria-busy={refreshing || undefined}
          >
            {sorted
              .filter((sibling) => sibling.serverName === server)
              .map((sibling, i) => {
                const isCurrent = sibling.characterName === current;
                const linkable =
                  !isCurrent && !characterNameError(sibling.characterName);
                const body = (
                  <>
                    <strong>{shown(sibling.characterName)}</strong>
                    <small>
                      {sibling.className} · Lv.{number(sibling.characterLevel)}
                    </small>
                    <b>{number(sibling.itemLevel)}</b>
                    <PowerLine
                      record={records.get(sibling.characterName)}
                      ready={power.isSuccess}
                      now={now}
                    />
                  </>
                );
                return (
                  // Drawn once whole (A7 character sweep 2): the level sits at the row's end, so the arrow that
                  // came after it pushed it left (16 px at 768).
                  <li
                    key={`${sibling.characterName}-${i}`}
                    data-current={isCurrent || undefined}
                    data-fp-whole=""
                  >
                    {linkable ? (
                      <Link
                        prefetch={false}
                        href={`/character/${encodeURIComponent(normalizeCharacterName(sibling.characterName))}`}
                      >
                        {body}
                        <ArrowRight size={16} aria-hidden="true" />
                      </Link>
                    ) : (
                      <div>{body}</div>
                    )}
                    <FpEnd />
                  </li>
                );
              })}
          </ul>
        </Panel>
      ))}
      {caption}
      {summary.sixAverage != null && (
        <p className={styles.rosterSummary}>
          식스맨 평균 <b>{number(summary.sixAverage)}</b>
          {/* The ranking's rule (api #530); the server named when the roster spans several. */}
          <small>{` (${servers.length > 1 ? `${summary.sixServer} ` : ""}${sixBasis(summary.sixCount, "평균")})`}</small>
          {" · "}
          {number(ROSTER_TOTAL_MIN)} 이상 <b>{summary.highCount}명</b>
          {summary.highCount > 0 && (
            <small>
              {" "}
              (합 {number(summary.highSum)})
            </small>
          )}
        </p>
      )}
      <RosterPower name={current} siblings={siblings} records={records} query={power} />
      {stats.average != null && (
        <>
          <dl className={styles.rosterStats} aria-label="원정대 아이템 레벨">
            <div>
              <dt>캐릭터</dt>
              <dd>{`${number(stats.count)}개`}</dd>
            </div>
            <div>
              <dt>평균</dt>
              <dd>{number(stats.average)}</dd>
            </div>
            <div>
              <dt>중앙값</dt>
              <dd>{number(stats.median)}</dd>
            </div>
            <div>
              <dt>최고</dt>
              <dd>{number(stats.max)}</dd>
            </div>
            <div>
              <dt>최저</dt>
              <dd>{number(stats.min)}</dd>
            </div>
          </dl>
          <Panel title="구성" wide>
            <div className={styles.rosterMix}>
              <ShareBars title="아이템 레벨 구간" rows={bands} />
              <ShareBars title={`직업 ${mix.length}개`} rows={mix} />
              {/* 역할 (api #1201): 딜러 · 서포터 · 확인 전; nobody observed yet says so instead of a 100% 확인 전 bar. */}
              {/* Always three rows tall (web #2093 P3): a refetch that turns the line into bars, or 1 bar into 3, moves nothing below. */}
              <ShareBars title="역할" rows={roles} empty={ROLE_EMPTY} reserve={3} />
            </div>
          </Panel>
        </>
      )}
      <WeeklyGoldPanel siblings={siblings} current={current} shown={shown} />
    </>
  );
}

/**
 * A roster row's combat power: the recorded value and how long ago it was
 * seen, or '전투력 기록 없음'. Blank (same height) while loading or when the
 * records could not be read.
 */
function PowerLine({
  record,
  ready,
  now,
}: {
  record: PowerRecord | undefined;
  ready: boolean;
  now: number | null;
}) {
  const seen = record?.observedAt ? Date.parse(record.observedAt) : NaN;
  // A record from before the 2부 rework (api #1325, PM 총괄 12-04): no value, and the 불러오기 above brings the new one.
  // PM 총괄's line, split over the row's two fixed lines so it never wraps a row taller than the others.
  if (ready && record?.previousEra)
    return (
      <>
        <span className={styles.siblingPower}>
          {/* A bare dash reads as nothing: '없음' for screen readers (as the rankings' '순위 없음'). */}
          전투력 <span aria-hidden="true">—</span>
          <span className={styles.srOnly}>없음</span> · 개편 전 정보예요.
        </span>
        <span className={styles.siblingBest}>불러오기를 누르면 새로 받아요.</span>
      </>
    );
  return (
    <>
      <span className={styles.siblingPower}>
        {!ready
          ? "\u00a0"
          : record?.combatPower == null
            ? "전투력 기록 없음"
            : `전투력 ${number(record.combatPower)}${now != null && Number.isFinite(seen) ? ` · ${relativeAgo(Math.max(0, now - seen))} 확인` : ""}`}
      </span>
      {/* The highest combat power seen (L19, the ranking's value). Its own
          line is always there, so a value arriving never moves the row; no
          record (a stopped character too, B5) reads the same either way. */}
      <span className={styles.siblingBest}>
        {!ready ? "\u00a0" : record?.bestCombatPower == null ? "최고 전투력 기록 없음" : `최고 전투력 ${number(record.bestCombatPower)}`}
      </span>
    </>
  );
}

/**
 * Roster titles (backend #123): what LOAKraken has seen equipped across the
 * same-server roster, in first-seen order. Never called acquisition order or
 * date; only equipped titles are recorded (PM wording).
 */
function RosterTitlesPanel({ name }: { name: string }) {
  const noteId = useId();
  const query = useQuery({
    queryKey: ["roster-titles", name],
    queryFn: ({ signal }) => fetchTitles(name, signal),
    staleTime: 5 * 60_000,
  });
  // How many seen rosters had each title worn (api #314, L13·K11), same
  // conditions as the 통계 '칭호' tab's defaults. The list waits for it so a
  // share never lands into a line already drawn (A6); without it, no share.
  const sharesOn = useContext(TitleStatsEnabled);
  const shares = useQuery({
    queryKey: ["title-equip", titleEquipQuery({})],
    queryFn: ({ signal }) => fetchTitleEquip(titleEquipQuery({}), signal),
    enabled: sharesOn,
    staleTime: 5 * 60_000,
    retry: false,
  });
  const shareOf = new Map((shares.data?.data.titles ?? []).map((title) => [title.title, title]));
  const fade = useCrossfade(query.isPending || (sharesOn && shares.isPending));
  const result = query.data?.data;
  const titles = result ? byObservedOrder(result.titles) : [];
  const groups = groupByDay(titles);
  return (
    <Panel
      title="원정대 칭호"
      wide
      meta={result ? `${titles.length}개 · 원정대 ${result.rosterCharacters}명 중 ${result.observedCharacters}명 기록` : undefined}
    >
      <p className={styles.titleNote} id={noteId}>
        <span>
          LOAKraken에서 처음 확인한 순서<span className={styles.srOnly}>.</span>
        </span>
        <span className={styles.titleInfo}>
          <InfoCircle size={13} aria-hidden="true" />
          장착한 칭호만 기록해요. 날짜는 획득일이 아니라 LOAKraken이 처음 확인한 날이에요
        </span>
      </p>
      {query.isPending || (sharesOn && shares.isPending) ? (
        <ProblemRoom subject="칭호 기록을">
          <p className={styles.muted} role="status">
            <InlineOrb /> 칭호 기록을 불러오고 있어요.
          </p>
        </ProblemRoom>
      ) : query.isError ? (
        <ProblemRoom subject="칭호 기록을">
          <QueryProblem error={query.error} onRetry={() => query.refetch()} subject="칭호 기록을" />
        </ProblemRoom>
      ) : titles.length === 0 ? (
        <ProblemRoom subject="칭호 기록을">
          <p className={styles.muted}>
            아직 확인한 칭호가 없어요. 원정대 캐릭터를 조회하면 그때 장착한 칭호가 기록돼요.
          </p>
        </ProblemRoom>
      ) : (
        // The list too sits in the problem's room: a list shorter than the loading room keeps it (PM-프론트 #2249 gate).
        <ProblemRoom subject="칭호 기록을">
        <ol ref={fade} className={styles.titleList} aria-describedby={noteId}>
          {groups.map((group, i) =>
            group.titles.length === 1 ? (
              <li key={group.day + group.titles[0].title}>
                <b>{i + 1}</b>
                <strong>{group.titles[0].title}</strong>
                <small>
                  처음 확인 {group.day} · {group.titles[0].recordedBy}
                  <TitleShare title={shareOf.get(group.titles[0].title)} />
                </small>
              </li>
            ) : (
              // Same day: these came in together, so no order inside (backend #176).
              <li key={group.day} className={styles.titleDay}>
                <b>{i + 1}</b>
                <span className={styles.titleDayHead}>
                  같은 날 확인 {group.titles.length}개 · {group.day}
                </span>
                <ul>
                  {group.titles.map((title) => (
                    <li key={title.title}>
                      <strong>{title.title}</strong>
                      <small>
                        {title.recordedBy}
                        <TitleShare title={shareOf.get(title.title)} />
                      </small>
                    </li>
                  ))}
                </ul>
              </li>
            ),
          )}
        </ol>
        </ProblemRoom>
      )}
    </Panel>
  );
}

/** " · 장착 원정대 32.26%": the share of seen rosters wearing it, when known. */
function TitleShare({ title }: { title: EquippedTitle | undefined }) {
  if (!title || title.equippedPercent == null) return null;
  return <> · 장착 원정대 {equipShare(title)}</>;
}

const ROSTER_VIEWS = [
  { id: "characters", label: "캐릭터" },
  { id: "titles", label: "칭호" },
  { id: "cards", label: "카드 기록" },
  { id: "receipt", label: "영수증" },
] as const;
type RosterView = (typeof ROSTER_VIEWS)[number]["id"];

/**
 * The roster tab picks one view at a time with the same pill tabs as the
 * stats screen (user 10-11: "원정대" means the character list first, so the
 * titles, card record and receipt are one choice away). The choice lives in
 * ?view= so it can be shared and survives going back; characters is the
 * default (no parameter), and the receipt follows its release flag.
 */
export function SiblingsTab({ data }: { data: Character }) {
  const receipt = useContext(ReceiptEnabled);
  const views = ROSTER_VIEWS.filter((item) => item.id !== "receipt" || receipt);
  const asked = useSearchParams().get("view");
  const view: RosterView = views.find((item) => item.id === asked)?.id ?? "characters";
  // Every view keeps the tallest one's room, so a shorter view (or its
  // loading line) does not pull the footer up (A7).
  const [viewRef, viewHeight] = useTallest();
  // A plain replaceState, synced into useSearchParams with no server render (web #2498, as the tab links): a
  // router.replace rendered the page on the server again and asked the backend for the character each time.
  const choose = (next: RosterView) => writeUrlParam("view", next === "characters" ? null : next);
  return (
    <div className={styles.layout}>
      <PillTabs
        aria-label="원정대 보기"
        listClassName={styles.rosterViews}
        value={view}
        onValueChange={(next) => choose(next as RosterView)}
        panels={
          <PillTabsPanel value={view} className={styles.rosterPanel}>
            <div ref={viewRef} style={viewHeight ? { minHeight: viewHeight } : undefined}>
              {view === "characters" ? (
                <RosterCharacters data={data} />
              ) : view === "titles" ? (
                <RosterTitlesPanel name={data.characterName} />
              ) : view === "cards" ? (
                <Panel title="카드 기록" wide>
                  <CardCollection name={data.characterName} />
                </Panel>
              ) : (
                <ReceiptPanel name={data.characterName} />
              )}
            </div>
          </PillTabsPanel>
        }
      >
        {views.map((item) => (
          <PillTab key={item.id} value={item.id}>
            {item.label}
          </PillTab>
        ))}
      </PillTabs>
    </div>
  );
}

const ROSTER_FRESH = 60_000;

function RosterCharacters({ data }: { data: Character }) {
  const embedded = data.siblings;
  const take = useHanded();
  const query = useQuery({
    queryKey: ["siblings", data.characterName],
    // The first fetch takes the server's own answer when it handed one on this load (handed-parts.tsx); else the network.
    queryFn: handedQueryFn(take, "siblings", ROSTER_FRESH, (signal) => fetchSiblings(data.characterName, signal)),
    enabled: embedded == null,
    retry: false,
    staleTime: ROSTER_FRESH,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  if (embedded != null)
    return embedded.length ? (
      <SiblingList siblings={embedded} current={data.characterName} />
    ) : (
      <Panel title="원정대" wide>
        <Empty state={data.coverage.siblings} />
      </Panel>
    );
  const result = query.data?.data;
  return (
    <>
      {query.isPending ? (
        <Panel title="원정대" wide>
          <ProblemRoom subject="원정대를">
            <p className={styles.muted} role="status">
              <InlineOrb /> 원정대를 불러오고 있어요.
            </p>
          </ProblemRoom>
        </Panel>
      ) : query.isError ? (
        <Panel title="원정대" wide>
          <ProblemRoom subject="원정대를">
            <QueryProblem error={query.error} onRetry={() => query.refetch()} subject="원정대를" />
          </ProblemRoom>
        </Panel>
      ) : result && result.siblings.length ? (
        <>
          <SiblingList
            siblings={result.siblings}
            current={data.characterName}
            // Under the lists, not over them: the first card sits higher at
            // 360 (v0.3.2), the time still right by the characters it is of.
            caption={
              <p className={styles.caption}>
                원정대 갱신 {kstTime(result.fetchedAt)}
                {result.refreshAvailableAt &&
                  ` · ${kstTime(result.refreshAvailableAt)} 이후 다시 갱신`}
              </p>
            }
          />
        </>
      ) : (
        <Panel title="원정대" wide>
          <ProblemRoom subject="원정대를">
            <p className={styles.muted}>원정대 캐릭터가 없어요.</p>
          </ProblemRoom>
        </Panel>
      )}
    </>
  );
}
