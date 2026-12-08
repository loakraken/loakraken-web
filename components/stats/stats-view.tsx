"use client";

import { FpEnd } from "@/components/ui/fp-end";
import Link from "next/link";
import { useCallback, useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { useTallest } from "@/components/ui/use-tallest";
import { classBuildsPath } from "@/lib/stats/class-builds";
import { useSearchParams } from "next/navigation";
import { keepPreviousData, useQuery, useQueryClient, type UseQueryResult } from "@tanstack/react-query";
import { SiteHeader } from "@/components/site/site-header";
import { DataTable } from "@/components/ui/data-table";
import { PillTab, PillTabs, PillTabsPanel } from "@/components/ui/pill-tabs";
import { countdownText, retryLabel } from "@/lib/api/rate-limit";
import { pendingProps } from "@/lib/api/pending";
import { useRateLimit } from "@/lib/api/use-rate-limit";
import { TIER_LABEL } from "@/lib/character/rank";
import { coarsen } from "@/lib/stats/bins";
import {
  fetchBestCombatPower,
  fetchEmblemEquip,
  fetchGemLevels,
  fetchLevelCombatPower,
  fetchStats,
  fetchTitleDates,
  fetchTitleEquip,
  isAbsent,
  StatsQueryError,
} from "@/lib/stats/client";
import { gemBinLabel, type GemLevelsEnvelope } from "@/lib/stats/gem-levels";
import gemStyles from "./gem-levels.module.css";
import { LevelCombatPowerChart } from "./level-combat-power-chart";
import { equipShare, groupTitles, shareChange, titleEquipQuery, type EquippedTitle } from "@/lib/stats/title-equip";
import { gradeKey, safeGameImage } from "@/lib/character/model";
import { EMBLEM_LIMIT, emblemEquipQuery, emblemsNotYet } from "@/lib/stats/emblem-equip";
import { SERVER_AND_DAYS, appliedConditions, appliedFilters, unusedSentence } from "@/lib/stats/applied-filters";
import { Select } from "@/components/ui/select";
import {
  API_ITEM_LEVEL_MIN,
  DISTRIBUTION_WIDTH,
  distributionKey,
  fixed,
  parseDistributionView,
  percent,
  quantileScale,
  share,
  sampleText,
  settleRanges,
  statsKey,
  statsSearch,
  whole,
  writeDistributionView,
  type QuantileRow,
  type Metric,
  type StatsQuery,
} from "@/lib/stats/model";
import { PopulationTab } from "./population-tab";
import quote from "@/components/tools/material-quote.module.css";
import styles from "./stats.module.css";
import { EraFillingNote } from "./era-filling-note";
import { ClassIcon } from "./class-icon";
import { CompositionBlock } from "./composition";
import { BasisNote } from "./basis-note";
import { StatsFilters } from "./stats-filters";
import { rankingColumns } from "./ranking-columns";

// Reference structure (PM 총괄 11-01): 직업 순위 · 분포 · 서버 · 전체 인구, then
// 칭호. 최고 전투력 is a block at the end of 분포 (?tab=best opens 분포).
const TABS = [
  { id: "classes", label: "직업 순위" },
  { id: "distribution", label: "분포" },
  { id: "servers", label: "서버" },
  { id: "population", label: "전체 인구" },
  { id: "titles", label: "칭호" },
  { id: "emblems", label: "휘장" },
] as const;
type Tab = (typeof TABS)[number]["id"];
const quiet = { retry: false, refetchOnWindowFocus: false } as const;

/** Debounced copy of a value (filters typed as numbers, 300 ms). */
function useDebounced<T>(value: T, ms = 300) {
  const [shown, setShown] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setShown(value), ms);
    return () => clearTimeout(timer);
  }, [value, ms]);
  return shown;
}

function Problem({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  const limit = useRateLimit(error);
  return (
    <div className={styles.problem}>
      <p>{limit.limited ? countdownText(limit.seconds) : "통계를 불러오지 못했어요."}</p>
      <button type="button" onClick={onRetry} disabled={limit.seconds > 0}>
        {retryLabel(limit.seconds)}
      </button>
    </div>
  );
}

/**
 * How the numbers are made, right under each tab's own content (QA P2-5): a
 * tab draws it with its answer, so it never sits under the room a taller tab
 * left (the panel keeps the tallest height, A7) and never moves when that
 * answer lands.
 */
function StatsBasis({ query, above }: { query: StatsQuery; above?: number }) {
  const summary = useQuery({
    queryKey: ["stats", "summary", statsKey(query)],
    queryFn: ({ signal }) => fetchStats("summary", query, signal),
    staleTime: 5 * 60_000,
    placeholderData: keepPreviousData,
    ...quiet,
  });
  const meta = summary.data?.data.meta;
  if (!meta) return null;
  // Drawn anew per answer, like the cards above (A7) — and per answer of the
  // table above it (`above`), when that one is not redrawn as a whole: its new
  // rows landing before this answer moved the old note with them (titles tab,
  // server change, 0.0033).
  return <BasisNote key={`${summary.dataUpdatedAt}-${above ?? 0}`} basis={meta} stale={summary.isPlaceholderData} />;
}

function SummaryCards({ query }: { query: StatsQuery }) {
  const summary = useQuery({
    queryKey: ["stats", "summary", statsKey(query)],
    queryFn: ({ signal }) => fetchStats("summary", query, signal),
    staleTime: 5 * 60_000,
    placeholderData: keepPreviousData,
    ...quiet,
  });
  const s = summary.data?.data;
  if (summary.isError && !s) return <Problem error={summary.error} onRetry={() => summary.refetch()} />;
  if (!s) return <p className={styles.muted}>통계를 불러오고 있어요…</p>;
  const roles = s.dealers + s.supports;
  const dealerShare = roles ? (s.dealers / roles) * 100 : 0;
  // A filter narrower than the sample minimum: the numbers still show, in gray
  // with "참고값" (user 23:50, backend #274); the top 10% stays "-".
  const reference = s.meta.sampleStatus !== "READY";
  return (
    // Drawn anew per answer: numbers and the 참고값 tag rewritten in place
    // moved the cards' text on a server change (0.001~0.0016, A7).
    <dl key={summary.dataUpdatedAt} className={styles.cards} data-reference={reference || undefined} {...pendingProps(summary)}>
      {/* Each card's note is inside its <dd> (a11y audit P3-4, axe definition-list: a <dl> group holds only <dt>
          and <dd>); the <dd> stacks the figure and the note as the card did before. */}
      <div>
        <dt>표본</dt>
        <dd>
          <span>
            <span>{whole(s.meta.population)}</span>
            <span className={styles.unit}>명</span>
          </span>
          <small>최근 {s.meta.conditions.activeDays}일 안에 확인한 캐릭터</small>
        </dd>
      </div>
      <div>
        <dt>평균 아이템 레벨{reference && <span className={styles.refTag}>참고값</span>}</dt>
        <dd>
          <span>{fixed(s.itemLevelMean)}</span>
          <small>중앙값 {fixed(s.itemLevelMedian)}</small>
        </dd>
      </div>
      <div>
        <dt>전투력 중앙값{reference && <span className={styles.refTag}>참고값</span>}</dt>
        <dd>
          <span>{fixed(s.combatPowerMedian)}</span>
          <small>상위 10% {fixed(s.combatPowerP90)} 이상</small>
        </dd>
      </div>
      <div>
        <dt>딜러 : 서포터</dt>
        <dd>
          <span>{roles ? `${share(dealerShare)} : ${share(100 - dealerShare)}` : "-"}</span>
          {/* Two shares of one bar; the counts are the legend under it. */}
          <span className={styles.roleBar} aria-hidden="true">
            <i style={{ width: `${dealerShare}%` }} />
          </span>
          {/* Drawn once whole (data-fp-whole): on a phone the second count wraps to
              its own line, and a count that came later moved the line it joined. */}
          <small className={styles.roleLegend} data-fp-whole="">
            <span data-role="dealer">{`딜러 ${whole(s.dealers)}`}</span>
            <span data-role="support">{`서포터 ${whole(s.supports)}`}</span>
            {s.unknownRole > 0 && <span>{`미확인 ${whole(s.unknownRole)}`}</span>}
            <FpEnd />
          </small>
        </dd>
      </div>
      <div>
        <dt>보석 평균 레벨{reference && <span className={styles.refTag}>참고값</span>}</dt>
        <dd>
          <span>{fixed(s.gemMeanLevel, 2)}</span>
          <small>4티어 보석, 캐릭터별 평균</small>
        </dd>
      </div>
    </dl>
  );
}

/**
 * One progress line over a table instead of "집계 중" in every row (user,
 * 11:20): how many rows already have the sample minimum. Hidden once all do.
 */
function SampleProgress({ ready, total, unit, minSample }: { ready: number; total: number; unit: string; minSample: number }) {
  if (!total || ready >= total) return null;
  return (
    <div className={styles.progress}>
      <p>
        <b>표본 수집 중</b> · {minSample}명 이상 모인 {unit} {ready}/{total}개
      </p>
      <span
        className={styles.progressBar}
        role="progressbar"
        aria-label={`표본 ${minSample}명 이상 모인 ${unit}`}
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={ready}
        aria-valuetext={`${total}개 중 ${ready}개`}
      >
        <i className="k-grow-x" style={{ width: `${(ready / total) * 100}%` }} />
      </span>
    </div>
  );
}

/**
 * Quantile bar: p10–p90 thin line, p25–p75 box, median tick. It
 * grows from the left the first time its tab is shown on a visit (user report
 * 10-31; back on the tab it stands still), 30ms apart up to 8 rows; only the first 12
 * rows move (PM 12-item cap), the rest are simply there.
 */
function Quantiles({
  row,
  scale,
  index,
  label = "전투력",
  shortNote = "참고값",
}: {
  row: QuantileRow;
  scale: ((v: number) => number) | null;
  index: number;
  /** What the spread is of, read aloud. */
  label?: string;
  /** After "표본 N명" under the minimum; null when no value is shown at all. */
  shortNote?: string | null;
}) {
  const p = row.combatPower;
  // Under the sample minimum: the median as a dot only (user, 23:50) — the
  // spread needs the full sample. "표본 N명 · 참고값" says why.
  if (row.sampleStatus !== "READY")
    return (
      <span className={styles.shortCell}>
        {p?.p50 != null && scale ? (
          <span className={styles.quantile} role="img" aria-label={`${label} 중앙값 ${whole(p.p50)} (참고값)`}>
            <em style={{ left: `${scale(p.p50)}%` }} />
          </span>
        ) : null}
        <small>
          표본 {whole(row.count)}명{shortNote && ` · ${shortNote}`}
        </small>
      </span>
    );
  if (!p || !scale) return <span className={styles.muted}>-</span>;
  return (
    <span
      className={index < 12 ? `${styles.quantile} k-grow-x` : styles.quantile}
      style={index < 12 ? ({ "--i": index } as CSSProperties) : undefined}
      role="img"
      aria-label={`${label} 하위 10% ${whole(p.p10)}, 중간 50% ${whole(p.p25)}~${whole(p.p75)}, 상위 10% ${whole(p.p90)}`}
    >
      <i style={{ left: `${scale(p.p10)}%`, width: `${scale(p.p90) - scale(p.p10)}%` }} />
      <b style={{ left: `${scale(p.p25)}%`, width: `${Math.max(1, scale(p.p75) - scale(p.p25))}%` }} />
      <em style={{ left: `${scale(p.p50)}%` }} />
    </span>
  );
}

// # · 직업 · 인원 · 비율 · 서포터 · 평균 레벨 · 보석 · 전투력 분포 · 중앙값
// 직업 is 10em: the 20px icon + 6px gap and the longest name (디스트로이어) whole.
const CLASS_COLUMNS = rankingColumns([3, 10, 6, 5.5, 5.5, 7, 4.5, 13, 7]);
// 서버 · 인원 · 비율 · 아이템 레벨 중앙값 · 전투력 중앙값 · 표본
const SERVER_COLUMNS = rankingColumns([6.5, 6.5, 5.5, 11, 8.5, 10]);
// # · 직업 · 인원 · 평균 · 최고 전투력 분포 · 중앙값 · 최고
const BEST_COLUMNS = rankingColumns([3, 10, 6, 7.5, 13, 7.5, 7.5]);

function ClassesTab({ query }: { query: StatsQuery }) {
  const classes = useQuery({
    queryKey: ["stats", "classes", statsKey(query)],
    queryFn: ({ signal }) => fetchStats("classes", query, signal),
    staleTime: 5 * 60_000,
    placeholderData: keepPreviousData,
    ...quiet,
  });
  // Every class, in the backend order (user, 23:23: no folded rows).
  const rows = classes.data?.data.rows ?? [];
  const ready = rows.filter((row) => row.sampleStatus === "READY").length;
  if (classes.isError && !classes.data) return <Problem error={classes.error} onRetry={() => classes.refetch()} />;
  if (!classes.data) return <p className={styles.muted}>직업 통계를 불러오고 있어요…</p>;
  const scale = quantileScale(rows);
  const minSample = classes.data.data.meta.minSample;
  return (
    // Fixed column widths, so another server's numbers do not size the
    // columns again (the headings would slide even when drawn anew), and
    // drawn anew per answer (the previous one stays, dimmed, while the next
    // loads) so text rewritten in place does not count as moving (A7, #791).
    <div key={classes.dataUpdatedAt} {...pendingProps(classes)}>
      <SampleProgress ready={ready} total={rows.length} unit="직업" minSample={minSample} />
      {rows.length > 0 && (
        // Drawn once whole (data-fp-whole): a row's class cell (icon + name) is
        // taller than its number cells, so a row drawn before it moved every row
        // below by 3px when it came.
        <div data-fp-whole="">
        <DataTable label="직업별 인원과 전투력 분포" className={styles.table} {...CLASS_COLUMNS.tableProps}>
          <caption className={styles.srOnly}>직업별 인원과 전투력 분포</caption>
          {CLASS_COLUMNS.colgroup}
          <thead>
            <tr>
              <th scope="col">#</th>
              <th scope="col" className={styles.left}>직업</th>
              <th scope="col">인원</th>
              <th scope="col">비율</th>
              <th scope="col">서포터</th>
              <th scope="col">평균 레벨</th>
              <th scope="col">보석</th>
              <th scope="col" className={styles.wide}>전투력 분포</th>
              <th scope="col">중앙값</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, i) => (
              <tr key={row.className} data-short={row.sampleStatus !== "READY" || undefined}>
                <td>{i + 1}</td>
                <th scope="row">
                  {/* The class page (M12): its builds over the same sample. */}
                  <span className={styles.classCell}>
                    <ClassIcon name={row.className} size={20} />
                    <Link href={classBuildsPath(row.className)} prefetch={false} className="hit-44">
                      {row.className}
                    </Link>
                  </span>
                </th>
                <td>{whole(row.count)}</td>
                <td className={styles.share}>{share(row.share)}</td>
                <td>{row.supports > 0 ? percent(row.supportShare) : "-"}</td>
                <td>{fixed(row.itemLevelMean)}</td>
                <td>{fixed(row.gemMeanLevel, 1)}</td>
                <td className={styles.wide}>
                  <Quantiles row={row} scale={scale} index={i} />
                </td>
                <td>{whole(row.combatPower?.p50)}</td>
              </tr>
            ))}
          </tbody>
        </DataTable>
        <FpEnd />
        </div>
      )}
      <p className={styles.note}>
        분포 막대: 옅은 선 하위 10%~상위 10%, 진한 칸 가운데 50%, 세로선 중앙값. 표본이 {minSample}명 미만인 직업은 분포 대신 중앙값 점만 찍고, 다른 값은 참고값(회색)으로 보여요.
      </p>
      <CompositionBlock rows={rows} composition={classes.data.data.composition} />
      <StatsBasis query={query} />
    </div>
  );
}

function DistributionTab({ query }: { query: StatsQuery }) {
  // Opened from the address (reload, back, a shared link); the page fetched
  // this same view for the first HTML.
  const params = useSearchParams();
  const [opened] = useState(() => parseDistributionView(params));
  const [metric, setMetric] = useState<Metric>(opened.metric);
  const [mine, setMine] = useState(opened.percentileOf != null ? String(opened.percentileOf) : "");
  const [asTable, setAsTable] = useState(opened.asTable);
  const value = useDebounced(mine);
  const percentileOf = value.trim() && Number.isFinite(Number(value)) ? Number(value) : undefined;
  // The address follows the choices (a plain replaceState: no server round
  // trip; the filters around it stay).
  useEffect(() => {
    const next = writeDistributionView({ metric, percentileOf, asTable }, new URLSearchParams(window.location.search));
    const search = next.size ? `?${next}` : "";
    if (search !== window.location.search) window.history.replaceState(null, "", `${window.location.pathname}${search}`);
  }, [metric, percentileOf, asTable]);
  const dist = useQuery({
    queryKey: distributionKey(query, metric, percentileOf),
    queryFn: ({ signal }) =>
      fetchStats("distribution", { ...query, metric, width: DISTRIBUTION_WIDTH[metric], percentileOf }, signal),
    staleTime: 5 * 60_000,
    placeholderData: keepPreviousData,
    ...quiet,
  });
  const inputId = useId();
  const data = dist.data?.data;
  // A wide sample joins into round widths: at most about 40 bars on a phone (A5).
  const bins = coarsen(data?.bins ?? []);
  const max = Math.max(1, ...bins.map((b) => b.count));
  const label = metric === "ITEM_LEVEL" ? "아이템 레벨" : "전투력";
  const fmt = metric === "ITEM_LEVEL" ? (n: number) => whole(n) : (n: number) => whole(n);
  const p = data?.percentileOf;
  return (
    <div className={styles.dist}>
      <div className={styles.toolbar}>
        <span className={styles.segment} role="group" aria-label="지표">
          {(["COMBAT_POWER", "ITEM_LEVEL"] as const).map((m) => (
            <button key={m} type="button" aria-pressed={metric === m} onClick={() => setMetric(m)}>
              {m === "ITEM_LEVEL" ? "아이템 레벨" : "전투력"}
            </button>
          ))}
        </span>
        <label htmlFor={inputId} className={styles.lookup}>
          내 {label}
          <input
            id={inputId}
            name="percentileOf"
            inputMode="decimal"
            autoComplete="off"
            value={mine}
            onChange={(e) => setMine(e.target.value.replace(/[^\d.]/g, ""))}
            placeholder={metric === "ITEM_LEVEL" ? "1720" : "3200"}
          />
        </label>
        {/* An action named for what it does next (no aria-pressed: "그래프로 보기, 눌림" read the opposite). */}
        <button type="button" className={styles.textButton} onClick={() => setAsTable((v) => !v)}>
          {asTable ? "그래프로 보기" : "표로 보기"}
        </button>
      </div>
      <p className={styles.result} aria-live="polite" {...pendingProps(dist)}>
        {p ? (
          <>
            {label} {fmt(p.value)}은 상위 <strong>{percent(p.topPercent)}</strong>
            {p.tier && TIER_LABEL[p.tier] && <> <b className={styles.tier}>{TIER_LABEL[p.tier]}</b></>} ({whole(p.rank)}위 /{" "}
            {whole(p.total)}명)
          </>
        ) : percentileOf !== undefined && data ? (
          "이 값의 순위를 계산하지 못했어요."
        ) : (
          `${label}을 넣으면 표본 안에서 상위 몇 %인지 알려 드려요.`
        )}
      </p>
      {dist.isError && !data ? (
        <Problem error={dist.error} onRetry={() => dist.refetch()} />
      ) : !data ? (
        <p className={styles.histogramWait} role="status">
          분포를 불러오고 있어요…
        </p>
      ) : (
        // One box for the bars or the table (the table scrolls inside it), so 표로 보기 ↔ 그래프로 보기 moves nothing
        // under it (#957: the note and axis below moved 0.0255 at 1280, 0.2054 at 360).
        <div className={styles.viewSlot}>
          {asTable ? (
            <DataTable label={`${label} 구간별 인원`} className={styles.table} fill {...pendingProps(dist)}>
                <caption className={styles.srOnly}>{label} 구간별 인원</caption>
                <thead>
                  <tr>
                    <th scope="col" className={styles.left}>구간</th>
                    <th scope="col">인원</th>
                  </tr>
                </thead>
                <tbody key={dist.dataUpdatedAt}>
                  {bins.map((bin) => (
                    <tr key={bin.from}>
                      <th scope="row">
                        {fmt(bin.from)} ~ {fmt(bin.to)}
                      </th>
                      <td>{whole(bin.count)}</td>
                    </tr>
                  ))}
                </tbody>
            </DataTable>
          ) : (
            // Drawn anew per answer: another server's bins are other ranges, and
            // the same bar moved across the axis in place (A7, #791).
            <ol
              key={dist.dataUpdatedAt}
              className={styles.histogram}
              // The number of bars, ahead of the bars: their columns are set from it (stats.module.css).
              style={{ "--bins": bins.length } as CSSProperties}
              aria-label={`${label} 구간별 인원`}
              {...pendingProps(dist)}
            >
              {bins.map((bin, i) => {
                const hit = p && p.value >= bin.from && p.value < bin.to;
                return (
                  <li key={bin.from} title={`${fmt(bin.from)} ~ ${fmt(bin.to)} · ${whole(bin.count)}명`} data-hit={hit || undefined}>
                    {/* Each bar grows from the axis on the tab's first showing (data-drawn after). */}
                    <i className="k-grow" style={{ height: `${(bin.count / max) * 100}%`, "--i": i } as CSSProperties} />
                    <span className={styles.srOnly}>
                      {fmt(bin.from)} ~ {fmt(bin.to)}: {whole(bin.count)}명
                    </span>
                  </li>
                );
              })}
            </ol>
          )}
        </div>
      )}
      {/* The axis line is there before the bars too (its height held), so they land without moving the note under it. */}
      {data && bins.length > 0 ? (
        // In the table view the line keeps its height but not the bars' end values (no axis under a table), as the gem chart.
        <p className={styles.axis} aria-hidden="true" {...pendingProps(dist)}>
          <span>{asTable ? "\u00a0" : fmt(bins[0].from)}</span>
          <span>{asTable ? "" : fmt(bins.at(-1)!.to)}</span>
        </p>
      ) : (
        !data && !dist.isError && (
          <p className={styles.axis} aria-hidden="true">
            {" "}
          </p>
        )
      )}
      {data && <StatsBasis query={query} />}
      {/* After the main answer (and its basis note above): landing first, they were pushed down by it. */}
      {data && <ExtraCharts query={query} asTable={asTable} />}
    </div>
  );
}

/**
 * The gem and level charts (B2·B3) at the end of the tab, below the basis
 * note, so nothing is under them to push. They wait for both answers and then
 * show at once (one landing after the other would move it). An api without
 * the endpoint (404, before it ships) leaves that chart out with no trace; a
 * real failure shows the retry box in its place (PM-프론트 10-31).
 */
function ExtraCharts({ query, asTable }: { query: StatsQuery; asTable: boolean }) {
  const gems = useQuery({
    queryKey: ["stats", "gem-levels", statsKey(query)],
    queryFn: ({ signal }) => fetchGemLevels(query, signal),
    staleTime: 5 * 60_000,
    placeholderData: keepPreviousData,
    ...quiet,
  });
  const levels = useQuery({
    queryKey: ["stats", "level-combat-power", statsKey(query)],
    queryFn: ({ signal }) => fetchLevelCombatPower(query, signal),
    staleTime: 5 * 60_000,
    placeholderData: keepPreviousData,
    ...quiet,
  });
  if (gems.isPending || levels.isPending) return null;
  return (
    <>
      {!isAbsent(gems.error) && <GemLevelsChart gems={gems} asTable={asTable} />}
      {!isAbsent(levels.error) && (
        <LevelCombatPowerChart
          levels={levels}
          asTable={asTable}
          problem={(error, retry) => <Problem error={error} onRetry={retry} />}
        />
      )}
      {/* Last of all: it may land after the charts, with nothing under it. */}
      <BestBlock query={query} />
    </>
  );
}

/**
 * 보석 레벨 분포 (B2): 12 fixed bins of the gem average, as bars or as a
 * table (the same 표로 보기 switch). Only characters whose gems were seen are
 * in it, so the caption names that count.
 */
function GemLevelsChart({ gems, asTable }: { gems: UseQueryResult<GemLevelsEnvelope>; asTable: boolean }) {
  const data = gems.data?.data;
  const label = "보석 평균 레벨 구간별 인원";
  const max = Math.max(1, ...(data?.bins ?? []).map((b) => b.count));
  return (
    // The whole block dims while another filter loads: its caption carries the sample count too.
    <section className={gemStyles.block} aria-labelledby="stats-gem-levels" {...pendingProps(gems)}>
      <h2 id="stats-gem-levels" className={gemStyles.title}>
        보석 레벨 분포
      </h2>
      {!data ? (
        // A real failure (not a missing endpoint): the retry box in the bars' place.
        <div className={styles.histogramWait}>
          <Problem error={gems.error} onRetry={() => gems.refetch()} />
        </div>
      ) : (
        // The same box as the distribution's bars (#957).
        <div className={styles.viewSlot}>
          {asTable ? (
            <DataTable label={label} className={styles.table} fill {...pendingProps(gems)}>
              <caption className={styles.srOnly}>{label}</caption>
              <thead>
                <tr>
                  <th scope="col" className={styles.left}>보석 평균 레벨</th>
                  <th scope="col">인원</th>
                </tr>
              </thead>
              <tbody key={gems.dataUpdatedAt}>
                {data.bins.map((bin) => (
                  <tr key={gemBinLabel(bin)}>
                    <th scope="row">{gemBinLabel(bin)}</th>
                    <td>{whole(bin.count)}</td>
                  </tr>
                ))}
              </tbody>
            </DataTable>
          ) : (
            <ol
              key={gems.dataUpdatedAt}
              className={styles.histogram}
              style={{ "--bins": data.bins.length } as CSSProperties}
              aria-label={label}
              {...pendingProps(gems)}
            >
              {data.bins.map((bin, i) => (
                <li key={gemBinLabel(bin)} title={`${gemBinLabel(bin)} · ${whole(bin.count)}명`}>
                  <i className="k-grow" style={{ height: `${(bin.count / max) * 100}%`, "--i": i } as CSSProperties} />
                  <span className={styles.srOnly}>
                    {gemBinLabel(bin)}: {whole(bin.count)}명
                  </span>
                </li>
              ))}
            </ol>
          )}
        </div>
      )}
      {/* Kept on a failure too, so the retry box sits where the bars and axis would. */}
      <p className={styles.axis} aria-hidden="true" {...pendingProps(gems)}>
        {/* A no-break space keeps the line its height under the table too (a plain space drew an empty, 0px line: the
            note and the chart under it moved up 16px on 표로 보기, #957). */}
        <span>{data && !asTable ? gemBinLabel(data.bins[0]) : "\u00a0"}</span>
        <span>{data && !asTable ? gemBinLabel(data.bins.at(-1)!) : ""}</span>
      </p>
      <p className={styles.note}>
        {data
          ? `보석이 확인된 ${whole(data.gemSample)}명 기준이에요(표본 ${whole(data.meta.population)}명). 4티어 보석 평균 레벨을 0.5 단위로 묶었어요.`
          : " "}
      </p>
    </section>
  );
}

function ServersTab({ query }: { query: StatsQuery }) {
  const servers = useQuery({
    queryKey: ["stats", "servers", statsKey(query)],
    queryFn: ({ signal }) => fetchStats("servers", query, signal),
    staleTime: 5 * 60_000,
    placeholderData: keepPreviousData,
    ...quiet,
  });
  if (servers.isError && !servers.data) return <Problem error={servers.error} onRetry={() => servers.refetch()} />;
  if (!servers.data) return <p className={styles.muted}>서버 통계를 불러오고 있어요…</p>;
  // Every server (user, 23:23: no folded rows).
  const rows = servers.data.data.rows;
  const ready = rows.filter((row) => row.sampleStatus === "READY").length;
  return (
    // Fixed columns and drawn anew per answer, like the class table (A7, #791).
    <div key={servers.dataUpdatedAt} {...pendingProps(servers)}>
      <SampleProgress ready={ready} total={rows.length} unit="서버" minSample={servers.data.data.meta.minSample} />
      {rows.length > 0 && (
      <DataTable label="서버별 인원과 중앙값" className={styles.table} {...SERVER_COLUMNS.tableProps}>
          <caption className={styles.srOnly}>서버별 인원과 중앙값</caption>
          {SERVER_COLUMNS.colgroup}
          <thead>
            <tr>
              <th scope="col" className={styles.left}>서버</th>
              <th scope="col">인원</th>
              <th scope="col">비율</th>
              <th scope="col">아이템 레벨 중앙값</th>
              <th scope="col">전투력 중앙값</th>
              {/* Named by aria-label, not a visually hidden span: positioned
                  out of the flow, that span left the scrolling table box and
                  widened the page at 360 (#811). */}
              <th scope="col" aria-label="표본" />
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.serverName} data-short={row.sampleStatus !== "READY" || undefined}>
                <th scope="row">{row.serverName}</th>
                <td>{whole(row.count)}</td>
                <td className={styles.share}>{share(row.share)}</td>
                {/* Values show from one character up (user, 23:50); a short
                    sample is marked at the row end instead of hidden. */}
                <td>{fixed(row.itemLevelMedian)}</td>
                <td>{fixed(row.combatPowerMedian)}</td>
                <td className={styles.share}>
                  {row.sampleStatus !== "READY" && `표본 ${whole(row.count)}명 · 참고값`}
                </td>
              </tr>
            ))}
          </tbody>
      </DataTable>
    )}
      <StatsBasis query={query} />
    </div>
  );
}

/**
 * 칭호 (api #314, checklist L44): every title seen worn, by how many of the
 * rosters LOAKraken has seen had a character wearing it. Worn only: the
 * official profile does not list titles that are owned but not worn.
 * Server and days apply; role, level and representative do not (said).
 */
// 순위 · 칭호 · 장착 원정대 · 비율
const TITLE_COLUMNS = rankingColumns([3.5, 24, 8, 6.5]);
const TITLE_COMPARE_COLUMNS = rankingColumns([3.5, 24, 8, 6.5, 8]);

/**
 * 최고 전투력 (L5): each character's highest combat power over its whole
 * history, overall and per class, over the same sample and filters. A cell
 * under the sample minimum has its count only. A block at the end of 분포
 * since the reference structure (PM 총괄 11-01): nothing under it to push.
 */
function BestBlock({ query }: { query: StatsQuery }) {
  const best = useQuery({
    queryKey: ["stats", "best", statsKey({ ...query, metric: undefined, width: undefined, percentileOf: undefined })],
    queryFn: ({ signal }) => fetchBestCombatPower(query, signal),
    staleTime: 5 * 60_000,
    placeholderData: keepPreviousData,
    ...quiet,
  });
  if (best.isError && !best.data) return isAbsent(best.error) ? null : <Problem error={best.error} onRetry={() => best.refetch()} />;
  if (!best.data) return null;
  const { meta, overall, classes } = best.data.data;
  const rows = classes.map((row) => ({
    className: row.className,
    count: row.value.count,
    sampleStatus: row.value.sampleStatus,
    combatPower: row.value.percentiles,
    mean: row.value.mean,
    max: row.value.max,
  }));
  const scale = quantileScale(rows);
  const ready = rows.filter((row) => row.sampleStatus === "READY").length;
  const short = overall.sampleStatus !== "READY";
  return (
    <section className={gemStyles.block} aria-labelledby="stats-best" {...pendingProps(best)}>
      <h2 id="stats-best" className={gemStyles.title}>
        최고 전투력 기록
      </h2>
      {/* Drawn anew per answer: numbers rewritten in place move (A7). */}
      <div key={best.dataUpdatedAt}>
        <p className={styles.notice}>
          조건에 맞는 캐릭터 {whole(meta.population)}명 중 최고 전투력 기록이 있는 {whole(overall.count)}명의, LOAKraken이
          확인한 이력에서 가장 높았던 전투력이에요.
          {(query.combatPowerMin != null || query.combatPowerMax != null) && " 전투력 범위 조건은 지금 전투력에 걸려요."}
          {short && ` 표본이 ${meta.minSample}명 미만이라 값은 보여 드리지 않아요.`}
        </p>
        <dl className={styles.bestSummary}>
          {[
            ["평균", overall.mean],
            ["중앙값", overall.percentiles?.p50],
            ["상위 10%", overall.percentiles?.p90],
            ["최고", overall.max],
          ].map(([name, value]) => (
            <div key={name as string}>
              <dt>{name}</dt>
              <dd>{value == null ? "-" : whole(value as number)}</dd>
            </div>
          ))}
        </dl>
        <SampleProgress ready={ready} total={rows.length} unit="직업" minSample={meta.minSample} />
        {rows.length > 0 && (
          <DataTable label="직업별 최고 전투력" className={styles.table} {...BEST_COLUMNS.tableProps}>
            <caption className={styles.srOnly}>직업별 최고 전투력</caption>
            {BEST_COLUMNS.colgroup}
            <thead>
              <tr>
                <th scope="col">#</th>
                <th scope="col" className={styles.left}>직업</th>
                <th scope="col">인원</th>
                <th scope="col">평균</th>
                <th scope="col" className={styles.wide}>최고 전투력 분포</th>
                <th scope="col">중앙값</th>
                <th scope="col">최고</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row, i) => (
                <tr key={row.className} data-short={row.sampleStatus !== "READY" || undefined}>
                  <td>{i + 1}</td>
                  <th scope="row">
                    <span className={styles.classCell}>
                      <ClassIcon name={row.className} size={20} />
                      {row.className}
                    </span>
                  </th>
                  <td>{whole(row.count)}</td>
                  <td>{whole(row.mean)}</td>
                  <td className={styles.wide}>
                    {/* Under the minimum the backend gives no value: the count only. */}
                    <Quantiles row={row} scale={scale} index={i} label="최고 전투력" shortNote={null} />
                  </td>
                  <td>{whole(row.combatPower?.p50)}</td>
                  <td>{whole(row.max)}</td>
                </tr>
              ))}
            </tbody>
          </DataTable>
        )}
      </div>
      <p className={styles.note}>
        분포 막대: 옅은 선 하위 10%~상위 10%, 진한 칸 가운데 50%, 세로선 중앙값. 표본이 {meta.minSample}명 미만인 칸은
        인원만 보여요.
      </p>
    </section>
  );
}

/** Grade order of the filter (the official grades high to low); others follow by name. */
const TITLE_GRADES = ["에스더", "고대", "유물", "전설", "영웅", "희귀", "고급", "일반"];
/** The grades the title table holds (11-08): always offered in the filter. */
const TITLE_FILTER_GRADES = ["고대", "유물", "전설", "희귀"];

/**
 * A title's name in its grade's text colour (the item grade tokens, >= 4.5:1 in
 * every theme); a grade we do not know (or none) stays in the plain colour, so
 * a new grade from the api never breaks the row (PM 총괄 11-08).
 */
function TitleName({
  row,
  title,
  child,
  numbers,
}: {
  row: EquippedTitle | null;
  title: string;
  child?: boolean;
  /** 장착 원정대 · 비율 (· 대비): shown under the name on phones, where those columns are hidden. */
  numbers: ReactNode;
}) {
  const key = gradeKey(row?.grade);
  return (
    <span className={styles.titleCell} data-child={child || undefined}>
      <span className={styles.titleLine}>
        {row?.grade && (
          <span className={styles.titleGrade} data-grade={key}>
            {row.grade}
          </span>
        )}
        <span className={styles.titleName} data-grade={key}>
          {title}
        </span>
      </span>
      {row?.condition && <small className={styles.titleCondition}>{row.condition}</small>}
      <span className={styles.titleNumbers}>{numbers}</span>
    </span>
  );
}

function TitlesTab({ query }: { query: StatsQuery }) {
  // A stored day (KST) instead of now, and another day to compare with
  // (칭호 contract v1.1): the days are all servers and 30 days only.
  const [date, setDate] = useState<string | null>(null);
  const [compare, setCompare] = useState<string | null>(null);
  const [grade, setGrade] = useState<string | null>(null);
  const dateId = useId();
  const compareId = useId();
  const dayHintId = useId();
  const titleQuery = titleEquipQuery({ ...query, date });
  const titles = useQuery({
    queryKey: ["title-equip", titleQuery],
    queryFn: ({ signal }) => fetchTitleEquip(titleQuery, signal),
    staleTime: 5 * 60_000,
    placeholderData: keepPreviousData,
    ...quiet,
  });
  // Before the first daily record (or an api without days yet) there are no
  // days: the day controls stay, disabled (A7: they are there from the first
  // paint, so a late or empty answer moves nothing, PM-프론트 #1411 P2).
  const dates = useQuery({
    queryKey: ["title-equip", "dates", titleQuery.server ?? ""],
    queryFn: ({ signal }) => fetchTitleDates(titleQuery.server, signal),
    staleTime: 30 * 60_000,
    // The last server's days until the new ones come: the day controls do not
    // blink out on a server change, moving the table (A7).
    placeholderData: keepPreviousData,
    ...quiet,
  });
  const days = dates.data?.data.dates ?? [];
  const compareQuery = titleEquipQuery({ server: query.server, date: compare });
  const other = useQuery({
    queryKey: ["title-equip", compareQuery],
    queryFn: ({ signal }) => fetchTitleEquip(compareQuery, signal),
    enabled: compare != null,
    staleTime: 5 * 60_000,
    placeholderData: keepPreviousData,
    ...quiet,
  });
  if (titles.isError && !titles.data) return <Problem error={titles.error} onRetry={() => titles.refetch()} />;
  if (!titles.data) return <p className={styles.muted}>칭호 통계를 불러오고 있어요…</p>;
  const { meta: sent, titles: rows } = titles.data.data;
  // The count names only the filters this table used (api #1343): never the level the api echoes but does not apply.
  const applied = appliedFilters(titles.data.data);
  const meta = { ...sent, conditions: appliedConditions(sent.conditions, applied) };
  const ready = meta.sampleStatus === "READY";
  // Only the compared day's own answer: its placeholder is the last answer of
  // that query (with no day picked, today's), which read as '±0%p' while the
  // day loaded. Until it comes the change is '-'.
  const compared = compare && !other.isPlaceholderData ? other.data?.data.titles ?? [] : [];
  const then = new Map(compared.map((row) => [row.title, row.equippedPercent]));
  // The title table's four grades always (a server without 고대 rows does not
  // drop a button and move the rest, A7), then any other grade the api sends.
  const extra = [...new Set(rows.map((row) => row.grade).filter((g): g is string => !!g && !TITLE_FILTER_GRADES.includes(g)))].sort(
    (a, b) => (TITLE_GRADES.indexOf(a) + 99) % 99 - (TITLE_GRADES.indexOf(b) + 99) % 99 || a.localeCompare(b, "ko"),
  );
  const grades = [...TITLE_FILTER_GRADES, ...extra];
  const groups = groupTitles(rows).filter(
    (group) => !grade || group.row?.grade === grade || group.children.some((child) => child.grade === grade),
  );
  const dayLabel = (day: string) => day.replaceAll("-", ". ");
  const columns = compare ? TITLE_COMPARE_COLUMNS : TITLE_COLUMNS;
  // The phone line under the name: the same values as the hidden columns. The
  // change sits in a slot of fixed width that never breaks, so its answer
  // ('-' → '+4.84%p') cannot wrap the line (PM-프론트 #1411 P3).
  const numbers = (row: EquippedTitle | null, title: string) => (
    <>
      {row ? `장착 원정대 ${whole(row.equippedRosters)}개` : "장착 원정대 -"} · {row ? equipShare(row) : "-"}
      {compare && (
        <>
          {" · "}
          <span className={styles.titleChange}>
            {dayLabel(compare)} 대비 <span>{shareChange(row?.equippedPercent, then.get(title))}</span>
          </span>
        </>
      )}
    </>
  );
  return (
    <div {...pendingProps(titles)}>
      {/* One line of what the table holds, over the table; drawn anew per
          answer, so a new count moves no text in place (A7, as the notice). */}
      {/* Its own key: the notice below is keyed by the same answer, and two
          siblings with one key left the old lines in the page. */}
      <p key={`summary-${titles.dataUpdatedAt}`} className={styles.titleSummary}>
        <strong>칭호 {whole(rows.filter((row) => !row.parentTitle).length)}종</strong> · 확인한 원정대 {whole(meta.population)}개 ·{" "}
        {date ? `${dayLabel(date)} 기록` : "지금"}
      </p>
      <div className={styles.titleBar}>
        <span className={styles.titleDay}>
          <label htmlFor={dateId}>기준일</label>
          <Select
            id={dateId}
            disabled={days.length === 0}
            aria-describedby={dayHintId}
            value={date ?? ""}
            onValueChange={(value) => {
              setDate(value || null);
              if (!value || value === compare) setCompare(null);
            }}
            items={[{ value: "", label: "지금" }, ...days.map((day) => ({ value: day, label: dayLabel(day) }))]}
          />
        </span>
        {/* Two days or more to set side by side (none right after deploy). */}
        <span className={styles.titleDay}>
          <label htmlFor={compareId}>비교</label>
          <Select
            id={compareId}
            disabled={days.length < 2}
            aria-describedby={dayHintId}
            value={compare ?? ""}
            onValueChange={(value) => setCompare(value || null)}
            items={[
              { value: "", label: "안 함" },
              ...days.filter((day) => day !== date).map((day) => ({ value: day, label: dayLabel(day) })),
            ]}
          />
        </span>
        {/* Only once the api sends grades (rows without them have nothing to filter). */}
        {rows.some((row) => row.grade) && (
          <span className={styles.segment} role="group" aria-label="등급">
            <button type="button" aria-pressed={grade == null} onClick={() => setGrade(null)}>
              전체
            </button>
            {grades.map((g) => (
              <button key={g} type="button" aria-pressed={grade === g} onClick={() => setGrade(grade === g ? null : g)}>
                {g}
              </button>
            ))}
          </span>
        )}
      </div>
      {/* Why 기준일 / 비교 may not open yet (PM 총괄 11-09): the first sentence always, the second while 비교 is off.
          The days come by their own request, so the line is always there and holds its room (no move, 320 · 360). */}
      <p id={dayHintId} className={styles.titleDayHint}>
        {`날짜 기록은 하루에 한 번 쌓여요.${days.length < 2 && dates.data ? " 비교는 이틀째부터 할 수 있어요." : ""}`}
      </p>
      {/* Fixed columns and a note of fixed height, drawn anew per answer: a
          server change moves nothing (A7, same as the ranking tables). */}
      <p key={`notice-${titles.dataUpdatedAt}`} className={`${styles.notice} ${styles.rankingNotice}`}>
        {sampleText(meta, "roster", "")} 중 그 칭호를 장착한 캐릭터가 있는 원정대의 비율이에요. 장착하지 않은 칭호는 알 수
        없어 세지 않아요{!ready && ` · 표본 ${meta.minSample}개 원정대 미만이라 참고값`}.
        {/* Always, while the table leaves a filter out: the bar shows those dimmed, and this says why. */}
        {unusedSentence(applied)}
        {date && " 기준일 기록은 최근 30일 기준이라 기간 조건을 쓰지 않아요."}
      </p>
      {groups.length === 0 ? (
        <p className={styles.muted}>{rows.length ? "이 등급의 칭호가 없어요." : "아직 확인한 칭호가 없어요."}</p>
      ) : (
        <DataTable label="칭호 장착 원정대 비율" className={`${styles.table} ${styles.titleTable}`} {...columns.tableProps}>
          <caption className={styles.srOnly}>칭호 장착 원정대 비율</caption>
          {columns.colgroup}
          <thead>
            <tr>
              <th scope="col">순위</th>
              <th scope="col" className={styles.left}>
                칭호
              </th>
              <th scope="col">장착 원정대</th>
              <th scope="col">비율</th>
              {compare && <th scope="col">{dayLabel(compare)} 대비</th>}
            </tr>
          </thead>
          <tbody key={`${titles.dataUpdatedAt}-${other.dataUpdatedAt}-${grade}`}>
            {groups.flatMap((group, i) => [
              <tr key={group.title}>
                <td>{whole(i + 1)}</td>
                <th scope="row">
                  <TitleName row={group.row} title={group.title} numbers={numbers(group.row, group.title)} />
                </th>
                <td>{group.row ? `${whole(group.row.equippedRosters)}개` : "-"}</td>
                <td data-strong>{group.row ? equipShare(group.row) : "-"}</td>
                {compare && <td>{shareChange(group.row?.equippedPercent, then.get(group.title))}</td>}
              </tr>,
              // Variants (첫 주 클리어 …) under their title, without a rank of their own.
              ...group.children.map((child) => (
                <tr key={child.title} data-child>
                  <td aria-hidden="true" />
                  <th scope="row">
                    <TitleName row={child} title={child.title} child numbers={numbers(child, child.title)} />
                  </th>
                  <td>{whole(child.equippedRosters)}개</td>
                  <td data-strong>{equipShare(child)}</td>
                  {compare && <td>{shareChange(child.equippedPercent, then.get(child.title))}</td>}
                </tr>
              )),
            ])}
          </tbody>
        </DataTable>
      )}
      {/* The rosters this table counts (PM 총괄 12-02, walk 2 P3): the cards above keep the page's characters, each
          labelled with its own unit, so the tab's two populations are named, not mixed. Keyed per answer like the
          summary line, so a new count moves no text after it (A7). */}
      <BasisNote
        key={titles.dataUpdatedAt}
        basis={{ ...meta, unit: "개 원정대" }}
        stale={titles.isPlaceholderData}
      />
    </div>
  );
}

/**
 * 휘장 (api #697 · #1291, PM 총괄 12-02 Wave C #19): of the characters whose profile was seen, the share wearing each
 * 휘장, as the api sends it (5 or more wearers, up to its limit; the rest on one hidden line). No 휘장 has a name in
 * the official profile, so each row is its official icon (from the official address, never stored here). The server
 * and the window are the only conditions it takes. Held like 칭호: drawn anew per answer, icons of fixed size.
 */
function EmblemsTab({ query }: { query: StatsQuery }) {
  const emblemQuery = emblemEquipQuery(query);
  const emblems = useQuery({
    queryKey: ["emblem-equip", emblemQuery],
    queryFn: ({ signal }) => fetchEmblemEquip(emblemQuery, signal),
    staleTime: 5 * 60_000,
    placeholderData: keepPreviousData,
    ...quiet,
  });
  const data = emblems.data?.data;
  // An answer without #1291's minimum (minCell · hidden · limit) never gets here: the contract requires them, so such an
  // answer fails like any invalid one and the box shows the problem (PM 총괄 #2264: fail closed, no cells under 5).
  const rows = data ? data.emblems.slice(0, EMBLEM_LIMIT) : [];
  const hidden = data && data.hidden.characters > 0 ? data.hidden : null;
  // The filters the answer used (api #1343; an older api: the server and the window). Unknown before the first answer.
  const applied = data ? appliedFilters(data) : null;
  const pct = (value: number) => `${value.toLocaleString("ko-KR", { maximumFractionDigits: 2 })}%`;
  // What the 휘장 answer is asked for, in the note's words (1,640 is the api's default level): its line is held for these,
  // the most it can name (an answer that used fewer names fewer).
  const asked = {
    activeDays: emblemQuery.activeDays ?? 30,
    server: emblemQuery.server ?? null,
    itemLevelMin: emblemQuery.itemLevelMin ?? API_ITEM_LEVEL_MIN,
    itemLevelMax: emblemQuery.itemLevelMax ?? null,
    role: emblemQuery.role ?? null,
    className: null,
    combatPowerMin: emblemQuery.combatPowerMin ?? null,
    combatPowerMax: emblemQuery.combatPowerMax ?? null,
    representativeOnly: !!emblemQuery.representativeOnly,
  };
  // The unused filters' sentence: seen whenever the answer left a filter out (the bar shows those dimmed, this says
  // why). Its room is always there, with the longest wording (an older api's), so neither a new answer nor the sentence
  // showing adds a line or moves anything (#2274 review).
  const said = applied ? unusedSentence(applied) : "";
  const unused = said || unusedSentence(new Set(SERVER_AND_DAYS));
  // The foot line under the box (reserved in every state): the hidden 휘장, then a short sample's note.
  const foot = data
    ? [
        hidden &&
          `장착 캐릭터가 ${whole(data.minCell)}명 미만인 휘장은 숨겼어요${hidden.percent != null ? ` · 숨긴 휘장 비율 합 ${pct(hidden.percent)}` : ""}.`,
        data.meta.sampleStatus !== "READY" && `표본 ${whole(data.meta.minSample)}명 미만이라 참고값이에요.`,
      ]
        .filter(Boolean)
        .join(" ")
    : "";
  // #2264 review (reserve, never dodge): from the switch on, every block holds the answer's shape — the summary's line,
  // a notice that reads the same before and after the answer, the box at the api limit's rows, the foot line — so the
  // answer landing late (a cold tap, a slow network) grows nothing. The prefetch above only makes it come sooner.
  return (
    <div {...pendingProps(emblems)}>
      {data ? (
        // One text node from the left: another answer's numbers change it in place, its start never moves (no remount).
        <p className={`${styles.titleSummary} ${styles.emblemSummary}`}>
          {`확인한 캐릭터 ${whole(data.meta.population)}명 · 휘장 없음 ${whole(data.withoutEmblem)}명`}
        </p>
      ) : (
        // The answer's shape only: the box's status line says it is loading (no dashes read aloud).
        <p className={`${styles.titleSummary} ${styles.emblemSummary}`} aria-hidden="true">
          확인한 캐릭터 -명 · 휘장 없음 -명
        </p>
      )}
      <p className={`${styles.notice} ${styles.rankingNotice}`}>
        LOAKraken이 확인한 캐릭터 중 그 휘장을 장착한 캐릭터의 비율이에요. 공식 정보에는 휘장 이름이 없어 아이콘으로만 보여
        드려요. 한 캐릭터가 휘장을 여러 개 달 수 있어 비율을 더하면 100%가 넘을 수 있어요.
        {/* Always in the line, unseen while every filter is used (#2274 review, a7 @360): nothing under it moves,
            whatever the width. */}
        <span className={said ? undefined : styles.unseen}>{unused}</span>
      </p>
      <div className={styles.emblemBox}>
        {emblems.isError && !data ? (
          emblemsNotYet(emblems.error instanceof StatsQueryError ? emblems.error.info.code : undefined) ? (
            <p className={styles.muted} data-centred="" role="status">
              휘장 통계는 아직 보여 드릴 수 없어요.
            </p>
          ) : (
            <div data-centred="">
              <Problem error={emblems.error} onRetry={() => emblems.refetch()} />
            </div>
          )
        ) : !data ? (
          <p className={styles.muted} data-centred="" role="status">
            휘장 통계를 불러오고 있어요…
          </p>
        ) : rows.length === 0 ? (
          <p className={styles.muted} data-centred="">
            아직 확인한 휘장이 없어요.
          </p>
        ) : (
        // Rows by place (#2264 review, no remount): row n stays row n on another answer and only its contents change —
        // fixed columns, numbers as one text node each from the left, the bar by transform — so nothing moves.
        <ol className={styles.emblemList} aria-label="휘장 장착 비율">
          {rows.map((row, i) => {
            const src = safeGameImage(row.iconUrl);
            return (
              <li key={i}>
                {/* The icon's name says the rank ('1위 휘장'): the number is for the eye only (a11y audit 12-02). */}
                <b aria-hidden="true">{whole(i + 1)}</b>
                <span className={styles.emblemIcon}>
                  {src ? (
                    // eslint-disable-next-line @next/next/no-img-element -- official CDN icon at a fixed size (as the character page)
                    <img src={src} alt={`${i + 1}위 휘장`} width={32} height={32} decoding="async" referrerPolicy="no-referrer" />
                  ) : (
                    <span role="img" aria-label={`${i + 1}위 휘장`} />
                  )}
                </span>
                <span className={styles.emblemTrack} aria-hidden="true">
                  <i style={{ transform: `scaleX(${Math.min(100, row.percent ?? 0) / 100})` }} />
                </span>
                <span data-strong>{row.percent == null ? "-" : pct(row.percent)}</span>
                <small>{`${whole(row.characters)}명`}</small>
              </li>
            );
          })}
        </ol>
        )}
      </div>
      <p className={`${styles.muted} ${styles.emblemFoot}`}>
        {foot || " "}
      </p>
      {/* Walk 2 F6 (PM 총괄 12-02): one population on the tab — the note says the characters the shares are counted over
          (this answer's meta), not the page sample. Drawn anew per answer like the note on every tab. Before the answer
          its shape stands from the tap (#2274 review): the same lines with dashes and the query's own conditions, so a
          late answer grows nothing at the tab's end; on a failure the room stays, unseen. */}
      {data ? (
        <BasisNote
          key={emblems.dataUpdatedAt}
          basis={{ ...data.meta, conditions: appliedConditions(data.meta.conditions, appliedFilters(data)) }}
          stale={emblems.isPlaceholderData}
          hold={asked}
        />
      ) : (
        <div className={emblems.isError ? styles.unseen : undefined} aria-hidden={emblems.isError || undefined}>
          <BasisNote basis={{ population: null, aggregatedAt: null, minSample: null, conditions: asked }} hold={asked} />
        </div>
      )}
    </div>
  );
}

/**
 * The filters the open tab's table uses (api #1343), for the bar: 칭호 the server and the window from the first paint
 * (what its answer says, and what an older api used), 휘장 what its answer says (every filter until it comes). Read
 * from the tab's own cached answer, never asked for here; the last answer's set holds while the next one comes, so no
 * control blinks on a server change. Other tabs use every filter.
 */
function useApplies(tab: Tab, query: StatsQuery): ReadonlySet<string> | undefined {
  const titleQuery = titleEquipQuery({ ...query, date: null });
  const title = useQuery({
    queryKey: ["title-equip", titleQuery],
    queryFn: ({ signal }) => fetchTitleEquip(titleQuery, signal),
    enabled: false,
    staleTime: 5 * 60_000,
    placeholderData: keepPreviousData,
    ...quiet,
  });
  const emblemQuery = emblemEquipQuery(query);
  const emblem = useQuery({
    queryKey: ["emblem-equip", emblemQuery],
    queryFn: ({ signal }) => fetchEmblemEquip(emblemQuery, signal),
    enabled: false,
    staleTime: 5 * 60_000,
    placeholderData: keepPreviousData,
    ...quiet,
  });
  if (tab === "titles") return appliedFilters(title.data?.data);
  if (tab === "emblems") return emblem.data ? appliedFilters(emblem.data.data) : undefined;
  return undefined;
}

/**
 * Statistics (B-3): summary + class quantile table + distribution and
 * server tabs, and a filter row. Filters live in the URL (shareable) and
 * apply at once; numbers are debounced.
 */
export function StatsView({
  initial,
  initialTab,
  titles = true,
  population = false,
  emblems = false,
  filling = false,
}: {
  initial: StatsQuery;
  initialTab: Tab;
  /** TITLE_STATS on this deployment (server flag): the '칭호' tab. */
  titles?: boolean;
  /** POPULATION_STATS on this deployment (server flag): the '전체 인구' tab. */
  population?: boolean;
  /** EMBLEM_STATS on this deployment (server flag, fail-closed): the '휘장' tab. */
  emblems?: boolean;
  /** ERA_FILLING_NOTICE (2부 day, server switch): the 'records are filling up' line in the hero. */
  filling?: boolean;
}) {
  // The tabs this deployment shows (server flags).
  const shown = (id: Tab) => (titles || id !== "titles") && (population || id !== "population") && (emblems || id !== "emblems");
  const [query, setQuery] = useState<StatsQuery>(initial);
  const [tab, setTab] = useState<Tab>(initialTab);
  // A menu link to another tab changes the URL without remounting the page:
  // follow it here (remounting replayed every chart twice on a tab click). Read
  // from the live address, not the server's prop: our own replaceState moves the
  // address too, so a link back to the first tab still counts as a change.
  const search = useSearchParams();
  const tabOf = (params: { get(name: string): string | null }): Tab => {
    const asked = params.get("tab") === "best" ? "distribution" : params.get("tab");
    return TABS.find((t) => t.id === asked && shown(t.id))?.id ?? "classes";
  };
  const addressTab = tabOf(search);
  const [urlTab, setUrlTab] = useState<Tab>(initialTab);
  // Tabs already shown on this visit: their bars come back at rest, not
  // regrown from the axis (user report 10-31: back and forth, every chart
  // shrank and grew again). Marked when left, so the first draw is not cut.
  const [drawn, setDrawn] = useState<ReadonlySet<Tab>>(() => new Set());
  const leave = (from: Tab) => {
    if (!drawn.has(from)) setDrawn(new Set(drawn).add(from));
  };
  if (addressTab !== urlTab) {
    setUrlTab(addressTab);
    if (addressTab !== tab) {
      leave(tab);
      setTab(addressTab);
    }
  }
  const [panelRef, tallest] = useTallest();
  // 휘장 (#2264 review): its answer is fetched before the tab is opened — a moment after the page settles and again on
  // intent (pointer over, focus, press) — so a switch draws the list at once instead of a loading line growing into it.
  const client = useQueryClient();
  const prefetchEmblems = useCallback(() => {
    if (!emblems) return;
    const asked = emblemEquipQuery(query);
    void client.prefetchQuery({
      queryKey: ["emblem-equip", asked],
      queryFn: ({ signal }) => fetchEmblemEquip(asked, signal),
      staleTime: 5 * 60_000,
    });
  }, [client, emblems, query]);
  useEffect(() => {
    if (!emblems || tab === "emblems") return;
    const timer = setTimeout(prefetchEmblems, 1200);
    return () => clearTimeout(timer);
  }, [emblems, tab, prefetchEmblems]);

  // The combat-power fields apply 400 ms after typing stops, through the apply of the render they were typed in: it
  // reads the tab and the query of now, not of then (#2419: a tab picked in between went back into the address). The
  // tab comes from the live address, read as above: a tab click writes it before the state is drawn, and a Back or menu
  // link moves it before the sync above runs, so no frame holds an older tab. Only apply stores the query.
  const last = useRef(query);
  function apply(picked: StatsQuery, nextTab = tabOf(new URLSearchParams(window.location.search))) {
    const next = settleRanges(picked, last.current);
    last.current = next;
    setQuery(next);
    const params = statsSearch(next);
    if (nextTab !== "classes") params.set("tab", nextTab);
    // A filter changed on the distribution tab keeps its metric, value and view.
    if (nextTab === "distribution")
      writeDistributionView(parseDistributionView(new URLSearchParams(window.location.search)), params);
    // A plain replaceState: router.replace re-rendered the dynamic page and moved it
    // (#1135), and the condition bar writes the address on every choice.
    window.history.replaceState(null, "", `${window.location.pathname}${params.size ? `?${params}` : ""}`);
  }
  // 전체 인구 counts every stored character (no filters): no bar, no cards.
  const filtered = tab !== "population";
  const applies = useApplies(tab, query);

  return (
    <div className={quote.page}>
      <a className={quote.skip} href="#stats-main">
        본문으로 건너뛰기
      </a>
      <SiteHeader />
      <main id="stats-main" className={styles.main}>
        <section className={styles.hero} aria-labelledby="stats-heading">
          <p className={styles.kicker}>통계</p>
          <h1 id="stats-heading">캐릭터 통계</h1>
          <p>LOAKraken이 확인한 캐릭터로 직업·전투력·서버 분포를 보여줘요.</p>
          {filling && <EraFillingNote what="통계" />}
        </section>

        <PillTabs
          aria-label="통계 보기"
          listClassName={styles.tabs}
          value={tab}
          onValueChange={(next) => {
            if (next !== tab) leave(tab);
            setTab(next as Tab);
            apply(last.current, next as Tab);
          }}
          panels={
            <PillTabsPanel value={tab} className={styles.panel}>
              <div
                ref={panelRef}
                style={tallest ? { minHeight: tallest } : undefined}
                data-drawn={drawn.has(tab) || undefined}
              >
                {/* Inside the room the panel keeps: on a tab change the bar
                    and cards stay put or leave with the tab's content, so
                    nothing that stays moves (A7). */}
                {filtered && <StatsFilters query={query} apply={(next) => apply(next)} applies={applies} />}
                {/* Not on 휘장 (walk 2 F6): the cards count the page sample, the tab another population (one number per tab). */}
                {filtered && tab !== "emblems" && <SummaryCards query={query} />}
                {tab === "classes" ? (
                  <ClassesTab query={query} />
                ) : tab === "distribution" ? (
                  <DistributionTab query={query} />
                ) : tab === "titles" ? (
                  <TitlesTab query={query} />
                ) : tab === "emblems" ? (
                  <EmblemsTab query={query} />
                ) : tab === "population" ? (
                  <PopulationTab server={query.server} problem={(error, retry) => <Problem error={error} onRetry={retry} />} />
                ) : (
                  <ServersTab query={query} />
                )}
              </div>
            </PillTabsPanel>
          }
        >
          {TABS.filter((t) => shown(t.id)).map((t) => (
            <PillTab
              key={t.id}
              value={t.id}
              {...(t.id === "emblems" && { onPointerEnter: prefetchEmblems, onFocus: prefetchEmblems, onPointerDown: prefetchEmblems })}
            >
              {t.label}
            </PillTab>
          ))}
        </PillTabs>
      </main>
    </div>
  );
}

export const STATS_TABS = TABS.map((t) => t.id);
export type StatsTab = Tab;
