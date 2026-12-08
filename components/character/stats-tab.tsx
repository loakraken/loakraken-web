"use client";

import { useContext, useId, useState, type ReactNode } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { InfoCircle } from "@/components/ui/icons/info-circle";
import { InlineOrb } from "@/components/landing/orb";
import { type Character } from "@/lib/character/model";
import { fetchHistory, fetchRankHistory, fetchTitles } from "@/lib/character/client";
import { METRICS, historySummary, shortDate, stepSeries } from "@/lib/character/history";
import { MINUTE, useClock } from "@/components/home/clock";
import { Panel } from "./panel";
import { SegmentedControl, SegmentedItem } from "@/components/ui/segmented-control";
import { fetchTitleEquip } from "@/lib/stats/client";
import { titleEquipQuery } from "@/lib/stats/title-equip";
import { titlePercent, titleRecordRows, titleRecordSummary } from "@/lib/character/title-record";
import { kstTime, number } from "./parts";
import styles from "./detail.module.css";
import { useCrossfade } from "@/lib/motion";
import { HistoryChart } from "./history-chart";
import { RANK_HISTORY_METRICS, RANK_SCOPES, isRankHistoryMetric, rankSeries, rankSummary, rankText, type RankHistoryMetric } from "@/lib/character/rank-history";
import { RankHistoryEnabled, TitleStatsEnabled } from "./tabs";
import { ProblemRoom, QueryProblem, queryProblemCopy } from "./query-problem";

/**
 * 현재 · 최고 · 변화 over a history chart (character screen checklist, 통계 탭
 * 3칸). Always three cells, also while loading (blank) and with one record
 * ("—" for the change), so the chart under them never moves. `text` writes a value (a rank: '123위'); `delta` is
 * the change in the reader's sense, positive = up (for a rank, the number got smaller).
 */
function HistoryCells({
  summary,
  text = number,
}: {
  summary?: { current: number; best: number; delta: number | null } | null;
  text?: (value: number) => string;
}) {
  const delta = summary?.delta;
  return (
    <dl className={styles.historyCells}>
      <div>
        <dt>현재</dt>
        <dd>{summary ? text(summary.current) : "\u00a0"}</dd>
      </div>
      <div>
        <dt>최고</dt>
        <dd>{summary ? text(summary.best) : "\u00a0"}</dd>
      </div>
      <div>
        <dt>변화</dt>
        <dd data-direction={delta == null || delta === 0 ? undefined : delta > 0 ? "up" : "down"}>
          {!summary ? "\u00a0" : delta == null ? "—" : delta === 0 ? "0" : `${delta > 0 ? "▲" : "▼"}${number(Math.abs(delta))}`}
        </dd>
      </div>
    </dl>
  );
}

/**
 * The three chart panels and the table panel with nothing drawn yet, holding the charts' height, so the records
 * arriving (or not) move nothing below (user 10-11: text jumping on first load). `line(i)` is what the i-th chart's
 * held box says: the loading line in the first, or that there is no record yet in each (PM 총괄 12-02: no box left
 * blank at rest). The table's toggle stays in place, disabled.
 */
function HeldHistoryPanels({ line }: { line: (index: number) => ReactNode }) {
  // The first box's line is also why the table's button cannot be pressed (#2229 review).
  const reason = useId();
  return (
    <>
      <div className={styles.chartGrid}>
        {METRICS.map(({ key, label }, i) => (
          <Panel key={key} title={label}>
            <HistoryCells />
            <div className={styles.chartHold} id={i === 0 ? reason : undefined}>
              {line(i)}
            </div>
          </Panel>
        ))}
      </div>
      <Panel
        title="기록 표"
        wide
        meta={
          <button type="button" className={styles.textButton} disabled aria-describedby={reason}>
            기록 보기
          </button>
        }
      >
        <RecordLine />
      </Panel>
    </>
  );
}

/**
 * 기록 표's line: 첫 기록 and 최근 확인 each on its own line at every width, and the held room the same two lines, so
 * the answer moves nothing whatever the width. As one line it fit at 1280 but wrapped to two at 320 over a one-line
 * hold, and everything below moved 20px when the records came in (out of view, so CLS never saw it; #2310 probe).
 */
function RecordLine({ first, last }: { first?: string; last?: string }) {
  const held = first == null;
  return (
    <p className={`${styles.muted} ${styles.recordLine}`} aria-hidden={held || undefined}>
      <span>{held ? " " : `첫 기록 ${first}`}</span>
      <span>{held ? " " : `최근 확인 ${last}`}</span>
    </p>
  );
}

export function StatsTab({ data }: { data: Character }) {
  const query = useQuery({
    queryKey: ["history", data.characterName, data.serverName],
    queryFn: ({ signal }) =>
      fetchHistory(data.characterName, data.serverName, signal),
    retry: false,
    staleTime: 60_000,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  const fade = useCrossfade(query.isPending);
  const points = query.data?.data.points ?? [];
  const [table, setTable] = useState(false);
  const rankHistoryOn = useContext(RankHistoryEnabled);
  // Minute clock (null until hydrated) for "~ 오늘 · N일".
  const now = useClock(MINUTE);
  const first = points[0];
  const single = points.length === 1;
  return (
    <div className={styles.layout}>
      <p className={styles.caption}>
        LOAKraken에서 이 캐릭터를 조회한 시점부터 기록돼요. 값이 바뀐
        시점만 점으로 남고, 마지막 값은 최근 확인 시각까지 이어서 그려요.
      </p>
      {query.isPending ? (
        <HeldHistoryPanels
          line={(i) =>
            i === 0 && (
              <p className={`${styles.muted} ${styles.orbLine}`} role="status">
                <InlineOrb /> 기록을 불러오고 있어요.
              </p>
            )
          }
        />
      ) : query.isError ? (
        // A problem (history off: 503 CHARACTER_HISTORY_DISABLED / UNAVAILABLE, or a failure): the loading state's
        // panels, the problem in the first box, so nothing below moves on every visit where history is off (#2229
        // review). The other boxes say the same title (its existing words), once for screen readers.
        <HeldHistoryPanels
          line={(i) =>
            i === 0 ? (
              <QueryProblem error={query.error} onRetry={() => query.refetch()} subject="기록을" />
            ) : (
              <p className={styles.muted} aria-hidden="true">
                {queryProblemCopy(query.error, "기록을").title}
              </p>
            )
          }
        />
      ) : !points.length ? (
        // No record yet: the loading state's panels, its line replaced, so nothing below moves (PM 총괄 12-02: it
        // collapsed to one panel and the title records jumped up).
        <HeldHistoryPanels
          line={(i) =>
            // The first line keeps the loading line's status role: the same live region, so its new text is read out.
            i === 0 ? (
              <p className={styles.muted} role="status">
                아직 기록이 없어요. 조회가 쌓이면 변화 그래프가 표시돼요.
              </p>
            ) : (
              <p className={styles.muted}>아직 기록이 없어요.</p>
            )
          }
        />
      ) : (
        <>
          <div ref={fade} className={styles.chartGrid}>
            {METRICS.map(({ key, label }, i) => {
              const steps = stepSeries(points, key);
              const summary = historySummary(steps, now ?? steps.at(-1)?.t ?? 0);
              return (
                <Panel
                  key={key}
                  title={label}
                  meta={summary ? `${shortDate(summary.since)} ~ 오늘 · ${number(summary.days)}일` : undefined}
                >
                  <HistoryCells summary={summary} />
                  {steps.length && single ? (
                    // One record: a flat line says nothing a chart could, and a new record comes only when a value
                    // changes (not on every lookup), so say when change starts to show (PM 총괄 12-02). In the chart's
                    // own held box (the loading state's), so nothing moves when the records land.
                    // Read once: the same sentence in each panel, the copies hidden from screen readers (#2229 review).
                    <div className={styles.chartHold} aria-hidden={i > 0 || undefined}>
                      <p className={styles.muted}>기록이 하나뿐이라 변화는 값이 바뀐 뒤부터 보여요.</p>
                    </div>
                  ) : steps.length ? (
                    <HistoryChart label={label} steps={steps} />
                  ) : (
                    <p className={styles.muted}>이 값은 기록되지 않았어요.</p>
                  )}
                </Panel>
              );
            })}
          </div>
          <Panel
            title="기록 표"
            wide
            meta={
              <button
                type="button"
                className={styles.textButton}
                onClick={() => setTable((v) => !v)}
                aria-expanded={table}
              >
                {table ? "접기" : `${points.length}개 기록 보기`}
              </button>
            }
          >
            {first && <RecordLine first={kstTime(first.observedAt)} last={kstTime(points.at(-1)!.lastConfirmedAt)} />}
            {table && (
              <div className={styles.tableWrap}>
                <table className={styles.table}>
                  <thead>
                    <tr>
                      <th scope="col">기록 시점</th>
                      <th scope="col">아이템 레벨</th>
                      <th scope="col">전투력</th>
                      <th scope="col">원정대</th>
                      <th scope="col">최근 확인</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[...points].reverse().map((point) => (
                      <tr key={point.observedAt}>
                        <td>{kstTime(point.observedAt)}</td>
                        <td>{number(point.itemLevel)}</td>
                        <td>{number(point.combatPower)}</td>
                        <td>{number(point.expeditionLevel)}</td>
                        <td>{kstTime(point.lastConfirmedAt)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>
        </>
      )}
      {rankHistoryOn && <RankHistorySection data={data} />}
      {/* Last on the tab: its loading never moves the charts above (A7). */}
      <TitleRecordPanel name={data.characterName} />
    </div>
  );
}

/**
 * 순위 기록 (api #1307, PM 총괄 12-03): the daily rank in all, server and class (the /rankings default, server-only
 * and single-class views), up to 35 days, by 전투력 or 아이템 레벨 as on /rankings. Three panels as the history
 * charts, each holding the chart's room in every state (loading, a problem, no record, one day), so 칭호 기록 below
 * never moves. The api answers new, excluded and unknown characters alike (200, no points): one neutral line, never
 * 'not found'. A metric switch keeps the shown ranks until the new ones land (no empty boxes in between).
 */
function RankHistorySection({ data }: { data: Character }) {
  const [metric, setMetric] = useState<RankHistoryMetric>("COMBAT_POWER");
  const query = useQuery({
    queryKey: ["rank-history", data.characterName, data.serverName, metric],
    queryFn: ({ signal }) => fetchRankHistory(data.characterName, data.serverName, metric, signal),
    retry: false,
    staleTime: 5 * 60_000,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    placeholderData: keepPreviousData,
  });
  const points = query.data?.data.points ?? [];
  const single = points.length === 1;
  const held = (line: (index: number) => ReactNode) =>
    RANK_SCOPES.map(({ key, label }, i) => (
      <Panel key={key} title={label}>
        <HistoryCells />
        <div className={styles.chartHold}>{line(i)}</div>
      </Panel>
    ));
  return (
    <div className={styles.rankHistory}>
      <div className={styles.rankHistoryBar}>
        <p className={styles.caption}>
          매일 집계하는 랭킹에서 이 캐릭터의 순위를 최근 35일까지 보여 드려요. 숫자가 작을수록 높은 순위예요.
        </p>
        <SegmentedControl
          aria-label="순위 기준"
          value={metric}
          onValueChange={(value) => isRankHistoryMetric(value) && setMetric(value)}
          orientation="horizontal"
          frame={false}
        >
          {RANK_HISTORY_METRICS.map((item) => (
            <SegmentedItem key={item.id} value={item.id}>
              {item.label}
            </SegmentedItem>
          ))}
        </SegmentedControl>
      </div>
      <div
        className={styles.chartGrid}
        aria-busy={query.isFetching || undefined}
        // The other metric's ranks stay until the new ones land: dimmed meanwhile (A8, as the roster list).
        data-stale={query.isPlaceholderData || undefined}
      >
        {query.isPending
          ? held((i) =>
              i === 0 && (
                <p className={`${styles.muted} ${styles.orbLine}`} role="status">
                  <InlineOrb /> 순위 기록을 불러오고 있어요.
                </p>
              ),
            )
          : query.isError
            ? held((i) =>
                i === 0 ? (
                  <QueryProblem error={query.error} onRetry={() => query.refetch()} subject="순위 기록을" />
                ) : (
                  <p className={styles.muted} aria-hidden="true">
                    {queryProblemCopy(query.error, "순위 기록을").title}
                  </p>
                ),
              )
            : !points.length
              ? held((i) =>
                  i === 0 ? (
                    <p className={styles.muted} role="status">
                      아직 순위 기록이 없어요. 랭킹에 집계되면 다음 날부터 쌓여요.
                    </p>
                  ) : (
                    <p className={styles.muted} aria-hidden="true">
                      아직 순위 기록이 없어요.
                    </p>
                  ),
                )
              : RANK_SCOPES.map(({ key, label }, i) => {
                  const steps = rankSeries(points, key);
                  const summary = rankSummary(steps);
                  return (
                    <Panel key={key} title={label}>
                      <HistoryCells summary={summary} text={rankText} />
                      {steps.length && !single ? (
                        <HistoryChart label={label} steps={steps} rank />
                      ) : (
                        // One day: a lone dot says nothing a chart could. Read once (the copies hidden).
                        <div className={styles.chartHold} aria-hidden={i > 0 || undefined}>
                          <p className={styles.muted}>기록이 하루뿐이라 변화는 다음 집계부터 보여요.</p>
                        </div>
                      )}
                    </Panel>
                  );
                })}
      </div>
    </div>
  );
}

/**
 * 칭호 기록 (user 10-31, api #697): this roster's titles, rarest first by our
 * equip-record rate, with the date we first saw each. The rate is a lower
 * bound (the official profile shows only the worn title), so it is called
 * 장착 기록 비율 and the note says so; a title whose sample is not ready reads
 * "표본 N명 — 모으는 중" and sits last. No 획득 조건: the official data has none.
 */
function TitleRecordPanel({ name }: { name: string }) {
  const noteId = useId();
  const titles = useQuery({
    queryKey: ["roster-titles", name],
    queryFn: ({ signal }) => fetchTitles(name, signal),
    staleTime: 5 * 60_000,
  });
  const ratesOn = useContext(TitleStatsEnabled);
  const rates = useQuery({
    queryKey: ["title-equip", titleEquipQuery({})],
    queryFn: ({ signal }) => fetchTitleEquip(titleEquipQuery({}), signal),
    enabled: ratesOn,
    staleTime: 5 * 60_000,
    retry: false,
  });
  const waiting = titles.isPending || (ratesOn && rates.isPending);
  const fade = useCrossfade(waiting);
  const rows = titleRecordRows(titles.data?.data.titles ?? [], rates.data?.data.titles ?? []);
  const summary = titleRecordSummary(rows);
  const population = rates.data?.data.meta?.population;
  // A failed rate read is not "collecting": the cells say "-" and a line says why.
  const ratesFailed = ratesOn && rates.isError;
  return (
    <Panel title="칭호 기록" wide meta={titles.data ? `${summary.count}개` : undefined}>
      <p className={`${styles.titleNote} ${styles.titleRecordNote}`} id={noteId}>
        <span className={styles.titleInfo}>
          <InfoCircle size={13} aria-hidden="true" />
          공식 정보는 장착 중인 칭호만 보여 줘서, 장착 기록 비율은 실제 보유율보다 낮을 수 있어요
          {population != null && ` · 표본 원정대 ${population.toLocaleString("ko-KR")}개`}
        </span>
      </p>
      {waiting ? (
        <ProblemRoom subject="칭호 기록을">
          <p className={`${styles.muted} ${styles.orbLine}`} role="status">
            <InlineOrb /> 칭호 기록을 불러오고 있어요.
          </p>
        </ProblemRoom>
      ) : titles.isError ? (
        <ProblemRoom subject="칭호 기록을">
          <QueryProblem error={titles.error} onRetry={() => titles.refetch()} subject="칭호 기록을" />
        </ProblemRoom>
      ) : rows.length === 0 ? (
        <ProblemRoom subject="칭호 기록을">
          <p className={styles.muted}>
            아직 확인한 칭호가 없어요. 원정대 캐릭터를 조회하면 그때 장착한 칭호가 기록돼요.
          </p>
        </ProblemRoom>
      ) : (
        // The list too sits in the problem's room: a list shorter than the loading room keeps it (PM-프론트 #2249 gate).
        <ProblemRoom subject="칭호 기록을">
        <div ref={fade}>
          {ratesFailed && <p className={styles.muted}>장착 기록 비율을 불러오지 못했어요. 칭호와 첫 기록만 보여요.</p>}
          <dl className={styles.titleSummary}>
            <div>
              <dt>칭호 수</dt>
              <dd>{`${summary.count}개`}</dd>
            </div>
            <div>
              <dt>가장 희귀</dt>
              <dd>
                {summary.rarest ? (
                  <>
                    {summary.rarest.title} <b>{titlePercent(summary.rarest.percent!)}</b>
                  </>
                ) : ratesFailed ? (
                  "-"
                ) : (
                  "모으는 중"
                )}
              </dd>
            </div>
            <div>
              <dt>첫 기록</dt>
              <dd>{summary.first ?? "-"}</dd>
            </div>
          </dl>
          <div className={styles.tableWrap}>
            <table className={`${styles.table} ${styles.titleTable}`} aria-label="칭호 기록 표" aria-describedby={noteId}>
              <thead>
                <tr>
                  <th scope="col">칭호</th>
                  <th scope="col">장착 기록 비율</th>
                  <th scope="col">첫 기록</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.title}>
                    <th scope="row">{row.title}</th>
                    <td data-collecting={row.percent == null || undefined}>
                      {row.percent != null
                        ? titlePercent(row.percent)
                        : ratesFailed
                          ? "-"
                          : row.sample != null
                            ? `표본 ${row.sample}명 — 모으는 중`
                            : "모으는 중"}
                    </td>
                    <td>{row.firstObservedDate}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
        </ProblemRoom>
      )}
    </Panel>
  );
}
