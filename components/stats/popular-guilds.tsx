"use client";

import { useState, type CSSProperties } from "react";
import { useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { countdownText } from "@/lib/api/rate-limit";
import { useRateLimit } from "@/lib/api/use-rate-limit";
import { fetchPopularGuilds } from "@/lib/stats/client";
import {
  GUILD_PERIOD_PARAM,
  POPULAR_GUILD_PERIODS,
  popularGuildsPeriodOf,
  type PopularGuildsPeriod,
} from "@/lib/stats/popular-guilds";
import { useTallest } from "@/components/ui/use-tallest";
import { FpEnd } from "@/components/ui/fp-end";
import { PopularSkeleton } from "@/components/home/popular-skeleton";
import type { PopularShape } from "@/lib/home/popular-shape";
import home from "@/components/home/home.module.css";
import styles from "./popular-guilds.module.css";

/**
 * 인기 길드 (api #467, checklist M21) under the guild ranking: rank, guild and
 * server for the ranking's server choice, last 24 hours or 7 days. The views
 * behind the order stay hidden (like the popular characters); the line under
 * the list says what is counted. holdRows (the home): the first wait shows a full list's grey rows (#2581), or the
 * list's last shape the server knew (waitShape, #2593).
 */
export function PopularGuilds({
  server,
  holdRows = false,
  waitShape = null,
}: {
  server?: string;
  holdRows?: boolean;
  waitShape?: PopularShape | null;
}) {
  // The period rides in the address (?guildPeriod=7d), so a reload keeps it;
  // the page fetched that period for the first HTML.
  const params = useSearchParams();
  const [period, setPeriod] = useState<PopularGuildsPeriod>(() => popularGuildsPeriodOf(params.get(GUILD_PERIOD_PARAM)));
  const choose = (next: PopularGuildsPeriod) => {
    setPeriod(next);
    const search = new URLSearchParams(window.location.search);
    if (next === "24h") search.delete(GUILD_PERIOD_PARAM);
    else search.set(GUILD_PERIOD_PARAM, next);
    const query = search.size ? `?${search}` : "";
    // A plain replaceState: no server round trip, the other parameters stay.
    window.history.replaceState(null, "", `${window.location.pathname}${query}${window.location.hash}`);
  };
  const query = useQuery({
    queryKey: ["popular-guilds", period, server ?? null],
    queryFn: ({ signal }) => fetchPopularGuilds({ period, server }, signal),
    staleTime: 5 * 60_000,
    retry: false,
  });
  const limit = useRateLimit(query.error);
  const data = query.data?.data;
  // The other period's loading line or a shorter list keeps the room (A7).
  const [bodyRef, bodyHeight] = useTallest();
  // The home's first wait, before any list was drawn here (the first HTML came without it): grey rows as tall as a full
  // list, so nothing under the card moves when the list comes (#2581). Kept out of the measured body, so a shorter list
  // then leaves no empty room; a later wait (the other period) keeps its one line in the room the list held.
  // Not on the guild ranking, where the card is last on the page and never in the first HTML: a shorter list (one
  // server) would shorten the page end under a reader there, where the one line growing moves nothing.
  const firstWait = holdRows && query.isPending && !bodyHeight;
  return (
    <section className={`${home.panel} ${styles.card}`} aria-labelledby="popular-guilds-heading">
      {/* Drawn once whole (data-fp-whole): with the first HTML painted in parts, the 기간 group was drawn empty (6×6 at
          the head's end) and grew leftwards when its buttons came (home 360, 7일 address: 0.0014 before the page woke). */}
      <div className={home.panelHead} data-fp-whole="">
        <h2 id="popular-guilds-heading">인기 길드{server ? ` · ${server}` : ""}</h2>
        <span className={home.noticeTabs} role="group" aria-label="인기 길드 기간">
          {POPULAR_GUILD_PERIODS.map((p) => (
            <button key={p.id} type="button" aria-pressed={period === p.id} onClick={() => choose(p.id)}>
              {p.label}
            </button>
          ))}
        </span>
        <FpEnd />
      </div>
      {firstWait && <PopularSkeleton label="순위를 불러오고 있어요…" shape={waitShape} />}
      <div ref={bodyRef} className={home.listBody} style={bodyHeight ? { minHeight: bodyHeight } : undefined}>
        {firstWait ? null : query.isPending ? (
          <p className={home.muted}>순위를 불러오고 있어요…</p>
        ) : !data ? (
          <p className={home.muted}>{limit.limited ? countdownText(limit.seconds) : "순위를 불러오지 못했어요."}</p>
        ) : data.sampleStatus === "COLLECTING" || data.items.length === 0 ? (
          <p className={home.muted}>아직 순위를 집계하고 있어요.</p>
        ) : (
          // Drawn anew per period and server: rows rewritten in place would
          // count as moving when their text starts elsewhere (A7). On the home the list waits to be drawn holding its
          // rows' height (home.module.css .deferred .popular, #2593).
          <ol key={`${period}-${server ?? ""}`} className={home.popular} aria-label="인기 길드 순위" style={{ "--rows": data.items.length } as CSSProperties}>
            {data.items.map((item) => (
              <li key={`${item.serverName}-${item.guildName}`}>
                {/* Drawn once whole too: a row cut before its two-line name drew the rank 9px higher (centred in a
                    shorter row) and it dropped when the name came. */}
                <span className={styles.row} data-fp-whole="">
                  <b className={home.rank} data-top={item.rank <= 3 || undefined}>
                    {item.rank}
                  </b>
                  <span className={home.recentName}>
                    <strong>{item.guildName}</strong>
                    <small>{item.serverName}</small>
                  </span>
                  <FpEnd />
                </span>
              </li>
            ))}
          </ol>
        )}
      </div>
      <p className={home.note}>
        LOAKraken 검색 기준 · 길드원 캐릭터 조회를 합한 순위예요. 같은 사람의 반복 조회는 하루 한 번만 세어요.
      </p>
    </section>
  );
}
