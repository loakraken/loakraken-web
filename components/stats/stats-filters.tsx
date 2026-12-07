"use client";

import { FpEnd } from "@/components/ui/fp-end";
import { useEffect, useId, useRef, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Select } from "@/components/ui/select";
import { SegmentedControl, SegmentedItem } from "@/components/ui/segmented-control";
import { pendingProps } from "@/lib/api/pending";
import { fetchStats } from "@/lib/stats/client";
import { controlApplies } from "@/lib/stats/applied-filters";
import { statsKey, whole, type StatsQuery } from "@/lib/stats/model";
import { HelpInfo } from "./basis-note";
import styles from "./stats.module.css";
import { lazyDateFormat } from "@/lib/time/lazy-format";

export const STATS_SERVERS = ["루페온", "실리안", "아만", "아브렐슈드", "카단", "카마인", "카제로스", "니나브"];
/** 1,640 is the backend default (sent as nothing); the rest are the usual cuts. */
const LEVELS = [1640, 1660, 1680, 1700, 1710, 1720, 1730, 1740, 1750];
const kst = lazyDateFormat("ko-KR", { timeZone: "Asia/Seoul", month: "long", day: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

/** The level choices, with a level from a shared link that is not one of them. */
function levelItems(level?: number) {
  const levels = level != null && !LEVELS.includes(level) ? [...LEVELS, level].sort((a, b) => a - b) : LEVELS;
  return levels.map((value) => ({ value: value === 1640 ? "" : String(value), label: `${value} 이상` }));
}

/** A typed combat power: empty is "no bound", anything else must be 0..100,000. */
function bound(text: string): number | undefined | null {
  if (!text.trim()) return undefined;
  const n = Number(text);
  return Number.isFinite(n) && n >= 0 && n <= 100_000 ? n : null;
}

/**
 * The one condition bar over every filtered tab (reference structure, PM 총괄
 * 11-01): 서버 · 역할 · 기간, then 레벨 · 전투력 range · 대표 캐릭터, and the
 * sample line under them. Choices apply at once; typed combat power 400 ms
 * after the last key, with the conditions current then.
 *
 * `applies`: the filters the open tab's table uses (api #1343). The others stay in their place, dimmed and not
 * pressable (nothing moves), and the tab says so in its note; their values stay for the other tabs.
 */
export function StatsFilters({
  query,
  apply,
  applies,
}: {
  query: StatsQuery;
  apply: (next: StatsQuery) => void;
  applies?: ReadonlySet<string>;
}) {
  const ids = { server: useId(), role: useId(), days: useId(), level: useId(), power: useId() };
  const off = (...names: string[]) => !controlApplies(applies, ...names);
  const unused = (...names: string[]) => (off(...names) ? { "data-unused": "" } : {});
  const [min, setMin] = useState(query.combatPowerMin != null ? String(query.combatPowerMin) : "");
  const [max, setMax] = useState(query.combatPowerMax != null ? String(query.combatPowerMax) : "");
  const latest = useRef(query);
  useEffect(() => {
    latest.current = query;
  }, [query]);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  // 최소 > 최대 is never sent (the api answers 400): the range is marked and held.
  const [inverted, setInverted] = useState(false);
  useEffect(() => () => clearTimeout(timer.current), []);

  function type(which: "min" | "max", raw: string) {
    const text = raw.replace(/\D/g, "");
    const nextMin = which === "min" ? text : min;
    const nextMax = which === "max" ? text : max;
    (which === "min" ? setMin : setMax)(text);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      const lo = bound(nextMin);
      const hi = bound(nextMax);
      if (lo === null || hi === null) return;
      const wrong = lo != null && hi != null && lo > hi;
      setInverted(wrong);
      if (wrong) return;
      const now = latest.current;
      if (lo !== now.combatPowerMin || hi !== now.combatPowerMax) apply({ ...now, combatPowerMin: lo, combatPowerMax: hi });
    }, 400);
  }

  return (
    <form data-fp-whole="" className={styles.statsBar} onSubmit={(e) => e.preventDefault()} aria-label="통계 조건">
      <div className={styles.barRow}>
        <span className={styles.field} data-field="server" {...unused("server")}>
          <label htmlFor={ids.server}>서버</label>
          <Select
            id={ids.server}
            disabled={off("server")}
            value={query.server ?? ""}
            onValueChange={(v) => apply({ ...query, server: v || undefined })}
            items={[{ value: "", label: "전체 서버" }, ...STATS_SERVERS.map((s) => ({ value: s, label: s }))]}
          />
        </span>
        <span className={styles.field} data-field="role" {...unused("role")}>
          <span id={ids.role}>역할</span>
          <HelpInfo label="역할 설명" title="역할">
            <p>장착한 직업 각인으로 딜러와 서포터를 나눠요. 서포터 직업이라도 딜러 각인이면 딜러로 세요.</p>
          </HelpInfo>
          <SegmentedControl
            aria-labelledby={ids.role}
            disabled={off("role")}
            orientation="horizontal"
            value={query.role ?? "ALL"}
            onValueChange={(v) => apply({ ...query, role: v === "ALL" ? undefined : (v as StatsQuery["role"]) })}
          >
            <SegmentedItem value="ALL">전체</SegmentedItem>
            <SegmentedItem value="DEALER">딜러</SegmentedItem>
            <SegmentedItem value="SUPPORT">서포터</SegmentedItem>
          </SegmentedControl>
        </span>
        <span className={styles.field} data-field="days" {...unused("activeDays")}>
          <span id={ids.days}>기간</span>
          <HelpInfo label="기간 설명" title="기간">
            <p>고른 기간 안에 LOAKraken이 정보를 확인한 캐릭터만 세요.</p>
          </HelpInfo>
          <SegmentedControl
            aria-labelledby={ids.days}
            disabled={off("activeDays")}
            orientation="horizontal"
            value={String(query.activeDays ?? 30)}
            onValueChange={(v) => apply({ ...query, activeDays: Number(v) as 7 | 30 | 90 })}
          >
            {[7, 30, 90].map((d) => (
              <SegmentedItem key={d} value={String(d)}>
                {d}일
              </SegmentedItem>
            ))}
          </SegmentedControl>
        </span>
      </div>
      <div className={styles.barRow}>
        <span className={styles.field} data-field="level" {...unused("itemLevelMin", "itemLevelMax")}>
          <label htmlFor={ids.level}>레벨</label>
          <Select
            id={ids.level}
            disabled={off("itemLevelMin", "itemLevelMax")}
            value={query.itemLevelMin == null || query.itemLevelMin === 1640 ? "" : String(query.itemLevelMin)}
            onValueChange={(v) => apply({ ...query, itemLevelMin: v ? Number(v) : undefined })}
            items={levelItems(query.itemLevelMin)}
          />
        </span>
        <span
          className={styles.field}
          data-field="power"
          role="group"
          aria-labelledby={ids.power}
          {...unused("combatPowerMin", "combatPowerMax")}
        >
          <span id={ids.power}>전투력</span>
          <span className={styles.range}>
            <input
              aria-label="전투력 최소"
              disabled={off("combatPowerMin", "combatPowerMax")}
              aria-invalid={inverted || undefined}
              name="combatPowerMin"
              inputMode="numeric"
              autoComplete="off"
              placeholder="최소"
              value={min}
              onChange={(e) => type("min", e.target.value)}
            />
            <span aria-hidden="true">~</span>
            <input
              aria-label="전투력 최대"
              disabled={off("combatPowerMin", "combatPowerMax")}
              aria-invalid={inverted || undefined}
              name="combatPowerMax"
              inputMode="numeric"
              autoComplete="off"
              placeholder="최대"
              value={max}
              onChange={(e) => type("max", e.target.value)}
            />
          </span>
        </span>
        <label className={styles.check} {...unused("representativeOnly")}>
          <input
            type="checkbox"
            disabled={off("representativeOnly")}
            checked={!!query.representativeOnly}
            onChange={(e) => apply({ ...query, representativeOnly: e.target.checked || undefined })}
          />
          원정대 대표 캐릭터만
        </label>
      </div>
      <SampleLine query={query} inverted={inverted} />
      {/* Last: the bar is drawn once all of it is here (data-fp-whole). */}
      <FpEnd />
    </form>
  );
}

/**
 * Whose numbers these are, before any number: "LOAKraken이 확인한 캐릭터 기준" and the sample count stand out (user,
 * 10-10 23:23: LOAKraken's observed characters, never the game's population). Then when it was counted. The conditions
 * are not repeated here (#2502): the bar right above shows them, and each tab's basis note at its end says them with
 * the count. One line under the bar, the same height for every answer and filter: an unseen twin with the widest
 * values (the largest sample, the widest date and the below-minimum sentence) sits in the same cell. Its length
 * changed with the conditions, and in a face that wrapped it one line more after '딜러' everything below moved (A7).
 */
function SampleLine({ query, inverted }: { query: StatsQuery; inverted: boolean }) {
  const summary = useQuery({
    queryKey: ["stats", "summary", statsKey(query)],
    queryFn: ({ signal }) => fetchStats("summary", query, signal),
    staleTime: 5 * 60_000,
    placeholderData: keepPreviousData,
    retry: false,
    refetchOnWindowFocus: false,
  });
  const meta = summary.data?.data.meta;
  const words = (population: string, at: string, below: string | null) => (
    <>
      <strong>LOAKraken이 확인한 캐릭터 기준</strong>
      {` · 표본 ${population}명 · ${at} 집계${below ? ` · 표본 ${below}명이 모이면 분포를 보여 드려요` : ""}`}
    </>
  );
  return (
    // Read out when a new answer lands: the count says the answer changed (frontend-a11y).
    <p className={styles.sample} role="note" aria-live="polite" {...pendingProps(summary)}>
      {inverted ? (
        // In the line's own place (no move): why the numbers did not change.
        <span className={styles.sampleWarn}>전투력 최소가 최대보다 커요. 두 값을 바꾸면 그 범위로 다시 계산해요.</span>
      ) : meta ? (
        // Keyed by what it says (A7): see basis-note.tsx.
        <span key={`${meta.population}-${meta.aggregatedAt}-${meta.sampleStatus}`}>
          {words(whole(meta.population), kst.format(new Date(meta.aggregatedAt)), meta.sampleStatus !== "READY" ? `${meta.minSample}` : null)}
        </span>
      ) : (
        <span> </span>
      )}
      {/* The real widest values (PM 총괄 12-08): a sample of 7 digits (near 100,000 in 10-2026: room for ten times
          that and more), the widest date this prints, and the minimum sample of 2 digits (StatsRules.MIN_SAMPLE = 30). The
          digits are tabular, so any 7 are as wide as these. */}
      <span className={styles.sampleSizer} aria-hidden="true">
        {words("8,888,888", "12월 28일 20:00", "88")}
      </span>
    </p>
  );
}
