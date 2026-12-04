"use client";

// 직업 비율 추이 (api #1287, PM 총괄 12-02): each built day's class shares from LOAKraken's daily snapshots, on the 인구
// tab's 직업별 view. The 5 largest latest shares at first, up to 8 picked; a day not built is skipped, a class's null
// share (a cell under 5) is a gap with '—' in the reading. A line wears its class's 직업군 colour (as the legend and bars
// above) and a dash fixed per class, with a legend naming each (never colour alone). The box holds its height in every
// state and the picker is there from the first paint to the last, so nothing below moves.
import { useMemo, useState, useCallback, type CSSProperties, type ReactNode } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useChartScrub, ChartCrosshair, ChartTooltip } from "@/components/ui/chart-scrub";
import { fetchClassShareTrend, isAbsent } from "@/lib/stats/client";
import { niceTicks } from "@/lib/character/history";
import {
  DEFAULT_TREND_DAYS,
  TREND_DAYS,
  TREND_MAX_CLASSES,
  defaultTrendClasses,
  latestShare,
  trendLineStyle,
  trendReady,
  trendSeries,
  type TrendDays,
} from "@/lib/stats/class-share-trend";
import styles from "./class-share-trend.module.css";

const H = 220;
const PAD = { top: 12, right: 12, bottom: 24, left: 40 };
const share = (v: number) => `${v.toLocaleString("ko-KR", { maximumFractionDigits: 2 })}%`;
const day = (iso: string) => {
  const [, m, d] = iso.split("-").map(Number);
  return `${m}월 ${d}일`;
};

/**
 * `classes`: the 직업별 list drawn just above (the population answer, already here), in its order — the picker is
 * there before the trend arrives and never reorders, so the answer moves nothing (each button's share slot is fixed).
 * `problem`: the tab's own error box (message, retry and the 429 countdown).
 */
export function ClassShareTrend({
  classes,
  problem,
}: {
  classes: readonly string[];
  problem: (error: unknown, retry: () => void) => ReactNode;
}) {
  const [days, setDays] = useState<TrendDays>(DEFAULT_TREND_DAYS);
  const [picked, setPicked] = useState<string[] | null>(null);
  const query = useQuery({
    queryKey: ["class-share-trend", days],
    queryFn: ({ signal }) => fetchClassShareTrend(days, signal),
    placeholderData: keepPreviousData,
    retry: false,
    staleTime: 10 * 60_000,
    refetchOnWindowFocus: false,
  });
  const trend = query.data?.data;
  const series = useMemo(() => (trend ? trendSeries(trend) : []), [trend]);
  // Under two built days there is nothing to draw: the picker stays (same buttons, '—'), none can be picked.
  const ready = trend ? trendReady(trend) : false;
  const shown = ready ? (picked ?? defaultTrendClasses(series)) : [];
  // The tab's own class order, then any class only the trend names (none expected).
  const order = useMemo(() => [...classes, ...series.map((s) => s.className).filter((n) => !classes.includes(n))], [classes, series]);
  const latestOf = (name: string) => {
    const s = series.find((x) => x.className === name);
    return s ? latestShare(s) : null;
  };
  const toggle = (name: string) =>
    setPicked((now) => {
      const list = now ?? shown;
      if (list.includes(name)) return list.filter((n) => n !== name);
      return list.length >= TREND_MAX_CLASSES ? list : [...list, name];
    });

  // An api without the endpoint yet (the web out before api #1287): not an error. The section was already drawn (with
  // its loading box), so it stays, held, with a plain note and the picker at '—' — leaving now would move the page.
  const absent = isAbsent(query.error) && !trend;
  const closed = absent || (Boolean(trend) && !ready);

  return (
    <section className={styles.trend} aria-labelledby="class-share-trend">
      <div className={styles.head}>
        <h3 id="class-share-trend">직업 비율 추이</h3>
        <span className={styles.chips} role="group" aria-label="기간">
          {TREND_DAYS.map((d) => (
            <button key={d} type="button" aria-pressed={d === days} onClick={() => setDays(d)}>
              {d}일
            </button>
          ))}
        </span>
      </div>
      <p className={styles.note}>하루에 한 번 남긴 기록으로 그려요. 기록이 없는 날은 건너뛰어요.</p>
      {/* A day chip keeps the last chart until the new answer: dimmed (as the other stats boxes) and busy meanwhile. */}
      <div className={styles.box} data-stale={query.isPlaceholderData || undefined} aria-busy={query.isPlaceholderData || undefined}>
        {absent ? (
          <p className={styles.muted}>직업 비율 추이는 곧 볼 수 있어요.</p>
        ) : query.isError && !trend ? (
          <div className={styles.held}>{problem(query.error, () => query.refetch())}</div>
        ) : !trend ? (
          <p className={styles.muted} role="status">
            직업 비율 추이를 불러오고 있어요.
          </p>
        ) : !ready ? (
          <p className={styles.muted}>기록이 이틀 이상 쌓이면 보여 드려요.</p>
        ) : shown.length === 0 ? (
          <p className={styles.muted}>아래에서 그릴 직업을 골라 주세요.</p>
        ) : (
          <TrendChart series={series.filter((s) => shown.includes(s.className))} />
        )}
      </div>
      {/* There from before the answer to every answer (under two days or no endpoint too, then '—' and nothing to
          pick), so it never appears or leaves late. */}
        <ul className={styles.picker} aria-label={`그릴 직업(${TREND_MAX_CLASSES}개까지)`}>
          {order.map((name) => {
            const on = shown.includes(name);
            const full = !on && shown.length >= TREND_MAX_CLASSES;
            const latest = latestOf(name);
            const line = trendLineStyle(name);
            return (
              <li key={name}>
                <button
                  type="button"
                  aria-pressed={on}
                  aria-disabled={full || closed || undefined}
                  title={absent ? "아직 고를 수 없어요" : closed ? "기록이 이틀 이상 쌓이면 고를 수 있어요" : full ? `${TREND_MAX_CLASSES}개까지 고를 수 있어요` : undefined}
                  onClick={() => !full && ready && toggle(name)}
                  style={on ? ({ "--line": line.colour } as CSSProperties) : undefined}
                >
                  {/* The line's own look (colour and dash) as its legend mark; bare while not picked, same size. */}
                  <svg className={styles.swatch} viewBox="0 0 18 4" aria-hidden="true">
                    <line x1="0" x2="18" y1="2" y2="2" strokeDasharray={line.dash || undefined} />
                  </svg>
                  {name}
                  <small>{closed ? "—" : !trend ?"\u00a0" : !ready || latest == null ? "—" : share(latest)}</small>
                </button>
              </li>
            );
          })}
        </ul>
    </section>
  );
}

function TrendChart({ series }: { series: ReturnType<typeof trendSeries> }) {
  const [W, setW] = useState(600);
  const measure = useCallback((node: HTMLDivElement | null) => {
    if (!node) return;
    const observer = new ResizeObserver(([entry]) => {
      const width = Math.round(entry.contentRect.width);
      if (width > 0) setW(width);
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  const dates = series[0]?.points.map((p) => p.date) ?? [];
  const values = series.flatMap((s) => s.points.flatMap((p) => (p.share == null ? [] : [p.share])));
  const ticks = niceTicks(0, Math.max(1, ...values));
  const top = ticks.at(-1)!;
  const times = dates.map((d) => Date.parse(d));
  const t0 = times[0] ?? 0;
  const t1 = Math.max(times.at(-1) ?? 1, t0 + 1);
  const x = (i: number) => PAD.left + ((times[i] - t0) / (t1 - t0)) * (W - PAD.left - PAD.right);
  const y = (v: number) => H - PAD.bottom - (v / top) * (H - PAD.top - PAD.bottom);
  const { active, svgProps } = useChartScrub({ count: dates.length, xOf: x, viewWidth: W });
  const path = (points: { share: number | null }[]) => {
    let d = "";
    let pen = false;
    points.forEach((p, i) => {
      if (p.share == null) return void (pen = false);
      d += `${pen ? "L" : "M"}${x(i).toFixed(1)},${y(p.share).toFixed(1)}`;
      pen = true;
    });
    return d;
  };
  const colour = (name: string) => trendLineStyle(name).colour;
  // Nothing to place (no line, so no dates): draw nothing rather than read a first date that is not there.
  if (!dates.length) return null;
  return (
    <div ref={measure} className={styles.chart}>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={`직업 비율 추이, ${day(dates[0])}부터 ${day(dates.at(-1)!)}까지, ${series.map((s) => s.className).join(" · ")}`}
        {...svgProps}
        style={{ ...svgProps.style, height: H }}
      >
        {ticks.map((t) => (
          <g key={t}>
            <line x1={PAD.left} x2={W - PAD.right} y1={y(t)} y2={y(t)} className={styles.grid} />
            <text x={PAD.left - 6} y={y(t)} className={styles.axis} textAnchor="end" dominantBaseline="middle">
              {t}%
            </text>
          </g>
        ))}
        <text x={PAD.left} y={H - 6} className={styles.axis}>
          {day(dates[0])}
        </text>
        <text x={W - PAD.right} y={H - 6} className={styles.axis} textAnchor="end">
          {day(dates.at(-1)!)}
        </text>
        {series.map((s) => (
          <g key={s.className} style={{ "--line": colour(s.className) } as CSSProperties}>
            <path
              d={path(s.points)}
              className={styles.line}
              data-class={s.className}
              strokeDasharray={trendLineStyle(s.className).dash || undefined}
            />
            {/* A point alone between gaps is drawn as a dot, so it is not lost. */}
            {s.points.map((p, i) =>
              p.share != null && s.points[i - 1]?.share == null && s.points[i + 1]?.share == null ? (
                <circle key={p.date} cx={x(i)} cy={y(p.share)} r={4} className={styles.dot} />
              ) : null,
            )}
          </g>
        ))}
        {active != null && <ChartCrosshair x={x(active)} y0={PAD.top} y1={H - PAD.bottom} />}
      </svg>
      {active != null && (
        <ChartTooltip key={dates[active]} x={x(active)} y={PAD.top + 4} boxWidth={W}>
          <strong>{day(dates[active])}</strong>
          {series.map((s) => (
            <span key={s.className} className={styles.reading} style={{ "--line": colour(s.className) } as CSSProperties}>
              {s.className} {s.points[active].share == null ? "—" : share(s.points[active].share!)}
            </span>
          ))}
        </ChartTooltip>
      )}
      <p className={styles.srOnly} aria-live="polite">
        {active != null
          ? `${day(dates[active])} ${series.map((s) => `${s.className} ${s.points[active].share == null ? "없음" : share(s.points[active].share!)}`).join(", ")}`
          : ""}
      </p>
    </div>
  );
}
