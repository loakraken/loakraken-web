"use client";

import { HubTabs } from "@/components/site/hub-tabs";

import { useEffect, useState, type CSSProperties } from "react";
import { ArrowLeft } from "@/components/ui/icons/arrow-left";
import { Coin } from "@/components/ui/icons/coin";
import Link from "next/link";
import { SiteHeader } from "@/components/site/site-header";
import { FpEnd } from "@/components/ui/fp-end";
import { SegmentedControl, SegmentedItem } from "@/components/ui/segmented-control";
import {
  CATEGORY_LABEL,
  DIFFICULTY_LABEL,
  RAID_DATA,
  STATUS_LABEL,
  formatGold,
  modeTotals,
  type Category,
  type Difficulty,
  type Mode,
  type Raid,
} from "@/lib/tools/raid-rewards";
import { RAID_DIFFICULTIES_CODEC, RAID_FILTER_CODEC, RAID_FILTERS } from "@/lib/tools/raid-url";
import { useUrlState } from "@/lib/tools/url-state";
import quote from "./material-quote.module.css";
import styles from "./raid-rewards.module.css";

const FILTERS = RAID_FILTERS;
const NO_DATA = "데이터 없음";

const gold = (value: number | null) => (value === null ? NO_DATA : formatGold(value));

// Every difficulty of a card draws the same table: the same columns, as many
// rows as the difficulty with the most gates (the rest held empty), fixed
// column widths. Switching difficulty then only changes text, never the
// card's size or where its cells sit (A7).
const showsMore = (mode: Mode) => mode.gates.some((g) => g.moreCost !== null) || mode.status === "UNVERIFIED";

function ModeTable({ raid, mode }: { raid: Raid; mode: Mode }) {
  const totals = modeTotals(mode);
  const hasMore = raid.modes.some(showsMore);
  const rows = Math.max(...raid.modes.map((m) => m.gates.length));
  return (
    <div className={styles.modeBody}>
      {/* Drawn once whole (data-fp-whole, A7 rest sweep): the status pill sits at the right end, so its word
          arriving grew it leftwards. */}
      <p className={styles.modeMeta} data-fp-whole="">
        <span>{`아이템 레벨 ${mode.minItemLevel} 이상`}</span>
        <span className={styles.status} data-status={mode.status}>
          {STATUS_LABEL[mode.status]}
        </span>
        <FpEnd />
      </p>
      <div className={styles.tableScroll}>
        <table className={styles.table}>
          <caption className={styles.sr}>
            {raid.shortName} {DIFFICULTY_LABEL[mode.difficulty]} 관문별 보상
          </caption>
          <colgroup>
            <col className={styles.colGate} />
            <col />
            <col />
            {hasMore && <col />}
          </colgroup>
          <thead>
            <tr>
              <th scope="col">관문</th>
              <th scope="col" className={styles.num}>
                클리어 골드
              </th>
              <th scope="col" className={styles.num}>
                그중 귀속
              </th>
              {hasMore && (
                <th scope="col" className={styles.num}>
                  더보기 비용
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {mode.gates.map((g) => (
              <tr key={g.gate}>
                <th scope="row">
                  {raid.category === "EXTREME" ? "보스 처치" : `${g.gate}관문`}
                </th>
                <td className={styles.num} data-empty={g.gold === null || undefined}>
                  {gold(g.gold)}
                </td>
                <td className={styles.num} data-empty={g.boundGold === null || undefined}>
                  {g.boundGold === 0 ? "—" : gold(g.boundGold)}
                </td>
                {hasMore && (
                  <td className={styles.num} data-empty={g.moreCost === null || undefined}>
                    {gold(g.moreCost)}
                  </td>
                )}
              </tr>
            ))}
            {Array.from({ length: rows - mode.gates.length }, (_, i) => (
              <tr key={`hold-${i}`} className={styles.holdRow} aria-hidden="true">
                <th>&nbsp;</th>
                <td>&nbsp;</td>
                <td>&nbsp;</td>
                {hasMore && <td>&nbsp;</td>}
              </tr>
            ))}
          </tbody>
          {/* The total row and the note line below are there for every
              difficulty (empty when unknown), so switching difficulty keeps
              the card's height (A7). */}
          {rows > 1 && (
            <tfoot>
              <tr>
                <th scope="row">합계</th>
                <td className={styles.num} data-empty={!totals || undefined}>
                  {totals ? formatGold(totals.gold) : NO_DATA}
                </td>
                <td className={styles.num} data-empty={!totals || undefined}>
                  {!totals ? NO_DATA : totals.boundGold ? formatGold(totals.boundGold) : "—"}
                </td>
                {hasMore && (
                  <td className={styles.num} data-empty={totals?.moreCost == null || undefined}>
                    {totals?.moreCost == null ? NO_DATA : formatGold(totals.moreCost)}
                  </td>
                )}
              </tr>
            </tfoot>
          )}
        </table>
      </div>
      <p className={styles.note}>
        {totals && totals.boundGold > 0
          ? totals.tradableGold === 0
            ? "전액 귀속 골드예요. 받은 캐릭터만 쓸 수 있어요."
            : `거래 가능한 골드 ${formatGold(totals.tradableGold)} · 귀속 골드는 받은 캐릭터만 쓸 수 있어요.`
          : ""}
      </p>
    </div>
  );
}

function RaidCard({
  raid,
  order,
  difficulty,
  setDifficulty,
}: {
  raid: Raid;
  order: number;
  difficulty: Difficulty | undefined;
  setDifficulty: (difficulty: Difficulty) => void;
}) {
  const mode = raid.modes.find((m) => m.difficulty === difficulty) ?? raid.modes[0];
  const groupName = `raid-${raid.id}`;
  return (
    <section
      className={`${styles.card} k-reveal`}
      style={{ "--i": order } as CSSProperties}
      aria-labelledby={`${groupName}-title`}
    >
      <div className={styles.cardHead}>
        <div>
          <p className={styles.category}>{CATEGORY_LABEL[raid.category]}</p>
          <h2 id={`${groupName}-title`} className={styles.title}>
            {raid.name}
          </h2>
          <p className={styles.facts}>
            {raid.players}인 · {raid.modes[0].gates.length}
            {raid.category === "EXTREME" ? "회 처치" : "관문"}
            {raid.rosterWeekly && " · 원정대 주 1회"}
            {raid.goldWithoutDesignation && " · 골드 지정과 무관하게 지급"}
            {raid.limitedTime && " · 기간제"}
          </p>
        </div>
      </div>
      {raid.modes.length > 1 && (
        <SegmentedControl
          className={styles.segment}
          aria-label={`${raid.shortName} 난이도`}
          value={mode.difficulty}
          onValueChange={(value) => setDifficulty(value as Difficulty)}
        >
          {raid.modes.map((m) => (
            <SegmentedItem key={m.difficulty} value={m.difficulty}>
              {DIFFICULTY_LABEL[m.difficulty]}
            </SegmentedItem>
          ))}
        </SegmentedControl>
      )}
      {/* A new difficulty draws a new table in the same space, instead of
          moving the old text as its width changes (A7). */}
      <ModeTable key={mode.difficulty} raid={raid} mode={mode} />
    </section>
  );
}

export function RaidRewardsTable() {
  // 모션 목록(레이드 보상): the cards enter once, 30ms apart (.k-reveal).
  // Once that is over, cards a filter brings back appear at once — a filter
  // is a frequent action and should not replay the entry.
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(true), 800);
    return () => clearTimeout(timer);
  }, []);
  // Kept in the address (M51, PM 총괄 11-21): reload and a shared link come back to the same filter and card picks.
  const [filter, setFilter] = useUrlState<Category | "ALL">("filter", "ALL", RAID_FILTER_CODEC);
  // Held here so a card a filter draws again keeps its difficulty.
  const [difficulties, setDifficulties] = useUrlState<Partial<Record<string, Difficulty>>>("difficulty", {}, RAID_DIFFICULTIES_CODEC);
  const raids = RAID_DATA.raids.filter((r) => filter === "ALL" || r.category === filter);
  const rules = RAID_DATA.rules;
  return (
    <div className={quote.page}>
      <a className={quote.skip} href="#raid-main">
        본문으로 건너뛰기
      </a>
      <SiteHeader />
      <main id="raid-main">
        <section className={quote.hero} aria-labelledby="raid-heading">
          <p className={quote.heroKicker}>레이드 · 보상</p>
          <h1 id="raid-heading">레이드 보상표</h1>
          <p className={quote.heroCopy}>관문별 골드와 더보기 비용, 공식 공지 기준.</p>
          <span className={quote.heroIcon} aria-hidden="true">
            <Coin size={18} />
          </span>
          <Link href="/" className={quote.back}>
            <ArrowLeft size={14} aria-hidden="true" /> 홈으로
          </Link>
          <HubTabs hub="raid" />
        </section>

        <div className={quote.band}>
          <div className={styles.workspace}>
            <section className={styles.rules} aria-labelledby="rules-heading">
              <h2 id="rules-heading" className={styles.rulesTitle}>
                골드 받는 규칙
              </h2>
              <ul>
                {/* Each line one text node: split, a number drawn first sat on another line until its words came (A7). */}
                <li>{`원정대에서 한 주에 ${rules.goldCharactersPerRoster}캐릭터까지 골드를 받아요.`}</li>
                <li>
                  {`엔드 콘텐츠 골드는 캐릭터마다 한 주에 ${rules.endContentGoldClearsPerCharacter}번까지예요.`}
                </li>
                <li>{`매주 ${rules.weeklyReset}에 초기화돼요.`}</li>
              </ul>
            </section>

            {/* Drawn once whole (data-fp-whole, A7 rest sweep): the chips wrapped onto new lines as later ones came in. */}
            <div className={styles.filters} role="group" aria-label="레이드 분류" data-fp-whole="">
              {FILTERS.map((f) => (
                <button
                  key={f}
                  type="button"
                  className={`${styles.chip} hit-44`}
                  aria-pressed={filter === f}
                  onClick={() => setFilter(f)}
                >
                  {f === "ALL" ? "전체" : CATEGORY_LABEL[f]}
                </button>
              ))}
              <FpEnd />
            </div>

            {/* A filter draws a new grid (keyed by it) instead of sliding the
                cards that stay, and the grid is at least a screen tall so the
                note and footer below never move into view (A7). */}
            <div className={styles.grid} key={filter} data-settled={settled || undefined}>
              {raids.map((raid, order) => (
                <RaidCard
                  key={raid.id}
                  raid={raid}
                  order={order}
                  difficulty={difficulties[raid.id]}
                  setDifficulty={(difficulty) => setDifficulties((prev) => ({ ...prev, [raid.id]: difficulty }))}
                />
              ))}
            </div>

            <p className={styles.footnote}>
              공식 공지·가이드에 나온 값만 적었어요. 공식 웹에 없는 값은
              &lsquo;{NO_DATA}&rsquo;로 두고, 확인되는 대로 채워요. 더보기 비용은 관문을 클리어한 뒤
              추가 보상을 받을 때 내는 골드예요.
            </p>
          </div>
        </div>
      </main>
      <footer className={quote.footer}>
        LOAKraken · 공식 공지 기준 자료
      </footer>
    </div>
  );
}
