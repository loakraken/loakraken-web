"use client";

// (ours, M49 phase 2, web #1969) 젬 가공 순위, behind GEM_RANKING (paired with the api's switch, order api → web): for
// each ark grid gem worn, the ways to process a new gem and swap it in, as the api ranks them (gem-ranking #1095).
// Computed on a press (a heavy server solve with seats: 429 GEM_RANKING_BUSY). The 초기화권 price and the gold of one
// 페온 are the viewer's own (no default: none on the market, PM 총괄 11-22); the gem price is the api's market cache.
import { createContext, useId, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { CombatPowerQueryError, postGemRanking } from "@/lib/combat-power/client";
import {
  GEM_GRADES,
  gainText,
  gemRankingFailureCopy,
  gemsText,
  goldText,
  groupByGem,
  missingText,
  pheonField,
  PRICE_INVALID,
  probabilityText,
  rankingRequest,
  resetTicketField,
  wayText,
  type GemGrade,
  type GemRankingRequest,
  type GemRankingRow,
} from "@/lib/combat-power/gem-processing";
import { retryLabel } from "@/lib/api/rate-limit";
import { GAME_UPDATE_COPY, isGameUpdate } from "@/lib/api/game-update";
import { useRateLimit } from "@/lib/api/use-rate-limit";
import { SegmentedControl, SegmentedItem } from "@/components/ui/segmented-control";
import styles from "./gem-processing-ranking.module.css";

const BUSY_CODES = ["GEM_RANKING_BUSY", "CLIENT_RATE_LIMITED"] as const;
/**
 * The widest countdown the button shows, held unseen so the button never grows. A minute or more reads 'N분 SS초'
 * (the client limit's Retry-After reaches 60 s: '1분 00초', wider than '59초', web #2005), and with tabular digits
 * every wait under ten minutes is this wide.
 */
const COUNTDOWN_ROOM = retryLabel(9 * 60 + 59, "순위 계산");

/** GEM_RANKING on this deployment (server flag), provided by the tool page and the character page. */
export const GemRankingEnabled = createContext(false);

const effectsText = (effects: readonly { name: string; level: number }[]) =>
  effects.map((e) => `${e.name} ${e.level}`).join(" · ");

function Way({ row }: { row: GemRankingRow }) {
  return (
    <div className={styles.way}>
      <p className={styles.wayHead}>
        <b>{row.gemType}</b> 젬으로 · {wayText(row)}
      </p>
      <dl className={styles.figures}>
        <div>
          <dt>성공 확률</dt>
          <dd>{probabilityText(row.successProbability)}</dd>
        </div>
        <div>
          <dt>기대 젬 수</dt>
          <dd>{gemsText(row.expectedGems)}개</dd>
        </div>
        <div>
          <dt>성공하면 전투력</dt>
          <dd>{gainText(row.expectedGainPct)}</dd>
        </div>
        <div>
          <dt>기대 비용</dt>
          <dd>{row.expectedCost ? goldText(row.expectedCost.total) : "—"}</dd>
        </div>
        <div>
          <dt>1%당 골드</dt>
          <dd>{row.goldPerPercent != null ? goldText(row.goldPerPercent) : "—"}</dd>
        </div>
      </dl>
      {row.expectedCost == null && row.missingPrices.length > 0 && (
        <p className={styles.missing}>비용 계산에 필요한 값: {missingText(row.missingPrices)}</p>
      )}
    </div>
  );
}

export function GemProcessingRanking({
  name,
  fetchedAt,
  reread,
}: {
  name: string;
  fetchedAt: string;
  /** Reads the character again (the simulator's query); the new data's fetchedAt, or null when it failed. */
  reread: () => Promise<string | null>;
}) {
  const id = useId();
  const [grade, setGrade] = useState<GemGrade>("HERO");
  const [resetText, setResetText] = useState("");
  const [pheonText, setPheonText] = useState("");
  const reset = resetTicketField(resetText);
  const pheon = pheonField(pheonText);
  const invalid = reset.invalid || pheon.invalid;
  // The request asked for (null until the first press): a new press with the same inputs is the same answer.
  const [asked, setAsked] = useState<GemRankingRequest | null>(null);
  const query = useQuery({
    queryKey: ["gem-ranking", name, fetchedAt, asked],
    queryFn: ({ signal }) => postGemRanking(asked!, signal),
    enabled: asked != null,
    staleTime: 5 * 60_000,
    retry: false,
    refetchOnWindowFocus: false,
  });
  // Seats full (GEM_RANKING_BUSY, Retry-After) counts down on the button like a rate limit.
  const limit = useRateLimit(query.error, BUSY_CODES);
  const busy = query.isFetching;
  const waiting = !busy && limit.seconds > 0;
  const blocked = busy || limit.seconds > 0 || invalid;
  const failure =
    query.error instanceof CombatPowerQueryError ? query.error.info : query.error ? { code: "LOST_ARK_API_ERROR", status: 502 } : null;
  const data = query.data?.data;
  const groups = data?.status === "OK" ? groupByGem(data.rows) : [];

  // The backend's copy of the character ran out (404 CHARACTER_NOT_CACHED): the card's own 다시 불러오기 reads the
  // character again on a click, never by itself (PM-프론트 on #2306). New data is a new key, asked as the last press
  // asked; the same data asks the failed key again.
  const [rereading, setRereading] = useState(false);
  const notCached = failure?.code === "CHARACTER_NOT_CACHED";
  function rereadCharacter() {
    if (rereading) return;
    setRereading(true);
    void reread()
      .then((at) => {
        if (at === fetchedAt) void query.refetch();
      })
      .finally(() => setRereading(false));
  }

  function press() {
    if (blocked) return;
    const next = rankingRequest(name, grade, reset.value, pheon.value);
    if (JSON.stringify(next) === JSON.stringify(asked) && query.isError) void query.refetch();
    else setAsked(next);
  }

  return (
    <section className={styles.card} aria-labelledby={`${id}-title`} aria-busy={busy || undefined}>
      <h2 id={`${id}-title`} className={styles.title}>
        젬 가공 순위
      </h2>
      <p className={styles.lead}>
        지금 낀 젬마다 새 젬을 가공해 바꾸는 방법을, 전투력 1%당 비용이 적은 순으로 보여 줘요(비용을 모르면 기대 증가가 큰 순).
      </p>
      <div className={styles.inputs}>
        <SegmentedControl
          className={styles.grade}
          aria-label="가공할 젬 등급"
          value={grade}
          onValueChange={(value) => setGrade(value as GemGrade)}
        >
          {GEM_GRADES.map((g) => (
            <SegmentedItem key={g.value} value={g.value}>
              {g.label}
            </SegmentedItem>
          ))}
        </SegmentedControl>
        <label className={styles.field}>
          <span>초기화권 가격(골드)</span>
          <input
            name="resetTicketGold"
            autoComplete="off"
            inputMode="numeric"
            placeholder="넣으면 초기화도 계산"
            value={resetText}
            aria-invalid={reset.invalid || undefined}
            onChange={(event) => setResetText(event.target.value)}
          />
        </label>
        <label className={styles.field}>
          <span>페온 1개 골드</span>
          <input
            name="pheonGold"
            autoComplete="off"
            inputMode="decimal"
            placeholder="넣으면 비용 계산"
            value={pheonText}
            aria-invalid={pheon.invalid || undefined}
            onChange={(event) => setPheonText(event.target.value)}
          />
        </label>
        <button
          type="button"
          className={`${styles.press} hit-44`}
          aria-disabled={blocked || undefined}
          aria-busy={busy || undefined}
          onClick={press}
        >
          {/* Both labels are always there in one cell, only one seen: the answer landing a second after the press
              swapped the centred text and moved it (A7, web #1977). The hidden one is not read out. */}
          <span className={styles.pressLabels}>
            <span data-on={(!busy && !waiting) || undefined}>순위 계산</span>
            {/* The 429 countdown has its own slot, held from the first paint at its widest text and started at the
                same edge: arriving a second after the press it recentred and moved the label 11px (web #2003). */}
            <span className={styles.countdown} data-on={waiting || undefined}>
              {waiting ? retryLabel(limit.seconds, "순위 계산") : ""}
            </span>
            <span data-on={busy || undefined}>계산하는 중…</span>
            <span aria-hidden="true">{COUNTDOWN_ROOM}</span>
          </span>
        </button>
      </div>
      {/* Always there: what is wrong with the typed prices (A7). */}
      <p className={styles.hint} role="status">
        {invalid ? PRICE_INVALID : ""}
      </p>
      {/* A fixed box from the first paint: the answer lands well after the press, so whatever it holds scrolls inside
          and nothing below the card moves (A7, web #1971). */}
      <div className={styles.results} role="region" aria-label="가공 순위 결과" tabIndex={0} data-stale={busy && data ? true : undefined}>
        {failure && (
          <div className={styles.failure}>
            <div role="alert">
              <strong>{gemRankingFailureCopy(failure).title}</strong>
              <p>{gemRankingFailureCopy(failure).text}</p>
            </div>
            {notCached && (
              <button
                type="button"
                className={`${styles.reread} hit-44`}
                aria-disabled={rereading || busy || undefined}
                aria-busy={rereading || undefined}
                onClick={() => !busy && rereadCharacter()}
              >
                다시 불러오기
              </button>
            )}
          </div>
        )}
        {!data && !failure && (
          <p className={styles.note}>{busy ? "계산하는 중이에요. 몇 초 걸릴 수 있어요." : "'순위 계산'을 누르면 여기에 젬마다 가장 좋은 방법이 나와요."}</p>
        )}
        {data && data.status !== "OK" && (
          <p className={styles.note}>
            {/* The 2부 guard (web #1977): the web's own line for the code; any other reason reads the api's sentence. */}
            {isGameUpdate(data.reasonCode) ? GAME_UPDATE_COPY.gemRanking : (data.basis ?? "이 캐릭터는 젬 가공 순위를 계산하지 않아요.")}
          </p>
        )}
        {data?.status === "OK" &&
          (groups.length === 0 ? (
            <p className={styles.note}>전투력이 오를 가공 방법을 찾지 못했어요.</p>
          ) : (
            <ol className={styles.groups} aria-label="젬마다 가장 좋은 가공 방법">
              {groups.map((group) => (
                <li key={group.key} className={styles.group}>
                  <p className={styles.gemHead}>
                    <b>
                      {group.coreName.replace(/^.*:\s*/, "")} 젬 {group.gemIndex + 1}
                    </b>
                    <small>
                      지금 {group.current.type} {group.current.point}P · {effectsText(group.current.effects)}
                    </small>
                  </p>
                  <Way row={group.best} />
                  {group.others.length > 0 && (
                    <details className={styles.others}>
                      <summary className="hit-44">다른 방법 {group.others.length}개</summary>
                      {group.others.map((row) => (
                        <Way key={`${row.gemType}-${row.policy}-${row.reset}`} row={row} />
                      ))}
                    </details>
                  )}
                </li>
              ))}
            </ol>
          ))}
        {data?.status === "OK" && (
          <ul className={styles.assumptions}>
            {data.assumptions.map((text) => (
              <li key={text}>{text}</li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
