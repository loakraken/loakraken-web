"use client";

// 직업 비율 추이 (api #1287, PM 총괄 12-02): each built day's class shares from LOAKraken's daily snapshots, on the 인구
// tab's 직업별 view. The 5 largest latest shares at first, up to 8 picked; a day not built is skipped, a class's null
// share (a cell under 5) is a gap with '—' in the reading. Lines take the site's 8 class-group colours in pick order,
// with a legend naming each (never colour alone). The box holds its height in every state, so nothing below moves.
import { useMemo, useState, useCallback, type CSSProperties } from "react";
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
  trendReady,
  trendSeries,
  type TrendDays,
} from "@/lib/stats/class-share-trend";
import styles from "./class-share-trend.module.css";

const H = 220;
const PAD = { top: 12, right: 12, bottom: 24, left: 40 };
const COLOURS = ["warrior", "martial", "hunter", "mage", "assassin", "specialist", "guardian", "other"].map((g) => `var(--group-${g})`);
const share = (v: number) => `${v.toLocaleString("ko-KR", { maximumFractionDigits: 2 })}%`;
const day = (iso: string) => {
  const [, m, d] = iso.split("-").map(Number);
  return `${m}월 ${d}일`;
};

/**
 * `classes`: the 직업별 list drawn just above (the population answer, already here), in its order — the picker is
 * there before the trend arrives and never reorders, so the answer moves nothing (each button's share slot is fixed).
 */
export function ClassShareTrend({ classes }: { classes: readonly string[] }) {
  const [days, setDays] = useState<TrendDays>(DEFAULT_TREND_DAYS);
  // Colour slots: a class keeps its slot (its colour) while picked; unpicking leaves a hole the next pick fills, so the
  // other lines never repaint.
  const [slots, setSlots] = useState<(string | null)[] | null>(null);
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
  const current = slots ?? defaultTrendClasses(series);
  const shown = current.filter((n): n is string => n != null);
  // The tab's own class order, then any class only the trend names (none expected).
  const order = useMemo(() => [...classes, ...series.map((s) => s.className).filter((n) => !classes.includes(n))], [classes, series]);
  const latestOf = (name: string) => {
    const s = series.find((x) => x.className === name);
    return s ? latestShare(s) : null;
  };
  const toggle = (name: string) =>
    setSlots((now) => {
      const list = [...(now ?? current)];
      const at = list.indexOf(name);
      if (at >= 0) {
        list[at] = null;
        return list;
      }
      if (list.filter((n) => n != null).length >= TREND_MAX_CLASSES) return now;
      const hole = list.indexOf(null);
      if (hole >= 0) list[hole] = name;
      else list.push(name);
      return list;
    });

  // An api without the endpoint (the web out before api #1287): the chart is left out, not shown as an error.
  if (isAbsent(query.error) && !trend) return null;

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
        {query.isError && !trend ? (
          <p className={styles.muted} role="status">직업 비율 추이를 불러오지 못했어요.</p>
        ) : !trend ? (
          <p className={styles.muted} role="status">
            직업 비율 추이를 불러오고 있어요.
          </p>
        ) : !trendReady(trend) ? (
          <p className={styles.muted}>기록이 이틀 이상 쌓이면 보여 드려요.</p>
        ) : (
          <TrendChart series={series.filter((s) => shown.includes(s.className))} slots={current} />
        )}
      </div>
      {/* Hidden only when the answer has under two days (nothing to draw); before the answer it is there, so it never appears late. */}
      {!(trend && !trendReady(trend)) && (
        <ul className={styles.picker} aria-label={`그릴 직업(${TREND_MAX_CLASSES}개까지)`}>
          {order.map((name) => {
            const on = shown.includes(name);
            const full = !on && shown.length >= TREND_MAX_CLASSES;
            const latest = latestOf(name);
            return (
              <li key={name}>
                <button
                  type="button"
                  aria-pressed={on}
                  aria-disabled={full || undefined}
                  title={full ? `${TREND_MAX_CLASSES}개까지 고를 수 있어요` : undefined}
                  onClick={() => !full && trend && toggle(name)}
                  style={on ? ({ "--line": COLOURS[current.indexOf(name)] } as CSSProperties) : undefined}
                >
                  {name}
                  <small>{!trend ? "\u00a0" : latest == null ? "—" : share(latest)}</small>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function TrendChart({ series, slots }: { series: ReturnType<typeof trendSeries>; slots: readonly (string | null)[] }) {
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
  const colour = (name: string) => COLOURS[slots.indexOf(name)];
  // The last slot is the grey one (no hue of its own): its line is also dashed, so it is not told by colour alone.
  const dashed = (name: string) => slots.indexOf(name) === COLOURS.length - 1;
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
            <path d={path(s.points)} className={styles.line} data-dashed={dashed(s.className) || undefined} />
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
