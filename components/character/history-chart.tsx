"use client";

import {
  useCallback,
  useId,
  useMemo,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from "react";
import { niceTicks, valueAt, type Step } from "@/lib/character/history";
import { RANK_DAY, rankText, rankTicks } from "@/lib/character/rank-history";
import { kstClockText } from "@/lib/time/kst-clock";
import { lazyDateFormat } from "@/lib/time/lazy-format";
import styles from "./history-chart.module.css";

const DEFAULT_W = 560;
const H = 180;
const PAD = { top: 12, right: 16, bottom: 26, left: 52 };
const fmt = (v: number) =>
  v.toLocaleString("ko-KR", { maximumFractionDigits: 2 });
const day = lazyDateFormat("ko-KR", {
  timeZone: "Asia/Seoul",
  month: "numeric",
  day: "numeric",
});
/** "11월 29일 오전 5:22": the same text on the server and in every browser (lib/time/kst-clock, hydration #418). */
const stamp = { format: (at: number | Date) => kstClockText(at) };

/**
 * Single-series step chart, drawn as Bencho's Balance chart draws its line
 * (2.1px stroke, nothing under it, a ring on the reading, a 28% guide while
 * reading back) in the window's direction colour. It stays a STEP line: a
 * level or a combat power holds between two checks, so a smoothed curve would
 * draw values that were never there.
 *
 * `rank` (순위 기록, api #1307): one value per KST day, 1 = top. The axis is flipped (1위 at the top, so a better
 * rank reads as going up and takes the up colour), values read 'N위' on whole-number ticks, the line breaks over a
 * day with no record (nothing drawn for it), and the readout names the day only ('최근 집계 12월 3일').
 */
export function HistoryChart({
  label,
  steps,
  rank = false,
}: {
  label: string;
  steps: Step[];
  rank?: boolean;
}) {
  const id = useId();
  // Draw at the real width so axis text keeps its intended size.
  const [W, setW] = useState(DEFAULT_W);
  const measure = useCallback((node: HTMLElement | null) => {
    if (!node) return;
    const observer = new ResizeObserver(([entry]) => {
      const width = Math.round(entry.contentRect.width);
      if (width > 0) setW(width);
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  const [hover, setHover] = useState<number | null>(null);
  const geometry = useMemo(() => {
    const t0 = steps[0].t;
    const t1 = Math.max(steps.at(-1)!.t, t0 + 60_000);
    const values = steps.map((s) => s.v);
    const ticks = (rank ? rankTicks : niceTicks)(Math.min(...values), Math.max(...values));
    const v0 = ticks[0];
    const v1 = ticks.at(-1)!;
    const x = (t: number) =>
      PAD.left + ((t - t0) / (t1 - t0)) * (W - PAD.left - PAD.right);
    const share = (v: number) => ((v - v0) / (v1 - v0 || 1)) * (H - PAD.top - PAD.bottom);
    const y = (v: number) => (rank ? PAD.top + share(v) : H - PAD.bottom - share(v));
    let line = `M${x(steps[0].t)},${y(steps[0].v)}`;
    for (let i = 1; i < steps.length; i++)
      line +=
        rank && steps[i].t - steps[i - 1].t > RANK_DAY
          ? ` M${x(steps[i].t)},${y(steps[i].v)}`
          : ` H${x(steps[i].t)} V${y(steps[i].v)}`;
    return { t0, t1, ticks, x, y, line };
  }, [steps, W, rank]);
  const { t0, t1, ticks, x, y, line } = geometry;
  const last = steps.at(-1)!;
  // Crosshair snaps to observation times so readers land on real data.
  const stops = steps.map((s) => s.t);
  const active = hover ?? null;
  const activeValue = active != null ? valueAt(steps, active) : null;
  // A rank goes up as its number goes down.
  const better = rank ? steps[0].v - last.v : last.v - steps[0].v;
  const direction = better > 0 ? "up" : better < 0 ? "down" : "flat";
  const text = rank ? rankText : fmt;
  const when = rank ? (t: number) => day.format(t) : stamp.format;
  // A day with no record on either side draws no line: a dot keeps it visible.
  const lone = rank
    ? steps.filter(
        (s, i) =>
          (i === 0 || s.t - steps[i - 1].t > RANK_DAY) &&
          (i === steps.length - 1 || steps[i + 1].t - s.t > RANK_DAY) &&
          s !== last,
      )
    : [];

  function onMove(event: PointerEvent<SVGSVGElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    const px = ((event.clientX - box.left) / box.width) * W;
    const t = t0 + ((px - PAD.left) / (W - PAD.left - PAD.right)) * (t1 - t0);
    const nearest = stops.reduce(
      (best, s) => (Math.abs(s - t) < Math.abs(best - t) ? s : best),
      stops[0],
    );
    setHover(nearest);
  }
  function onKey(event: KeyboardEvent<SVGSVGElement>) {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    const index = hover == null ? stops.length - 1 : stops.indexOf(hover);
    const next = Math.min(
      stops.length - 1,
      Math.max(0, index + (event.key === "ArrowRight" ? 1 : -1)),
    );
    setHover(stops[next]);
  }

  return (
    <figure className={styles.figure} ref={measure}>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className={styles.svg}
        role="img"
        data-direction={direction}
        data-scrub={active != null || undefined}
        aria-label={`${label} 변화 그래프. 화살표 키로 기록 시점을 이동할 수 있어요.`}
        aria-describedby={`${id}-readout`}
        tabIndex={0}
        onPointerMove={onMove}
        onPointerLeave={() => setHover(null)}
        onKeyDown={onKey}
        onBlur={() => setHover(null)}
      >
        {ticks.map((tick) => (
          <g key={tick}>
            <line
              x1={PAD.left}
              x2={W - PAD.right}
              y1={y(tick)}
              y2={y(tick)}
              className={styles.grid}
            />
            <text
              x={PAD.left - 8}
              y={y(tick)}
              className={styles.tick}
              textAnchor="end"
              dominantBaseline="middle"
            >
              {text(tick)}
            </text>
          </g>
        ))}
        <text x={PAD.left} y={H - 6} className={styles.tick}>
          {day.format(t0)}
        </text>
        <text
          x={W - PAD.right}
          y={H - 6}
          className={styles.tick}
          textAnchor="end"
        >
          {day.format(t1)}
        </text>
        <path d={line} className={`${styles.line} k-draw`} pathLength={1} />
        {lone.map((s) => (
          // 8px across (the marker floor), a step under the latest day's 9px dot.
          <circle key={s.t} cx={x(s.t)} cy={y(s.v)} r={4} className={styles.dot} />
        ))}
        <circle cx={x(last.t)} cy={y(last.v)} r={4.5} className={styles.dot} />
        {active != null && activeValue != null && (
          <g aria-hidden="true">
            <line
              x1={x(active)}
              x2={x(active)}
              y1={PAD.top}
              y2={H - PAD.bottom}
              className={styles.crosshair}
            />
            <circle
              cx={x(active)}
              cy={y(activeValue)}
              r={4.5}
              className={styles.dot}
            />
          </g>
        )}
      </svg>
      <p id={`${id}-readout`} className={styles.readout} aria-live="polite">
        {active != null && activeValue != null ? (
          <>
            <strong>{text(activeValue)}</strong> {when(active)}
          </>
        ) : (
          <>
            {rank ? "최근 집계" : "최근 확인"} {when(last.t)}
          </>
        )}
      </p>
    </figure>
  );
}
