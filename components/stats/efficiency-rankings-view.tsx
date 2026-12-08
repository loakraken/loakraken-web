"use client";

import { FpEnd } from "@/components/ui/fp-end";
import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { SiteHeader } from "@/components/site/site-header";
import { DataTable } from "@/components/ui/data-table";
import { Select } from "@/components/ui/select";
import { CLASS_NAMES } from "@/lib/stats/class-groups";
import { countdownText, retryLabel } from "@/lib/api/rate-limit";
import { pendingProps } from "@/lib/api/pending";
import { useRateLimit } from "@/lib/api/use-rate-limit";
import { TIER_LABEL, TIER_LEGEND } from "@/lib/character/rank";
import { fetchEfficiencyRanking } from "@/lib/stats/client";
import { fixed, percent, sampleText, settleRanges } from "@/lib/stats/model";
import {
  EFFICIENCY_KINDS,
  MAX_PAGE,
  PAGE_SIZE,
  efficiencyDefinition,
  efficiencyHeld,
  efficiencyKey,
  efficiencySearch,
  type EfficiencyKind,
  type EfficiencyQuery,
} from "@/lib/stats/rankings";
import quote from "@/components/tools/material-quote.module.css";
import styles from "./stats.module.css";
import { EraFillingNote } from "./era-filling-note";
import { LevelPresets } from "./level-presets";
import { RankPodium } from "./rank-podium";
import { RankNumber } from "./rank-number";
import { rankingColumns } from "./ranking-columns";
import { BasisNote } from "./basis-note";
import { RankingTypeTabs, type RankingType } from "./ranking-type-tabs";
import { BotNote } from "@/components/bot/bot-note";
import { GAME_UPDATE_COPY } from "@/lib/api/game-update";

const SERVERS = ["루페온", "실리안", "아만", "아브렐슈드", "카단", "카마인", "카제로스", "니나브"];

// Numbers sized for real data's longest (A37, QA 10-17), text with a title.
const COLUMNS = rankingColumns([3.5, 14, 7, 6, 7, 7.5, 8.5, 9.5]);

/** "+14.42%" — the efficiency the backend computed, two decimals. */
const efficiencyText = (value: number) =>
  `+${value.toLocaleString("ko-KR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`;

/**
 * 팔찌 효율 · 젬 효율 랭킹 (api #444, checklist L38·L39): dealers whose
 * equipment LOAKraken observed, by how much the bracelet (or the ark grid gem
 * options) lifts combat power. Same filters and pages as the character
 * ranking, without its metric switch; who is counted is said in the backend's
 * own sentence (populationNote).
 */
export function EfficiencyRankingsView({
  kind,
  initial,
  types,
  filling = false,
}: {
  kind: EfficiencyKind;
  initial: EfficiencyQuery;
  types: readonly RankingType[];
  /** ERA_FILLING_NOTICE (2부 day, server switch): the 'records are filling up' line in the hero. */
  filling?: boolean;
}) {
  const router = useRouter();
  const meta = EFFICIENCY_KINDS[kind];
  const [query, setQuery] = useState<EfficiencyQuery>(initial);
  const [levelText, setLevelText] = useState(initial.itemLevelMin != null ? String(initial.itemLevelMin) : "");
  const latest = useRef(initial);
  const levelTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const ids = { server: useId(), cls: useId(), days: useId(), level: useId() };
  const list = useQuery({
    // Filled on the server for the address's own query (rankings page).
    queryKey: efficiencyKey(kind, query),
    queryFn: ({ signal }) => fetchEfficiencyRanking(kind, query, signal),
    staleTime: 5 * 60_000,
    placeholderData: keepPreviousData,
    retry: false,
  });
  const limit = useRateLimit(list.error);
  const data = list.data?.data;
  // 2부 hold (CP_KILL_CARD, api #1333): no sample line, no count, no '조건에 맞는 캐릭터가 없어요' — the game-update
  // notice instead. A missing field is today's answer.
  const held = efficiencyHeld(data);
  const pages = data ? Math.max(1, Math.min(MAX_PAGE, Math.ceil(data.meta.population / PAGE_SIZE))) : 1;

  function apply(picked: EfficiencyQuery) {
    // A level typed over a maximum from the address keeps the level and drops the maximum (#2419, as the stats bar).
    const next = settleRanges(picked, latest.current);
    latest.current = next;
    setQuery(next);
    router.replace(`?${efficiencySearch(kind, next)}`, { scroll: false });
  }
  const filter = (patch: Partial<EfficiencyQuery>) => apply({ ...latest.current, ...patch, page: 1 });
  function typeLevel(text: string) {
    setLevelText(text);
    clearTimeout(levelTimer.current);
    levelTimer.current = setTimeout(() => {
      const n = text.trim() ? Number(text) : undefined;
      if (n !== undefined && !(Number.isFinite(n) && n >= 0 && n <= 2000)) return;
      if (n !== latest.current.itemLevelMin) filter({ itemLevelMin: n });
    }, 300);
  }
  useEffect(() => () => clearTimeout(levelTimer.current), []);
  /** A preset replaces whatever was typed and applies at once. */
  function pickLevel(value: number | undefined) {
    clearTimeout(levelTimer.current);
    setLevelText(value != null ? String(value) : "");
    if (value !== latest.current.itemLevelMin) filter({ itemLevelMin: value });
  }

  const pageWindow = Array.from({ length: Math.min(pages, 7) }, (_, i) => {
    const start = Math.min(Math.max(1, query.page - 3), Math.max(1, pages - 6));
    return start + i;
  });

  return (
    <div className={quote.page}>
      <a className={quote.skip} href="#rankings-main">
        본문으로 건너뛰기
      </a>
      <SiteHeader />
      <main id="rankings-main" className={styles.main}>
        <section className={styles.hero} aria-labelledby="rankings-heading">
          <p className={styles.kicker}>캐릭터</p>
          <h1 id="rankings-heading">{meta.value} 랭킹</h1>
          {/* What the value means follows the answer's ruleVersion, under the table. */}
          <p>{kind === "bracelets" ? "팔찌 효율이 높은 순으로 보여줘요." : "아크 그리드 젬 효율이 높은 순으로 보여줘요."}</p>
          {filling && <EraFillingNote what="순위" />}
        </section>
        {types.length > 1 && <RankingTypeTabs value={kind} types={types} onLeave={() => clearTimeout(levelTimer.current)} />}

        <form data-fp-whole="" className={styles.filters} onSubmit={(e) => e.preventDefault()} aria-label="랭킹 조건">
          <label htmlFor={ids.server}>
            서버
            <Select
              id={ids.server}
              value={query.server ?? ""}
              onValueChange={(v) => filter({ server: v || undefined })}
              items={[{ value: "", label: "전체" }, ...SERVERS.map((s) => ({ value: s, label: s }))]}
            />
          </label>
          <label htmlFor={ids.cls}>
            직업
            <Select
              id={ids.cls}
              value={query.className ?? ""}
              onValueChange={(v) => filter({ className: v || undefined })}
              items={[{ value: "", label: "전체" }, ...CLASS_NAMES.map((c) => ({ value: c, label: c }))]}
            />
          </label>
          <label htmlFor={ids.days}>
            최근 확인
            <Select
              id={ids.days}
              value={query.activeDays ?? 30}
              onValueChange={(v) => filter({ activeDays: v as 7 | 30 | 90 })}
              items={[
                { value: 7, label: "7일" },
                { value: 30, label: "30일" },
                { value: 90, label: "90일" },
              ]}
            />
          </label>
          <label htmlFor={ids.level}>
            아이템 레벨 이상
            <input
              id={ids.level}
              name="itemLevelMin"
              autoComplete="off"
              inputMode="decimal"
              value={levelText}
              placeholder="1640"
              onChange={(e) => typeLevel(e.target.value.replace(/[^\d.]/g, ""))}
            />
          </label>
          <LevelPresets level={query.itemLevelMin} onPick={pickLevel} />
          {/* Last: the bar is drawn once all of it is here (data-fp-whole). */}
          <FpEnd />
        </form>

        <RankPodium
          page={query.page}
          loading={(!data && list.isPending) || list.isPlaceholderData}
          entries={data?.rows.map((row) => ({
            rank: row.rank, name: row.characterName,
            href: `/character/${encodeURIComponent(row.characterName)}`,
            imageUrl: row.imageUrl, className: row.className,
            value: efficiencyText(row.valuePercent),
          })) ?? []}
        />

        {/* Held from the first paint (empty until the answer), so the list never moves down. */}
        <p
          key={list.dataUpdatedAt}
          className={`${styles.notice} ${styles.rankingNotice}`}
          {...(data ? pendingProps(list) : { "aria-hidden": true })}
        >
          {/* Fixed words first, as on the character ranking (A7, #594). */}
          {data && held && <>공식 랭킹이 아니에요 · {GAME_UPDATE_COPY.efficiencyRanking.short}</>}
          {data && !held && (
            <>
              공식 랭킹이 아니에요 · {sampleText(data.meta)}
              {data.meta.sampleStatus !== "READY" && <strong> · 아직 표본을 모으고 있어요</strong>}
            </>
          )}
        </p>

        <div className={styles.listHold}>
          {list.isError && !data ? (
            <div className={styles.problem}>
              <p>{limit.limited ? countdownText(limit.seconds) : "랭킹을 불러오지 못했어요."}</p>
              <button type="button" onClick={() => list.refetch()} disabled={limit.seconds > 0}>
                {retryLabel(limit.seconds)}
              </button>
            </div>
          ) : !data ? (
            <p className={styles.muted} role="status">
              랭킹을 불러오고 있어요…
            </p>
          ) : held ? (
            <p className={styles.muted} role="status">
              {GAME_UPDATE_COPY.efficiencyRanking.text(meta.value)}
            </p>
          ) : data.rows.length === 0 ? (
            <BotNote mood="puzzled">
              <p className={styles.muted}>조건에 맞는 캐릭터가 없어요. 조건을 조금 넓혀 볼까요?</p>
            </BotNote>
          ) : (
            // Drawn once whole (data-fp-whole): a row drawn before its later cells
            // moved its rank mark when they came (1280, rows on the first screen).
            <div data-fp-whole="">
            <DataTable
              label={`${meta.value} 랭킹 ${query.page}쪽`}
              className={styles.table}
              {...COLUMNS.tableProps}
              {...pendingProps(list)}
            >
              <caption className={styles.srOnly}>
                {meta.value} 랭킹 {query.page}쪽
              </caption>
              {COLUMNS.colgroup}
              <thead>
                <tr>
                  <th scope="col">순위</th>
                  <th scope="col">캐릭터</th>
                  {/* The ranked value right after the name: on a phone it is
                      in view without scrolling the table sideways. */}
                  <th scope="col">{meta.value}</th>
                  <th scope="col" className={styles.left}>서버</th>
                  <th scope="col" className={styles.left}>직업</th>
                  <th scope="col">아이템 레벨</th>
                  <th scope="col">전투력</th>
                  <th scope="col">상위</th>
                </tr>
              </thead>
              <tbody key={list.dataUpdatedAt}>
                {data.rows.map((row) => (
                  <tr key={`${row.serverName}-${row.characterName}`}>
                    <td><RankNumber rank={row.rank} /></td>
                    <th scope="row" title={row.characterName}>
                      <Link href={`/character/${encodeURIComponent(row.characterName)}`} className={`${styles.charLink} hit-44`}>
                        {row.characterName}
                      </Link>
                    </th>
                    <td data-strong="" className={styles.efficiency}>
                      {efficiencyText(row.valuePercent)}
                    </td>
                    <td className={styles.left}>{row.serverName}</td>
                    <td className={styles.left}>{row.className}</td>
                    <td>{fixed(row.itemLevel)}</td>
                    <td>{fixed(row.combatPower)}</td>
                    <td>
                      {percent(row.topPercent)}
                      {row.tier && TIER_LABEL[row.tier] && <> <b className={styles.tier}>{TIER_LABEL[row.tier]}</b></>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </DataTable>
            <FpEnd />
            </div>
          )}

        </div>

        {data && pages > 1 && (
          <nav className={styles.pager} aria-label="쪽 이동">
            <button type="button" disabled={query.page <= 1} onClick={() => apply({ ...query, page: query.page - 1 })}>
              이전
            </button>
            {pageWindow.map((p) => (
              <button
                key={p}
                type="button"
                aria-current={p === query.page ? "page" : undefined}
                onClick={() => apply({ ...query, page: p })}
              >
                {p}
              </button>
            ))}
            <button type="button" disabled={query.page >= pages} onClick={() => apply({ ...query, page: query.page + 1 })}>
              다음
            </button>
          </nav>
        )}
        {data && <p className={styles.note}>{efficiencyDefinition(kind, data.ruleVersion)}</p>}
        {data && <p className={styles.note}>{data.populationNote}</p>}
        <p className={styles.note}>티어(이 순위에서 상위 몇 %인지): {TIER_LEGEND}</p>
        {/* Held: the basis would read '집계 대상 0명'; nothing was counted, so it is left out. */}
        {data && !held && <BasisNote basis={data.meta} />}
      </main>
    </div>
  );
}
