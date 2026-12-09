"use client";

import { useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { fetchPopular } from "@/lib/character/client";
import type { PopularPeriod } from "@/lib/character/popular";
import styles from "./home.module.css";
import { countdownText } from "@/lib/api/rate-limit";
import { useRateLimit } from "@/lib/api/use-rate-limit";
import { useCrossfade } from "@/lib/motion";
import { useTallest } from "@/components/ui/use-tallest";
import { FpEnd } from "@/components/ui/fp-end";
import { PopularSkeleton } from "@/components/home/popular-skeleton";

const PERIODS: { id: PopularPeriod; label: string }[] = [
  { id: "24h", label: "24시간" },
  { id: "7d", label: "7일" },
];
const level = (value: number | null) =>
  value == null ? "-" : value.toLocaleString("ko-KR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/**
 * "인기 검색 캐릭터" (F-10): rank, name, server · class and item
 * level. Search counts stay hidden (PM decision); too few searches yet shows
 * a collecting state instead of a thin list.
 */
export function PopularCard() {
  const [period, setPeriod] = useState<PopularPeriod>("24h");
  const query = useQuery({
    queryKey: ["home-popular", period],
    queryFn: ({ signal }) => fetchPopular(period, signal),
    staleTime: 5 * 60_000,
  });
  const fade = useCrossfade(query.isPending);
  const data = query.data?.data;
  const limit = useRateLimit(query.error);
  // The other period's loading line and a shorter list keep the room, so the
  // note and the cards below stay put (A7).
  const [bodyRef, bodyHeight] = useTallest();
  // One line in place of the list (loading, failed, still counting): the room held for the card while it waits to be
  // drawn is the short one (home.module.css data-short, #2493).
  const listed = !!data && data.sampleStatus !== "COLLECTING" && data.items.length > 0;
  // The first wait, before any list was drawn here (the first HTML came without it): grey rows as tall as a full list,
  // so nothing under the card moves when the list comes (#2581). Kept out of the measured body, so a shorter list then
  // leaves no empty room; a later wait (the other period) keeps its one line in the room the list held.
  const firstWait = query.isPending && !bodyHeight;

  return (
    <section className={styles.panel} aria-labelledby="popular-heading" data-short={(!listed && !firstWait) || undefined}>
      {/* Drawn once whole (data-fp-whole): with the first HTML painted in parts, the 기간 group was drawn empty (6×6 at
          the head's end) and grew leftwards when its buttons came (home 360, 7일 address: 0.0014 before the page woke). */}
      <div className={styles.panelHead} data-fp-whole="">
        <h2 id="popular-heading">인기 검색 캐릭터</h2>
        <span className={styles.noticeTabs} role="group" aria-label="기간">
          {PERIODS.map((p) => (
            <button key={p.id} type="button" aria-pressed={period === p.id} onClick={() => setPeriod(p.id)}>
              {p.label}
            </button>
          ))}
        </span>
        <FpEnd />
      </div>
      {firstWait && <PopularSkeleton label="순위를 불러오고 있어요…" />}
      <div ref={bodyRef} style={bodyHeight ? { minHeight: bodyHeight } : undefined}>
        {firstWait ? null : query.isPending ? (
          <p className={styles.muted}>순위를 불러오고 있어요…</p>
        ) : !data ? (
          <p className={styles.muted}>
            {limit.limited ? countdownText(limit.seconds) : "순위를 불러오지 못했어요."}
          </p>
        ) : data.sampleStatus === "COLLECTING" || data.items.length === 0 ? (
          <p className={styles.muted}>아직 순위를 집계하고 있어요.</p>
        ) : (
          <ol ref={fade} className={styles.popular}>
            {data.items.map((item) => (
              <li key={`${item.serverName}-${item.characterName}`}>
                {/* Drawn once whole too: a row cut before its two-line name drew the rank 9px higher (centred in a
                    shorter row) and it dropped when the name came. */}
                <Link href={`/character/${encodeURIComponent(item.characterName)}`} data-fp-whole="">
                  <b className={styles.rank} data-top={item.rank <= 3 || undefined}>
                    {item.rank}
                  </b>
                  <span className={styles.recentName}>
                    <strong>{item.characterName}</strong>
                    <small>{[item.serverName, item.className].filter(Boolean).join(" · ")}</small>
                  </span>
                  <span className={styles.recentLevel}>
                    <b>{level(item.itemLevel)}</b>
                  </span>
                  <FpEnd />
                </Link>
              </li>
            ))}
          </ol>
        )}
      </div>
      <p className={styles.note}>LOAKraken 검색 기준 · 같은 사람의 반복 검색은 하루 한 번만 세어요.</p>
    </section>
  );
}
