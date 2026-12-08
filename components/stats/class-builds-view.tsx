"use client";

import { startTransition, useEffect, useId, useOptimistic, useRef, useState } from "react";
import Link from "next/link";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { SiteHeader } from "@/components/site/site-header";
import { useTallest } from "@/components/ui/use-tallest";
import { countdownText, retryLabel } from "@/lib/api/rate-limit";
import { pendingProps } from "@/lib/api/pending";
import { useRateLimit } from "@/lib/api/use-rate-limit";
import { CloseCircle } from "@/components/ui/icons/close-circle";
import { TickCircle } from "@/components/ui/icons/tick-circle";
import { DataTable } from "@/components/ui/data-table";
import {
  BUILD_DAYS,
  MAX_FIXES,
  dropGoneStats,
  goneStatsText,
  statsInPlay,
  classBuildTopKey,
  classBuildsKey,
  classBuildsSearch,
  fixCount,
  fixItems,
  hasFix,
  hiddenText,
  toggleFix,
  type BuildFix,
  coreComboLabel,
  coreOwnName,
  coreSlotTitle,
  pickSkill,
  tripodTiers,
  type ClassBuilds,
  type ClassBuildDetails,
  type ClassBuildHidden,
  type ClassBuildsQuery,
  type FixItem,
  type FixPoint,
} from "@/lib/stats/class-builds";
import { fetchClassBuilds, fetchClassBuildTop, StatsQueryError } from "@/lib/stats/client";
import { whole } from "@/lib/stats/model";
import quote from "@/components/tools/material-quote.module.css";
import styles from "./stats.module.css";
import own from "./class-builds.module.css";
import { EngravingIcon } from "@/components/ui/engraving-icon";
import { BasisNote } from "./basis-note";
import { BuildCompare } from "./build-compare";
import { FpEnd } from "@/components/ui/fp-end";
import { OverflowRow } from "@/components/ui/overflow-row";
import { Select } from "@/components/ui/select";
import type { WebRemovable } from "@/lib/removed-kinds";
import { lazyDateFormat } from "@/lib/time/lazy-format";

/** Nothing removed (WEB_REMOVED_KINDS empty or unset). */
const NO_REMOVED: readonly WebRemovable[] = [];
const NO_GONE: readonly string[] = [];

const kst = lazyDateFormat("ko-KR", {
  timeZone: "Asia/Seoul",
  month: "long",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});
const percent = (value: number | null | undefined) =>
  value == null ? "-" : `${value.toLocaleString("ko-KR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;

type Row = { label: string; count: number; share: number | null; fix?: FixItem };

/** A bar row's columns: name, bar, share, count (a fixed row marked, an engraving row with its icon). */
const rowCells = (row: Row, unit: string, fixed = false, icons = false) => (
  <>
    <span className={own.label}>
      {fixed && <TickCircle size={14} className={own.fixMark} aria-hidden="true" />}
      {icons && <EngravingIcon name={row.label} size={18} className={own.engravingIcon} />}
      {row.label}
    </span>
    <span className={own.track} aria-hidden="true">
      <i style={{ transform: `scaleX(${Math.min(100, row.share ?? 0) / 100})` }} />
    </span>
    <b>{percent(row.share)}</b>
    <small>
      {whole(row.count)}
      {unit}
    </small>
  </>
);

/** 고정 (M26 stage 2): what is fixed now and how to change it, shared by every section. */
type Fixing = { fix: BuildFix | undefined; onFix: (item: FixItem) => void };

/** One section: a definition line, share bars and what was hidden; rows that can be fixed are buttons. */
function Section({
  title,
  definition,
  rows,
  hidden,
  people,
  note,
  unit = "명",
  wrap = false,
  fixing,
  icons = false,
}: {
  title: string;
  definition?: string;
  rows: Row[];
  hidden?: ClassBuildHidden | null;
  /** Whether a cell counts each character once (then the hidden sum is people). */
  people: boolean;
  note?: string | null;
  unit?: string;
  /** Long names that are the point (engraving sets, card sets) wrap instead of cutting off. */
  wrap?: boolean;
  fixing?: Fixing;
  /** Rows named by one engraving each: its icon before the name (user 11-08). */
  icons?: boolean;
}) {
  const hide = hiddenText(hidden, people);
  const headingId = useId();
  const full = fixCount(fixing?.fix) >= MAX_FIXES;
  const cells = (row: Row) => rowCells(row, unit, !!row.fix && hasFix(fixing?.fix, row.fix), icons);
  return (
    <section className={own.section} aria-labelledby={headingId}>
      <h2 id={headingId}>{title}</h2>
      {definition && <p className={own.definition}>{definition}</p>}
      {rows.length ? (
        <ol className={own.bars} data-wrap={wrap || undefined} data-icons={icons || undefined} data-fixable={(fixing && rows.some((row) => row.fix)) || undefined}>
          {rows.map((row) => {
            if (!row.fix || !fixing) return <li key={row.label}>{cells(row)}</li>;
            const fixed = hasFix(fixing.fix, row.fix);
            // Past three, an unfixed row cannot be pressed and says why (not by colour alone).
            const blocked = !fixed && full;
            const item = row.fix;
            return (
              <li key={row.label}>
                <button
                  type="button"
                  className={own.fixRow}
                  aria-pressed={fixed}
                  aria-disabled={blocked || undefined}
                  // The row's numbers in its name too (a11y audit 12-02, P2): the name replaces the content, so a
                  // name of the action alone left the share and count unread. The action first, then what is seen.
                  aria-label={`${row.label} 고정${row.share != null ? `, ${percent(row.share)}` : ""}, ${whole(row.count)}${unit}${blocked ? " — 고정은 3개까지예요" : ""}`}
                  title={blocked ? "고정은 3개까지예요" : fixed ? "누르면 고정을 풀어요" : "이 세팅을 쓰는 캐릭터만 남겨 다시 세요"}
                  onClick={() => !blocked && fixing.onFix(item)}
                >
                  {cells(row)}
                </button>
              </li>
            );
          })}
        </ol>
      ) : (
        <p className={styles.muted}>보여 드릴 칸이 아직 없어요.</p>
      )}
      {(hide || note) && <p className={own.foot}>{[note, hide].filter(Boolean).join(" · ")}</p>}
    </section>
  );
}

const names = (
  cells: { name: string; count: number; share?: number | null }[] | undefined,
  fix?: (name: string) => FixItem | undefined,
): Row[] => (cells ?? []).map((cell) => ({ label: cell.name, count: cell.count, share: cell.share ?? null, fix: fix?.(cell.name) }));
const values = (
  cells: { value: number; count: number; share?: number | null }[] | undefined,
  label: (value: number) => string,
  fix?: (value: number) => FixItem | undefined,
): Row[] =>
  (cells ?? []).map((cell) => ({ label: label(cell.value), count: cell.count, share: cell.share ?? null, fix: fix?.(cell.value) }));

/** From the whole class sample whatever the filter, so it stands even when the filter's sample is short. */
function ClassEngravings({ data }: { data: ClassBuilds }) {
  return (
    <Section
      title="직업 각인"
      definition={data.definitions?.classEngravings}
      rows={names(data.classEngravings?.cells)}
      hidden={data.classEngravings?.hidden}
      people
      icons
    />
  );
}

/** The skill cards' name in the list below; 2부 day (SKILL_RUNE) without '룬'. */
const SKILLS_UPCOMING = "스킬 · 트라이포드 · 룬";
const skillsUpcoming = (runes: boolean) => (runes ? SKILLS_UPCOMING : "스킬 · 트라이포드");

/** The sections a filter with enough sample shows, by name (Sections below, after 직업 각인). */
const SECTION_NAMES = [
  "각인 조합",
  "각인 채용률",
  "주력 전투 특성",
  "아크 패시브 진화",
  "아크 패시브 깨달음",
  "아크 패시브 도약",
  "카드 세트",
  "피해 증가 보석",
  "재사용 대기시간 감소 보석",
  "팔찌 전투 특성",
  "아크 그리드 코어",
  SKILLS_UPCOMING,
] as const;

/** The ark passive trees 2부 removes (WEB_REMOVED_KINDS EVOLUTION / LEAP): their sections are not drawn. 깨달음 stays. */
const goneTrees = (removed: readonly WebRemovable[]) => ({
  evolution: removed.includes("EVOLUTION"),
  leap: removed.includes("LEAP"),
});

/** The api's points definition names all three trees ('진화·깨달음·도약 포인트 값별 인원'): on 2부 day only the trees still shown. */
const TREES = "진화·깨달음·도약";
const pointsDefinition = (text: string | undefined, gone: ReturnType<typeof goneTrees>) =>
  text?.replace(TREES, [!gone.evolution && "진화", "깨달음", !gone.leap && "도약"].filter(Boolean).join("·"));

/**
 * A short sample's room (held at a screen's height) is not left blank: the
 * sections that come once the sample is enough, by name, as quiet cards.
 * Compact, so they fit the held room at 360 without growing it.
 */
function UpcomingSections({ removed }: { removed: readonly WebRemovable[] }) {
  const gone = goneTrees(removed);
  const runes = !removed.includes("SKILL_RUNE");
  const cards = !removed.includes("CARD");
  const names = SECTION_NAMES.filter(
    (name) =>
      !(gone.evolution && name === "아크 패시브 진화") &&
      !(gone.leap && name === "아크 패시브 도약") &&
      !(!cards && name === "카드 세트"),
  ).map((name) => (name === SKILLS_UPCOMING ? skillsUpcoming(runes) : name));
  return (
    <ul className={own.upcoming} aria-label="표본이 모이면 보여 드릴 항목">
      {names.map((name) => (
        // Drawn once whole (data-fp-whole, A7 rest sweep): the card centres its two lines, so the second arriving moved the name up.
        <li key={name} data-fp-whole="">
          <b>{name}</b>
          <small>표본이 모이면 보여요</small>
          <FpEnd />
        </li>
      ))}
    </ul>
  );
}

/** The skill the detail card shows (`?skill=`), held by the page: the sections are drawn anew per answer. */
type SkillPick = { skill: string | undefined; onSkill: (skill: string) => void };

function Sections({
  data,
  fixing,
  removed,
  picking,
}: {
  data: ClassBuilds;
  fixing: Fixing;
  removed: readonly WebRemovable[];
  picking: SkillPick;
}) {
  const d = data.definitions ?? {};
  const ap = data.arkPassivePoints;
  // 2부 day: a removed tree's section is not drawn; the points' definition goes with the first tree shown.
  const gone = goneTrees(removed);
  const point = (kind: FixPoint) => (value: number) => ({ kind, value }) as FixItem;
  // The stats this answer counts (2부: three), which is also the order a tie is broken in.
  const stats = statsInPlay(data);
  const isStat = (name: string) => stats.includes(name);
  return (
    <div className={own.grid}>
      <ClassEngravings data={data} />
      <Section
        title="각인 조합"
        definition={d.engravingCombos}
        rows={(data.engravingCombos?.cells ?? []).map((cell) => ({
          label: cell.engravings.join(" · "),
          count: cell.count,
          share: cell.share ?? null,
        }))}
        hidden={data.engravingCombos?.hidden}
        people
        wrap
      />
      <Section
        title="각인 채용률"
        definition={d.engravings}
        rows={names(data.engravings?.cells, (value) => ({ kind: "engraving", value }))}
        hidden={data.engravings?.hidden}
        people={false}
        fixing={fixing}
        icons
      />
      <Section
        title="주력 전투 특성"
        definition={d.topStats}
        rows={names(data.topStats?.cells, (value) => (isStat(value) ? { kind: "topStat", value } : undefined))}
        fixing={fixing}
        hidden={data.topStats?.hidden}
        people
        note={data.topStats && data.topStats.ties > 0 ? `가장 큰 특성이 둘 이상인 ${whole(data.topStats.ties)}명은 ${stats.join("→")} 순으로 골랐어요` : null}
      />
      {!gone.evolution && (
        <Section
          title="아크 패시브 진화"
          definition={pointsDefinition(d.arkPassivePoints, gone)}
          rows={values(ap?.evolution?.cells, (v) => `${whole(v)} 포인트`, point("evolution"))}
          hidden={ap?.evolution?.hidden}
          people
          fixing={fixing}
        />
      )}
      <Section
        title="아크 패시브 깨달음"
        definition={gone.evolution ? pointsDefinition(d.arkPassivePoints, gone) : undefined}
        rows={values(ap?.enlightenment?.cells, (v) => `${whole(v)} 포인트`, point("enlightenment"))}
        hidden={ap?.enlightenment?.hidden}
        people
        fixing={fixing}
      />
      {!gone.leap && (
        <Section
          title="아크 패시브 도약"
          rows={values(ap?.leap?.cells, (v) => `${whole(v)} 포인트`, point("leap"))}
          hidden={ap?.leap?.hidden}
          people
          fixing={fixing}
        />
      )}
      {/* CARD (2부 extension, only if the update note removes cards): no 카드 세트 section. */}
      {!removed.includes("CARD") && (
        <Section
          title="카드 세트"
          definition={d.cardSets}
          rows={(data.cardSets?.cells ?? []).map((cell) => ({
            label: `${cell.set} ${cell.pieces}세트${cell.awakening != null ? ` · 각성 ${cell.awakening}` : ""}`,
            count: cell.count,
            share: cell.share ?? null,
            // Fixed by the set's name (any size and awakening), as the backend fixes it.
            fix: { kind: "cardSet", value: cell.set },
          }))}
          hidden={data.cardSets?.hidden}
          people
          wrap
          fixing={fixing}
        />
      )}
      <Section
        title="피해 증가 보석"
        definition={d.gems}
        rows={values(data.gems?.damage?.cells, (v) => `${v}레벨`)}
        hidden={data.gems?.damage?.hidden}
        people={false}
        unit="개"
      />
      <Section
        title="재사용 대기시간 감소 보석"
        rows={values(data.gems?.cooldown?.cells, (v) => `${v}레벨`)}
        hidden={data.gems?.cooldown?.hidden}
        people={false}
        unit="개"
      />
      <Section
        title="팔찌 전투 특성"
        definition={d.braceletStats}
        rows={names(data.braceletStats?.cells, (value) => (isStat(value) ? { kind: "bracelet", value } : undefined))}
        hidden={data.braceletStats?.hidden}
        people={false}
        fixing={fixing}
        note={[
          `아이템 레벨 ${whole(Number(data.braceletItemLevelMin))} 이상`,
          data.braceletStats && data.braceletStats.unread > 0 ? `팔찌를 못 읽은 ${whole(data.braceletStats.unread)}명 제외` : null,
        ]
          .filter(Boolean)
          .join(" · ")}
      />
      <CoreSections details={data.details} />
      <SkillSections details={data.details} runes={!removed.includes("SKILL_RUNE")} picking={picking} />
    </div>
  );
}

/**
 * 스킬 (PM 총괄 12-02 (c)): which skills are raised to level 2 or more, and for one skill at a time its tripods by tier
 * and its runes — from details, so on the same filters and item-level band as every card above, and only the api's
 * cells (its 5-person minimum, the rest on the hidden line). While details is short (COLLECTING) both cards say the
 * sample is coming, never zeros. 2부 day (WEB_REMOVED_KINDS SKILL_RUNE, notice 13608): no 룬 part; the tripods stay.
 */
function SkillSections({ details, runes, picking }: { details: ClassBuildDetails | undefined; runes: boolean; picking: SkillPick }) {
  if (!details) return null;
  const detailTitle = runes ? "스킬별 트라이포드 · 룬" : "스킬별 트라이포드";
  if (details.status !== "READY")
    return (
      <>
        {["스킬 채용", detailTitle].map((title) => (
          <section key={title} className={own.section} aria-label={title}>
            <h2>{title}</h2>
            <p className={styles.muted}>표본이 모이면 보여요</p>
          </section>
        ))}
      </>
    );
  return (
    <>
      <Section
        title="스킬 채용"
        definition="스킬 레벨을 2 이상 올린 캐릭터 비율이에요. 한 캐릭터가 여러 스킬에 들어요."
        rows={names(details.skills.cells)}
        hidden={details.skills.hidden}
        people={false}
        note={`스킬 정보를 읽은 캐릭터 ${whole(details.skills.known)}명으로 셌어요.`}
      />
      <SkillDetailSection title={detailTitle} list={details.skillDetails} runes={runes} picking={picking} />
    </>
  );
}

/**
 * One skill's tripods and runes, the skill chosen in a list (the skills' order). Every skill's panel is drawn in one
 * grid cell and only the chosen one is visible, so the card is as tall as the tallest skill whatever is chosen:
 * choosing another moves nothing below.
 */
function SkillDetailSection({
  title,
  list,
  runes,
  picking,
}: {
  title: string;
  list: ClassBuildDetails["skillDetails"];
  runes: boolean;
  picking: SkillPick;
}) {
  const headingId = useId();
  const selectId = useId();
  const shown = pickSkill(list, picking.skill);
  return (
    <section className={own.section} aria-labelledby={headingId}>
      <h2 id={headingId}>{title}</h2>
      {shown ? (
        <>
          <span className={own.skillPick}>
            <label htmlFor={selectId}>스킬</label>
            <Select
              id={selectId}
              value={shown.skill}
              onValueChange={(skill) => picking.onSkill(skill)}
              items={list.map((detail) => ({ value: detail.skill, label: detail.skill }))}
            />
          </span>
          <div className={own.skillPanels}>
            {list.map((detail) => (
              <SkillPanel key={detail.skill} detail={detail} runes={runes} shown={detail === shown} />
            ))}
          </div>
        </>
      ) : (
        <p className={styles.muted}>보여 드릴 칸이 아직 없어요.</p>
      )}
    </section>
  );
}

function SkillPanel({ detail, runes, shown }: { detail: ClassBuildDetails["skillDetails"][number]; runes: boolean; shown: boolean }) {
  const tiers = tripodTiers(detail.tripods.cells);
  const bars = (rows: Row[]) =>
    rows.length ? (
      <ol className={own.bars}>
        {rows.map((row) => (
          <li key={row.label}>{rowCells(row, "명")}</li>
        ))}
      </ol>
    ) : (
      <p className={styles.muted}>보여 드릴 칸이 아직 없어요.</p>
    );
  const tripodsHidden = hiddenText(detail.tripods.hidden, false);
  const runesHidden = hiddenText(detail.runes.hidden, true);
  return (
    <div data-shown={shown || undefined} inert={!shown}>
      {tiers.length ? (
        tiers.map((tier) => (
          <div key={tier.title}>
            <h3 className={own.sub}>{tier.title}</h3>
            {bars(names(tier.cells))}
          </div>
        ))
      ) : (
        <>
          <h3 className={own.sub}>트라이포드</h3>
          {bars([])}
        </>
      )}
      {tripodsHidden && <p className={own.foot}>{tripodsHidden}</p>}
      {runes && (
        <>
          <h3 className={own.sub}>룬</h3>
          {bars(names(detail.runes.cells))}
          {runesHidden && <p className={own.foot}>{runesHidden}</p>}
        </>
      )}
      <p className={own.foot}>
        이 스킬을 2레벨 이상 올린 캐릭터 {whole(detail.users)}명으로 셌어요.{runes && " 룬을 끼지 않은 캐릭터도 이 수에 들어요."}
      </p>
    </div>
  );
}

/**
 * 아크 그리드 코어 (api #1283, PM 총괄 12-02 (b)): the combinations and each of the 6 slots, from details (counted only
 * on the characters whose core names were read; the same filters and item-level band as every section above). While
 * details is short (COLLECTING) each card says the sample is coming, never zeros. An api without details: nothing.
 */
function CoreSections({ details }: { details: ClassBuildDetails | undefined }) {
  if (!details) return null;
  const titles = ["아크 그리드 코어 조합", ...details.arkGridCores.map(coreSlotTitle)];
  if (details.status !== "READY")
    return (
      <>
        {(details.arkGridCores.length ? titles : ["아크 그리드 코어 조합", ...CORE_SLOTS]).map((title) => (
          <section key={title} className={own.section} aria-label={title}>
            <h2>{title}</h2>
            <p className={styles.muted}>표본이 모이면 보여요</p>
          </section>
        ))}
      </>
    );
  // An api before #1283 sends no combinations: the slots alone (the note moves to the first of them).
  const combos = details.arkGridCoreCombos as ClassBuildDetails["arkGridCoreCombos"] | undefined;
  // The card's own denominator (#2237 review P2, PM 총괄 (a)): the characters it was counted over — the combinations'
  // known, or the slot's own known on an api without them. Not detailedSamples (every saved sample, some with no core
  // read) and no share: one number, the one the counts are out of.
  const read = (known: number) => `코어 이름을 읽은 캐릭터 ${whole(known)}명으로 셌어요.`;
  return (
    <>
      {combos && (
        <Section
          title="아크 그리드 코어 조합"
          rows={combos.cells.map((cell) => ({ label: coreComboLabel(cell.cores), count: cell.count, share: cell.share ?? null }))}
          hidden={combos.hidden}
          people
          wrap
          note={read(combos.known)}
        />
      )}
      {details.arkGridCores.map((slot, i) => (
        <Section
          key={`${slot.kind}-${slot.position}`}
          title={coreSlotTitle(slot)}
          rows={slot.cells.map((cell) => ({ label: coreOwnName(cell.name), count: cell.count, share: cell.share ?? null }))}
          hidden={slot.hidden}
          people
          wrap
          note={!combos && i === 0 ? read(slot.known) : null}
        />
      ))}
    </>
  );
}

/** The six slot titles in the api's order, for a short details answer that sends no slots yet. */
const CORE_SLOTS = ["질서", "혼돈"].flatMap((kind) => ["해", "달", "별"].map((position) => coreSlotTitle({ kind, position })));

/**
 * What is fixed, each freed on its own, or all at once. One line high from the
 * first paint (a hint when nothing is fixed) and scrolled sideways rather than
 * wrapped, so fixing or freeing never moves the sections under it (A7).
 */
function FixBar({
  fixing,
  onClear,
  population,
  gone,
}: {
  fixing: Fixing;
  onClear: () => void;
  population: number | null;
  /** Stat fixes the game update took away (2부), said in the bar's one line, never a silent empty count. */
  gone: readonly string[];
}) {
  const items = fixItems(fixing.fix);
  const bar = useRef<HTMLDivElement>(null);
  // The pressed chip goes away: keep the focus in the bar rather than losing it.
  const free = (act: () => void) => {
    act();
    bar.current?.focus({ preventScroll: true });
  };
  return (
    <>
      {/* Read out when a stat fix is taken away after the answer comes (the bar itself is not live: every chip change
          would be read). Out of the flow, so the bar's one line does not move. */}
      <p className={styles.srOnly} role="status">
        {gone.length ? goneStatsText(gone) : ""}
      </p>
      {/* Wider than the line: scrolls sideways (OverflowRow: ‹ › on a mouse, drag). */}
    <OverflowRow>
      <div ref={bar} className={own.fixBar} role="group" aria-label="고정한 세팅" tabIndex={-1}>
        {/* Drawn anew for each set of fixes: chips sliding over to fill a freed
            one's place counted as moving (A7); new chips are just drawn. */}
        <span key={[...items.map((item) => `${item.kind}-${item.value}`), ...gone].join("|")} className={own.fixItems}>
          {items.length ? (
            <>
              {items.map((item) => (
                <button
                  key={`${item.kind}-${item.value}`}
                  type="button"
                  className={own.fixChip}
                  aria-label={`${item.label} 고정 풀기`}
                  onClick={() => free(() => fixing.onFix(item))}
                >
                  {item.label}
                  <CloseCircle size={14} aria-hidden="true" />
                </button>
              ))}
              <button type="button" className={own.fixClear} onClick={() => free(onClear)}>
                모두 풀기
              </button>
              <span className={own.fixNote}>
                {population != null ? `이 세팅을 쓰는 ${whole(population)}명으로 다시 셌어요` : "이 세팅을 쓰는 캐릭터로 다시 세요"}
                {items.length >= MAX_FIXES ? " · 고정은 3개까지" : ""}
                {gone.length ? ` · ${goneStatsText(gone)}` : ""}
              </span>
            </>
          ) : gone.length ? (
            <span className={own.fixHint}>{goneStatsText(gone)}</span>
          ) : (
            <span className={own.fixHint}>세팅을 누르면 그 세팅을 쓰는 캐릭터만 남겨 다시 세요(3개까지)</span>
          )}
        </span>
      </div>
    </OverflowRow>
    </>
  );
}

const day = lazyDateFormat("ko-KR", { timeZone: "Asia/Seoul", month: "numeric", day: "numeric" });
/** "10.15": the short date the 확인 column has room for whole ("10. 15." was cut, A37). */
const shortDay = (at: string) => {
  const parts = day.formatToParts(new Date(at));
  return `${parts.find((p) => p.type === "month")?.value}.${parts.find((p) => p.type === "day")?.value}`;
};

/**
 * 이 세팅을 쓰는 상위 30명 (api #503): the highest observed combat power among
 * the characters the conditions and fixes keep. Held at its tallest, redrawn
 * per answer, so another fix's list lands without moving the page (A7).
 */
function TopCharacters({ query }: { query: ClassBuildsQuery }) {
  const top = useQuery({
    queryKey: classBuildTopKey(query),
    queryFn: ({ signal }) => fetchClassBuildTop(query, signal),
    staleTime: 5 * 60_000,
    placeholderData: keepPreviousData,
    retry: false,
  });
  const [ref, height] = useTallest();
  const data = top.data?.data;
  const headingId = useId();
  return (
    <section className={own.top} aria-labelledby={headingId}>
      <h2 id={headingId}>이 세팅을 쓰는 상위 30명</h2>
      <p className={own.definition}>
        조건{fixCount(query.fix) ? "과 고정한 세팅" : ""}에 맞는 캐릭터를 LOAKraken이 마지막으로 확인한 전투력 높은 순으로 보여 드려요.
      </p>
      <div ref={ref} style={height ? { minHeight: height } : undefined} {...pendingProps(top)}>
        {top.isError && !data ? (
          <p className={styles.muted}>목록을 불러오지 못했어요. 잠시 뒤 새로 고쳐 주세요.</p>
        ) : !data ? (
          <p className={styles.muted} role="status">
            목록을 불러오고 있어요…
          </p>
        ) : data.meta.sampleStatus === "COLLECTING" || !data.rows.length ? (
          <p key={top.dataUpdatedAt} className={styles.muted}>
            이 조건의 캐릭터가 {whole(data.meta.minSample)}명보다 적어 목록을 보여 드리지 않아요.
          </p>
        ) : (
          // Its own name (a11y audit 12-02): the section around it is already '이 세팅을 쓰는 상위 30명', and two
          // landmarks of one name read the same place twice.
          <DataTable label="이 세팅을 쓰는 상위 30명 표" className={own.topTable}>
            <colgroup>
              {/* Room for each header and value whole, padding included (A37):
                  only the name column may cut, with its full name on hover. */}
              <col style={{ width: "4em" }} />
              <col />
              <col style={{ width: "6em" }} />
              <col style={{ width: "7em" }} />
              <col style={{ width: "7.5em" }} />
              <col style={{ width: "5em" }} />
            </colgroup>
            <thead>
              <tr>
                <th scope="col">순위</th>
                <th scope="col" className={own.left}>
                  캐릭터
                </th>
                <th scope="col" className={own.left}>
                  서버
                </th>
                <th scope="col">아이템 레벨</th>
                <th scope="col">전투력</th>
                <th scope="col">확인</th>
              </tr>
            </thead>
            <tbody key={top.dataUpdatedAt}>
              {data.rows.map((row) => (
                <tr key={`${row.rank}-${row.characterName}`}>
                  <td>{row.rank}</td>
                  <th scope="row" className={own.left}>
                    {/* A long name ends in "…" (the cell): the full one on hover. */}
                    <Link href={`/character/${encodeURIComponent(row.characterName)}`} title={row.characterName}>
                      {row.characterName}
                    </Link>
                  </th>
                  <td className={own.left}>{row.serverName}</td>
                  <td>{row.itemLevel.toLocaleString("ko-KR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                  <td>{row.combatPower.toLocaleString("ko-KR", { maximumFractionDigits: 2 })}</td>
                  <td>{row.observedAt ? shortDay(row.observedAt) : "-"}</td>
                </tr>
              ))}
            </tbody>
          </DataTable>
        )}
      </div>
    </section>
  );
}

/**
 * The condition buttons (직업 각인 · 최근 확인). A press shows its button pressed at once — this small form is all the
 * press's own frame draws — and the page's new conditions render in a transition after it, so the sections' redraw
 * never holds the press (perf pass 12-02: '7일' was 232–248 ms to the next paint on a slow phone).
 */
function BuildFilters({
  query,
  engravings,
  onApply,
}: {
  query: ClassBuildsQuery;
  engravings: string[];
  onApply: (patch: Partial<ClassBuildsQuery>) => void;
}) {
  type Shown = Pick<ClassBuildsQuery, "activeDays" | "classEngraving">;
  const [shown, show] = useOptimistic<Shown, Partial<Shown>>(
    { activeDays: query.activeDays, classEngraving: query.classEngraving },
    (current, patch) => ({ ...current, ...patch }),
  );
  const press = (patch: Partial<Shown>) =>
    startTransition(() => {
      show(patch);
      onApply(patch);
    });
  return (
    // Drawn once whole (data-fp-whole, A7 rest sweep): the segments size the row together, and each later button grew it.
    <form className={styles.filters} onSubmit={(e) => e.preventDefault()} aria-label="직업 통계 조건" data-fp-whole="">
      <span className={styles.segment} role="group" aria-label="직업 각인">
        <button type="button" aria-pressed={!shown.classEngraving} onClick={() => press({ classEngraving: undefined })}>
          전체
        </button>
        {engravings.map((name) => (
          <button key={name} type="button" aria-pressed={shown.classEngraving === name} onClick={() => press({ classEngraving: name })}>
            {name}
          </button>
        ))}
      </span>
      <span className={styles.segment} role="group" aria-label="최근 확인">
        {BUILD_DAYS.map((days) => (
          <button key={days} type="button" aria-pressed={shown.activeDays === days} onClick={() => press({ activeDays: days })}>
            {`${days}일`}
          </button>
        ))}
      </span>
      <FpEnd />
    </form>
  );
}

/**
 * 직업 상세 (api #468, checklist M12): one class's builds over LOAKraken's
 * sample — class engravings, engraving sets, engravings, ark passive points,
 * gems, card sets, the main stat and bracelet stats. Every number says its
 * sample; cells too small are hidden and said so (never as people when a
 * character counts in several cells).
 */
export function ClassBuildsView({
  initial,
  compare,
  compareMissing = false,
  removed = NO_REMOVED,
  initialSkill,
  initialGone = NO_GONE,
}: {
  initial: ClassBuildsQuery;
  /** 2부: stat fixes the server already took out of an old link (the answer no longer lists them); said from the first HTML. */
  initialGone?: readonly string[];
  /** The skill the address names (`?skill=`) for the tripods · runes card; not part of the api request. */
  initialSkill?: string;
  /** WEB_REMOVED_KINDS (2부 day): EVOLUTION / LEAP drop those trees' sections; 깨달음 stays. */
  removed?: readonly WebRemovable[];
  /** 대세 빌드 비교 (M26): this character's setting beside the most chosen ones. */
  compare?: string | null;
  /** The server already found no record of that character (not asked again). */
  compareMissing?: boolean;
}) {
  const [query, setQuery] = useState<ClassBuildsQuery>(initial);
  const latest = useRef(initial);
  const builds = useQuery({
    queryKey: classBuildsKey(query),
    queryFn: ({ signal }) => fetchClassBuilds(query, signal),
    staleTime: 5 * 60_000,
    placeholderData: keepPreviousData,
    retry: false,
  });
  const limit = useRateLimit(builds.error);
  const data = builds.data?.data;
  const meta = data?.meta;
  const collecting = meta?.sampleStatus === "COLLECTING";
  // Whether the first answer (in the first HTML) was a short sample: only then
  // is there no tallest height yet to hold the sections' room.
  const [startedShort] = useState(collecting);
  // The filter's sample can be short while the whole class is not (api #468).
  const classEngravingsShown = data?.classEngravingStatus === "READY" && !!data.classEngravings?.cells.length;
  // Another filter's shorter sections keep the room (A7).
  const [sectionsRef, sectionsHeight] = useTallest();
  // The comparison keeps its tallest too: another filter may list fewer rows.
  const [compareRef, compareHeight] = useTallest();
  const [noticeRef, noticeHeight] = useTallest();

  // The tripods · runes card's skill: in the address so it links, written in place (no navigation, no refetch).
  const [skill, setSkill] = useState(initialSkill);
  const picking: SkillPick = {
    skill,
    onSkill: (next) => {
      setSkill(next);
      const url = new URL(window.location.href);
      url.searchParams.set("skill", next);
      window.history.replaceState(window.history.state, "", url);
    },
  };
  function apply(patch: Partial<ClassBuildsQuery>) {
    const next = { ...latest.current, ...patch };
    latest.current = next;
    setQuery(next);
    const params = classBuildsSearch(next);
    // The comparison stays on while the filters change.
    if (compare) params.set("character", compare);
    // So does the chosen skill (shown again when the new answer has it).
    if (skill) params.set("skill", skill);
    const search = params.toString();
    // Written in place (perf pass 12-02, as the stats screen #1135): router.replace re-rendered this dynamic page on the
    // server — the api asked again and the whole tree reconciled — for an address nothing here reads back.
    const url = new URL(window.location.href);
    url.search = search;
    window.history.replaceState(window.history.state, "", url);
  }
  // The class engravings come from the whole class sample, the same under any filter.
  const engravings = (data?.classEngravings?.cells ?? []).map((cell) => cell.name);
  // 2부: a stat fix the answer no longer counts (an old link's 제압) is taken out, asked again without it, and said in the
  // fix bar until the fixes are changed. An older api sends no list: nothing changes.
  const inPlay = data?.combatStats;
  const [goneStats, setGoneStats] = useState<readonly string[]>(initialGone);
  // The server counted without them; the address still names them until it is written here (no refetch: same query).
  useEffect(() => {
    if (initialGone.length) apply({});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    const { fix, gone } = dropGoneStats(latest.current.fix, inPlay);
    if (!gone.length) return;
    setGoneStats(gone);
    apply({ fix });
    // apply reads the latest query from its ref; only a new answer's stats decide.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inPlay]);
  // 고정: kept in the address like the filters; no fix left reads as none.
  const fixing: Fixing = {
    fix: query.fix,
    onFix: (item) => {
      const next = toggleFix(latest.current.fix, item);
      setGoneStats([]);
      apply({ fix: fixCount(next) ? next : undefined });
    },
  };
  // An old link's fix this class's statistics do not have (400): said, with the way out.
  const unknownFix = builds.error instanceof StatsQueryError && builds.error.info.code === "STATS_UNKNOWN_FIX";

  return (
    <div className={quote.page}>
      <a className={quote.skip} href="#class-main">
        본문으로 건너뛰기
      </a>
      <SiteHeader />
      <main id="class-main" className={styles.main}>
        <section className={styles.hero} aria-labelledby="class-heading">
          <p className={styles.kicker}>
            <Link href="/stats">직업 통계</Link>
          </p>
          <h1 id="class-heading">{query.className}</h1>
          <p>LOAKraken이 확인한 {query.className} 캐릭터가 마지막으로 보인 장비로 센 빌드 통계예요.</p>
        </section>

        <BuildFilters query={query} engravings={engravings} onApply={apply} />

        {meta && data && (
          // Held at its tallest: another fix's sample count (more or fewer
          // digits) can wrap the line differently on a phone, which moved the
          // fixed settings and the sections under it (A7, #844 CI at 360).
          // flow-root: the note's bottom margin stays inside this box, so the
          // height it holds counts the margin too. Without it the margin
          // escaped the box whenever the note grew back to its tallest
          // (3 → 2 → 3 lines as the sample's digits change), and the fix bar
          // and the sections dropped 10px (A7, build-fix @M26 360 in CI).
          <div ref={noticeRef} style={{ display: "flow-root", ...(noticeHeight ? { minHeight: noticeHeight } : {}) }}>
            {/* Drawn anew when what it says changes: text rewritten in place moves (A7). */}
            {/* Drawn once whole (data-fp-whole): a first HTML cut after '최근 30' put '30' at a line's end, then '일'
                arriving made one word that wrapped to the next line (CI, some fonts and digits only; flake audit 12-01). */}
            <p
              key={`${meta.population}-${data.classPopulation}-${meta.conditions?.itemLevelMin}-${meta.conditions?.activeDays}-${meta.aggregatedAt}`}
              className={styles.notice}
              data-fp-whole=""
            >
              표본 {whole(meta.population ?? 0)}명(장비를 확인한 캐릭터) · {query.className} 전체 {whole(data.classPopulation)}명 ·
              아이템 레벨 {whole(Number(meta.conditions?.itemLevelMin ?? 1680))} 이상 · 최근 {meta.conditions?.activeDays ?? query.activeDays}일 ·{" "}
              {kst.format(new Date(meta.aggregatedAt))} 기준 · 공식 통계가 아니에요
              {collecting && <strong> · 표본 {whole(meta.minSample)}명이 모이면 보여 드려요</strong>}
              <FpEnd />
            </p>
          </div>
        )}

        {/* One room for the comparison whatever the filter: a short sample
            says so inside it, held at the comparison's height, so the
            sections under it do not jump up and back (A7). */}
        {compare && data && (
          // flow-root for the same reason as the note above: margins stay inside the held box.
          <div
            ref={compareRef}
            style={{ display: "flow-root", ...(compareHeight ? { minHeight: compareHeight } : {}) }}
            {...pendingProps(builds)}
          >
            {collecting ? (
              <p key={builds.dataUpdatedAt} className={styles.muted}>
                표본이 {whole(meta?.minSample ?? 30)}명보다 적어 대세와 비교하지 않아요.
              </p>
            ) : (
              <BuildCompare
                key={builds.dataUpdatedAt}
                name={compare}
                className={query.className}
                activeDays={query.activeDays}
                missing={compareMissing}
                builds={data}
                removed={removed}
              />
            )}
          </div>
        )}

        <FixBar
          fixing={fixing}
          onClear={() => {
            setGoneStats([]);
            apply({ fix: undefined });
          }}
          population={fixCount(query.fix) && meta ? (meta.population ?? null) : null}
          gone={goneStats}
        />

        {/* Opened on a short sample: a screen's height from the first HTML on,
            so the sections another filter brings do not push the visible note
            and footer down (A7). Opened on sections, the tallest height holds. */}
        <div
          ref={sectionsRef}
          className={own.held}
          data-short={startedShort || undefined}
          style={sectionsHeight ? { minHeight: sectionsHeight } : undefined}
          {...pendingProps(builds)}
        >
          {unknownFix ? (
            <div className={styles.problem}>
              <p>고정한 세팅 가운데 지금 이 조건의 통계에 없는 것이 있어요.</p>
              <button type="button" onClick={() => apply({ fix: undefined })}>
                고정 모두 풀기
              </button>
            </div>
          ) : builds.isError && !data ? (
            <div className={styles.problem}>
              <p>{limit.limited ? countdownText(limit.seconds) : "직업 통계를 불러오지 못했어요."}</p>
              <button type="button" onClick={() => builds.refetch()} disabled={limit.seconds > 0}>
                {retryLabel(limit.seconds)}
              </button>
            </div>
          ) : !data ? (
            <p className={styles.muted} role="status">
              직업 통계를 불러오고 있어요…
            </p>
          ) : collecting ? (
            // Drawn anew per answer like the sections (A7).
            <div key={builds.dataUpdatedAt} className={own.collecting}>
              <p className={styles.muted}>
                {!meta?.population
                  ? "아직 이 직업의 표본이 없어요."
                  : query.classEngraving && classEngravingsShown
                    ? `${query.classEngraving} 표본이 아직 ${whole(meta.population)}명이라 항목은 보여 드리지 않아요. 직업 각인 비율은 직업 전체 표본으로 보여 드려요.`
                    : `아직 표본이 ${whole(meta.population)}명이라 보여 드리지 않아요.`}
              </p>
              {classEngravingsShown && (
                <div className={own.grid}>
                  <ClassEngravings data={data} />
                </div>
              )}
              <UpcomingSections removed={removed} />
            </div>
          ) : (
            // Drawn anew when an answer lands: counts rewritten in place (right
            // aligned) start elsewhere and count as moving (A7).
            <Sections key={builds.dataUpdatedAt} data={data} fixing={fixing} removed={removed} picking={picking} />
          )}
        </div>
        {!unknownFix && <TopCharacters query={query} />}
        {meta && data && (
          <BasisNote
            basis={{
              ...meta,
              population: meta.population ?? null,
              unit: "명",
              // Here nothing is shown as a reference value: a short sample shows no sections, a small cell is hidden.
              belowMin: `표본이 ${meta.minSample}명 미만이면 항목을 보여 드리지 않고, 인원(보석은 개수)이 ${data.minCell} 미만인 칸은 숨겨요.`,
            }}
          />
        )}
      </main>
    </div>
  );
}
