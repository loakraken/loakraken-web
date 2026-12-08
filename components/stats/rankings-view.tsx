"use client";

import { FpEnd } from "@/components/ui/fp-end";
import { useId, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { SiteHeader } from "@/components/site/site-header";
import { DataTable } from "@/components/ui/data-table";
import { Select } from "@/components/ui/select";
import { CLASS_GROUPS, CLASS_NAMES } from "@/lib/stats/class-groups";
import { countdownText, retryLabel } from "@/lib/api/rate-limit";
import { pendingProps } from "@/lib/api/pending";
import { useRateLimit } from "@/lib/api/use-rate-limit";
import { TIER_LABEL, TIER_LEGEND } from "@/lib/character/rank";
import { fetchRankings } from "@/lib/stats/client";
import { conditionsKey, fixed, percent, sampleText, settleRanges } from "@/lib/stats/model";
import {
  MAX_PAGE,
  PAGE_SIZE,
  arkPassiveHeader,
  arkPassiveLabel,
  arkPassiveNumbers,
  compareDayText,
  comparesWithYesterday,
  estherText,
  rankChange,
  rankingSearch,
  rankingWidths,
  showsEstherColumn,
  type RankingQuery,
} from "@/lib/stats/rankings";
import type { WebRemovable } from "@/lib/removed-kinds";
import quote from "@/components/tools/material-quote.module.css";
import styles from "./stats.module.css";
import { EraFillingNote } from "./era-filling-note";
import { LevelPresets } from "./level-presets";
import { RankPodium } from "./rank-podium";
import { RankChange, RankNumber } from "./rank-number";
import { rankingColumns } from "./ranking-columns";
import { BasisNote } from "./basis-note";
import { RankingTypeTabs, type RankingType } from "./ranking-type-tabs";
import { usePendingApply } from "./use-pending-apply";
import { BotNote } from "@/components/bot/bot-note";

const SERVERS = ["루페온", "실리안", "아만", "아브렐슈드", "카단", "카마인", "카제로스", "니나브"];

// Numbers get room for real data's longest (A37, QA 10-17: "11,170.05" in bold,
// "0.11% 크라켄"); text columns may end in "…" with the whole text on hover.
// #1138 (PM 총괄 11-19): no scroll at 1280 (a 1,232px box = 94.7em) with a 12-character name (the game's limit,
// p99 of real names) and every value whole but 직업 각인, which keeps p95 (7 characters) and ends rarer ones in
// "…": 순위 '1,069', 캐릭터 12 Hangul, 서버 '아브렐슈드', 직업 '홀리나이트 · 서포터', 전투력 '11,170.05' bold,
// 진화·깨달음·도약 as numbers, 에스더 '+25 · 엘라 2단계', 상위 '0.11% 크라켄' (cells padded 8px a side, tightCells).
// 순위 holds '10,000' (page 200's last row, MAX_PAGE × PAGE_SIZE): 42.4px drawn in the cell, 58.4 with its
// padding, in 4.6em = 59.8px (PM-프론트 #1787 P3, measured with both faces). The sum is 94.4em, ~5px under the
// box, so the metric-matched fallback (display: optional, #1753) fits as well (#1787 P2).
const WIDTHS = [4.6, 14, 6.6, 10.7, 7, 7.5, 7.1, 9.5, 9.4, 9.7, 8.3];
const COLUMNS = rankingColumns(WIDTHS);
// 2부 day with ESTHER_WEAPON listed: the 에스더 무기 column is gone, the others keep their widths.
const COLUMNS_NO_ESTHER = rankingColumns(rankingWidths(WIDTHS, ["ESTHER_WEAPON"]));

/** A guild name as the address takes it (lib/stats/rankings): letters and digits, no space or symbol, 32 at most. */
const GUILD_MAX = 32;
const GUILD_STRIP = /[^\p{L}\p{N}]/gu;
const GUILD_NOTE = "길드 이름은 띄어쓰기·기호 없이 글자와 숫자(32자까지)로 입력해 주세요.";

/** Nothing removed (WEB_REMOVED_KINDS empty or unset). */
const NO_REMOVED: readonly WebRemovable[] = [];

/**
 * Ranking (backend #100): combat power or item level, filtered
 * like the statistics page, 50 per page. The list is LOAKraken's sample, not
 * the official ranking, and hidden characters never appear.
 */

export function RankingsView({
  initial,
  types,
  removed = NO_REMOVED,
  filling = false,
}: {
  initial: RankingQuery;
  types: readonly RankingType[];
  /**
   * WEB_REMOVED_KINDS (2부 day): EVOLUTION / LEAP drop their numbers from the 아크 패시브 column (its width stays);
   * ESTHER_WEAPON drops the 에스더 무기 column.
   */
  removed?: readonly WebRemovable[];
  /** ERA_FILLING_NOTICE (2부 day, server switch): the 'records are filling up' line in the hero. */
  filling?: boolean;
}) {
  const esther = showsEstherColumn(removed);
  const columns = esther ? COLUMNS : COLUMNS_NO_ESTHER;
  const router = useRouter();
  const [query, setQuery] = useState<RankingQuery>(initial);
  const [levelText, setLevelText] = useState(initial.itemLevelMin != null ? String(initial.itemLevelMin) : "");
  const latest = useRef(initial);
  const levelApply = usePendingApply();
  const ids = { server: useId(), guild: useId(), guildNote: useId(), role: useId(), group: useId(), cls: useId(), days: useId(), level: useId() };
  const list = useQuery({
    queryKey: ["rankings", conditionsKey(rankingSearch(query))],
    queryFn: ({ signal }) => fetchRankings(query, signal),
    staleTime: 5 * 60_000,
    placeholderData: keepPreviousData,
    retry: false,
  });
  const limit = useRateLimit(list.error);
  const data = list.data?.data;
  // 어제 순위 비교 (api #1287): whether this view compares is the request's (the rank line is held from input time, PM
  // 총괄 12-02); the day it compares with is the answer's (absent when yesterday's snapshot is not built).
  const compares = comparesWithYesterday(query);
  const previousDay = data?.meta.previousSnapshotDate ?? null;
  const pages = data ? Math.max(1, Math.min(MAX_PAGE, Math.ceil(data.meta.population / PAGE_SIZE))) : 1;

  function apply(picked: RankingQuery) {
    // A level typed over a maximum from the address keeps the level and drops the maximum (#2419, as the stats bar).
    const next = settleRanges(picked, latest.current);
    latest.current = next;
    setQuery(next);
    const params = rankingSearch(next);
    router.replace(params.size ? `?${params}` : "?", { scroll: false });
  }
  const filter = (patch: Partial<RankingQuery>) => apply({ ...latest.current, ...patch, page: 1 });
  function typeLevel(text: string) {
    setLevelText(text);
    levelApply.schedule(() => {
      const n = text.trim() ? Number(text) : undefined;
      if (n !== undefined && !(Number.isFinite(n) && n >= 0 && n <= 2000)) return;
      if (n !== latest.current.itemLevelMin) filter({ itemLevelMin: n });
    });
  }
  // The guild name, applied once typing stops (as the level). The field keeps only what a guild name can hold
  // (letters and digits, 32 at most; #2203 review, PM 총괄): anything else is taken out as it is typed or pasted, except
  // while an input method is still composing (Hangul), and a screen reader hears why (a hidden live line, no row drawn).
  const [guildText, setGuildText] = useState(initial.guild ?? "");
  const [guildNote, setGuildNote] = useState("");
  const guildApply = usePendingApply();
  const guildInput = useRef<HTMLInputElement>(null);
  /**
   * `composing`: a Korean input method keeps the last syllable open until Enter, a space or blur, so the field shows
   * it as typed (cleaning it would break the syllable) and is cleaned on compositionend; the filter still follows the
   * typing (300 ms), on the cleaned value, so a name applies without leaving the field (#2203 review P2).
   */
  function typeGuild(raw: string, composing: boolean, caret: number | null) {
    const clean = raw.replace(GUILD_STRIP, "").slice(0, GUILD_MAX);
    if (!composing) {
      setGuildNote(clean !== raw ? GUILD_NOTE : "");
      setGuildText(clean);
      // A cleaned value goes back into the field as a new value (React restores it even when the state is unchanged),
      // and the browser puts the caret at the end: put it back after what was kept, once that restore is done.
      if (clean !== raw && caret != null) {
        const at = Math.min(raw.slice(0, caret).replace(GUILD_STRIP, "").length, clean.length);
        requestAnimationFrame(() => guildInput.current?.setSelectionRange(at, at));
      }
    } else setGuildText(raw);
    guildApply.schedule(() => {
      const name = clean || undefined;
      if (name !== latest.current.guild) filter({ guild: name });
    });
    // A syllable an input method commits as the field loses focus comes after the blur: apply it now (nothing waits
    // for a field the user has left).
    if (guildInput.current !== document.activeElement) guildApply.flush();
  }
  /** A preset replaces whatever was typed and applies at once. */
  function pickLevel(value: number | undefined) {
    levelApply.cancel();
    setLevelText(value != null ? String(value) : "");
    if (value !== latest.current.itemLevelMin) filter({ itemLevelMin: value });
  }

  const metricLabel = query.metric === "ITEM_LEVEL" ? "아이템 레벨" : "전투력";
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
      <main id="rankings-main" className={`${styles.main} ${styles.mainWide}`}>
        <section className={styles.hero} aria-labelledby="rankings-heading">
          <p className={styles.kicker}>캐릭터</p>
          <h1 id="rankings-heading">랭킹</h1>
          <p>LOAKraken이 확인한 캐릭터를 {metricLabel} 순으로 보여줘요.</p>
          {filling && <EraFillingNote what="순위" />}
        </section>
        {types.length > 1 && (
          <RankingTypeTabs
            value="character"
            types={types}
            onLeave={() => {
              levelApply.cancel();
              guildApply.cancel();
            }}
          />
        )}

        <form data-fp-whole="" className={styles.filters} onSubmit={(e) => e.preventDefault()} aria-label="랭킹 조건">
          <span className={styles.segment} role="group" aria-label="기준">
            {(["COMBAT_POWER", "ITEM_LEVEL"] as const).map((m) => (
              <button key={m} type="button" aria-pressed={query.metric === m} onClick={() => filter({ metric: m })}>
                {m === "ITEM_LEVEL" ? "아이템 레벨" : "전투력"}
              </button>
            ))}
          </span>
          <label htmlFor={ids.server}>
            서버
            <Select
              id={ids.server}
              value={query.server ?? ""}
              // A guild name is unique per server only: another server (or none) clears it.
              onValueChange={(v) => {
                guildApply.cancel();
                setGuildText("");
                filter({ server: v || undefined, guild: undefined });
              }}
              items={[{ value: "", label: "전체" }, ...SERVERS.map((s) => ({ value: s, label: s }))]}
            />
          </label>
          {/* 길드 (M19, api #1271): its exact name, only with a server (the api asks for one). */}
          <label htmlFor={ids.guild}>
            길드
            <input
              id={ids.guild}
              value={guildText}
              placeholder={query.server ? "길드 이름 전체" : "서버를 먼저 골라 주세요"}
              disabled={!query.server}
              maxLength={GUILD_MAX}
              autoComplete="off"
              spellCheck={false}
              aria-describedby={guildNote ? ids.guildNote : undefined}
              ref={guildInput}
              onChange={(e) =>
                typeGuild(e.target.value, (e.nativeEvent as InputEvent).isComposing, e.target.selectionStart)
              }
              // The last composed syllable comes with compositionend, not always with a change after it.
              onCompositionEnd={(e) => typeGuild(e.currentTarget.value, false, e.currentTarget.selectionStart)}
              onBlur={guildApply.flush}
            />
            {/* Hidden, always there (a live region must exist before it speaks); draws nothing, so nothing moves. */}
            <span id={ids.guildNote} className="sr-only" aria-live="polite">
              {guildNote}
            </span>
          </label>
          {/* 직업군 (M19, PM 총괄 12-01): one or the other with 직업; picking one clears the other. */}
          <label htmlFor={ids.group}>
            직업군
            <Select
              id={ids.group}
              value={query.classGroup ?? ""}
              onValueChange={(v) => filter({ classGroup: (v || undefined) as RankingQuery["classGroup"], className: undefined })}
              items={[{ value: "", label: "전체" }, ...CLASS_GROUPS.map((g) => ({ value: g, label: g }))]}
            />
          </label>
          <label htmlFor={ids.cls}>
            직업
            <Select
              id={ids.cls}
              value={query.className ?? ""}
              onValueChange={(v) => filter({ className: v || undefined, classGroup: undefined })}
              items={[{ value: "", label: "전체" }, ...CLASS_NAMES.map((c) => ({ value: c, label: c }))]}
            />
          </label>
          <label htmlFor={ids.role}>
            역할
            <Select
              id={ids.role}
              value={query.role ?? ""}
              onValueChange={(v) => filter({ role: (v || undefined) as RankingQuery["role"] })}
              items={[
                { value: "", label: "전체" },
                { value: "DEALER", label: "딜러" },
                { value: "SUPPORT", label: "서포터" },
              ]}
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
              inputMode="decimal"
              value={levelText}
              placeholder="1640"
              onChange={(e) => typeLevel(e.target.value.replace(/[^\d.]/g, ""))}
              onBlur={levelApply.flush}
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
            value: fixed(query.metric === "ITEM_LEVEL" ? row.itemLevel : row.combatPower),
          })) ?? []}
        />

        {/* The notice holds its lines from the first HTML, like the podium. */}
        <p key={list.dataUpdatedAt} className={`${styles.notice} ${styles.rankingNotice}`} {...(data ? pendingProps(list) : { "aria-hidden": true })}>
          {data && <>
            공식 랭킹이 아니에요 · {sampleText(data.meta)}
            {/* Under the minimum the ranks are still listed, as reference (QA v0.3.19 C-5 P3-3: the old line promised them later). */}
            {data.meta.sampleStatus !== "READY" && <strong> · 표본이 {data.meta.minSample}명보다 적어서 순위는 참고용이에요.</strong>}
          </>}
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
            // Holds most of the screen so the note below starts out of view and
            // the 50-row table arriving moves nothing visible (user 10-11).
            <p className={styles.muted} role="status">
              랭킹을 불러오고 있어요…
            </p>
          ) : data.rows.length === 0 ? (
            <BotNote mood="puzzled">
              {query.guild ? (
                // The guild box takes the exact full name (the api matches it whole): say so, and where a part works.
                <p className={styles.muted}>
                  길드 이름을 끝까지 모두 입력해 주세요.
                  {types.includes("guilds") && (
                    <>
                      {" "}
                      이름 일부로 찾으려면 <Link href="/rankings?type=guilds" className={styles.textLink}>길드 랭킹</Link>에서 찾아보세요.
                    </>
                  )}
                </p>
              ) : (
                <p className={styles.muted}>조건에 맞는 캐릭터가 없어요. 조건을 조금 넓혀 볼까요?</p>
              )}
            </BotNote>
          ) : (
            <DataTable
              label={`${metricLabel} 랭킹 ${query.page}쪽`}
              className={`${styles.table} ${styles.tightCells}`}
              {...columns.tableProps}
              {...pendingProps(list)}
            >
              <caption className={styles.srOnly}>
                {metricLabel} 랭킹 {query.page}쪽
              </caption>
              {columns.colgroup}
              <thead>
                <tr>
                  <th scope="col">순위</th>
                  <th scope="col">캐릭터</th>
                  {/* With a guild filter every row is that server's: the slot names the guild instead (widths unchanged). */}
                  <th scope="col" className={styles.left}>{query.guild ? "길드" : "서버"}</th>
                  <th scope="col" className={styles.left}>직업</th>
                  <th scope="col">아이템 레벨</th>
                  <th scope="col">전투력</th>
                  <th scope="col">최고 전투력</th>
                  <th scope="col" className={styles.left}>{arkPassiveHeader(removed)}</th>
                  <th scope="col" className={styles.left}>직업 각인</th>
                  {esther && <th scope="col" className={styles.left}>에스더 무기</th>}
                  <th scope="col">상위</th>
                </tr>
              </thead>
              <tbody key={list.dataUpdatedAt}>
                {data.rows.map((row) => (
                  // Under the sample minimum the row is a reference rank: an attribute only (no visual mark), as on the other ranking tabs.
                  <tr key={`${row.serverName}-${row.characterName}`} data-reference={data.meta.sampleStatus !== "READY" || undefined}>
                    <td>
                      <RankNumber rank={row.rank} />
                      {compares && <RankChange change={rankChange(row, previousDay)} />}
                    </td>
                    <th scope="row" title={row.characterName}>
                      <Link href={`/character/${encodeURIComponent(row.characterName)}`} className={`${styles.charLink} hit-44`}>
                        {row.characterName}
                      </Link>
                    </th>
                    {query.guild ? (
                      <td className={styles.left} title={row.guildName ?? undefined}>{row.guildName ?? "-"}</td>
                    ) : (
                      <td className={styles.left} title={row.serverName}>{row.serverName}</td>
                    )}
                    <td className={styles.left} title={`${row.className}${row.position === "SUPPORT" ? " · 서포터" : ""}`}>
                      {row.className}
                      {row.position === "SUPPORT" && <span className={styles.role}> · 서포터</span>}
                    </td>
                    <td data-strong={query.metric === "ITEM_LEVEL" || undefined}>{fixed(row.itemLevel)}</td>
                    <td data-strong={query.metric === "COMBAT_POWER" || undefined}>{fixed(row.combatPower)}</td>
                    {/* K32 · L37 (api #446·#449): '-' when not observed; the
                        columns stay so every row lines up. */}
                    <td>{row.bestCombatPower != null ? fixed(row.bestCombatPower) : "-"}</td>
                    <td
                      className={`${styles.left} ${styles.k32} ${styles.arkNumbers}`}
                      aria-label={arkPassiveLabel(row.arkPassivePoints, removed) ?? undefined}
                    >
                      {/* The hover text sits on the numbers, hidden from screen readers: the cell's label already says
                          it, and a title on the cell would be read a second time (PM-프론트 #1787 P3). */}
                      {arkPassiveNumbers(row.arkPassivePoints, removed) ? (
                        <span title={arkPassiveLabel(row.arkPassivePoints, removed) ?? undefined} aria-hidden="true">
                          {arkPassiveNumbers(row.arkPassivePoints, removed)}
                        </span>
                      ) : (
                        "-"
                      )}
                    </td>
                    <td className={`${styles.left} ${styles.k32}`} title={row.classEngraving?.trim() || undefined}>
                      {row.classEngraving?.trim() || "-"}
                    </td>
                    {esther && (
                      <td className={`${styles.left} ${styles.esther}`} title={estherText(row.estherWeapon) ?? undefined}>
                        {estherText(row.estherWeapon) ?? "-"}
                      </td>
                    )}
                    <td>
                      {percent(row.topPercent)}
                      {row.tier && TIER_LABEL[row.tier] && <> <b className={styles.tier}>{TIER_LABEL[row.tier]}</b></>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </DataTable>
          )}
          {/* With the rows (inside the held room), so it moves nothing; only where the api compared. */}
          {data && compares && previousDay && data.rows.length > 0 && (
            <p className={styles.muted}>변동은 {compareDayText(previousDay)} 순위와 비교했어요.</p>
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
        <p className={styles.note}>
          순위는 LOAKraken이 조회·갱신한 캐릭터 기준이에요. 티어(이 순위에서 상위 몇 %인지): {TIER_LEGEND}
        </p>
        {data && <BasisNote basis={data.meta} />}
      </main>
    </div>
  );
}
