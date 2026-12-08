"use client";

import { HubTabs } from "@/components/site/hub-tabs";

import { Fragment, useMemo, useState, type CSSProperties, type ReactNode } from "react";
import { ArrowLeft } from "@/components/ui/icons/arrow-left";
import { Gift } from "@/components/ui/icons/gift";
import Link from "next/link";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { SiteHeader } from "@/components/site/site-header";
import { SegmentedControl, SegmentedItem } from "@/components/ui/segmented-control";
import { MarketQueryError, postMaterialPrices } from "@/lib/market/client";
import {
  marketFailureCopy,
  priceBases,
  type MaterialPrice,
  type PriceBasis,
} from "@/lib/market/model";
import { retryLabel } from "@/lib/api/rate-limit";
import { useRateLimit } from "@/lib/api/use-rate-limit";
import { boolCodec, oneOfCodec, useUrlState } from "@/lib/tools/url-state";
import { MINUTE, useClock } from "@/components/home/clock";
import {
  EXCHANGES,
  GUARANTEE_EXCHANGES,
  guaranteeRecipe,
  guaranteeValue,
  INPUT_MATERIALS,
  MORE_DATA,
  exchangeValue,
  boundGoldFor,
  gateKey,
  gateResult,
  marketNames,
  priceNames,
  type GateResult,
  type MoreGate,
  type MoreRaid,
} from "@/lib/tools/more-reward";
import quote from "./material-quote.module.css";
import { goldText as count, signedGold as signed } from "@/lib/tools/format";
import styles from "./more-reward.module.css";
import { FpEnd } from "@/components/ui/fp-end";

/** "방금 기준" · "3분 전 기준" from the newest price reading. */
const agoText = (now: number, iso: string) => {
  const minutes = Math.max(0, Math.floor((now - Date.parse(iso)) / MINUTE));
  return minutes === 0 ? "방금 기준" : `${minutes}분 전 기준`;
};

const unitText = (value: number) =>
  value.toLocaleString("ko-KR", { maximumFractionDigits: value < 1 ? 4 : 2 });


function GateDetail({
  title,
  result,
  boundGold,
  excludeBound,
  note,
  untradable,
}: {
  title: string;
  result: GateResult;
  boundGold: number | null;
  excludeBound: boolean;
  note: (name: string) => string | null;
  /** Bound materials the market does not sell: listed, not valued. */
  untradable: (name: string) => boolean;
}) {
  return (
    <div className={styles.detail}>
      <p className={styles.detailTitle}>{title}</p>
      <dl className={styles.sums}>
        <div>
          <dt>더보기 골드</dt>
          <dd>{count(result.paid)}G</dd>
        </div>
        <div>
          <dt>받는 재료 가치</dt>
          <dd>{count(result.value)}G</dd>
        </div>
        <div data-gain={result.gain >= 0 ? "up" : "down"}>
          <dt>이득</dt>
          <dd>{signed(result.gain)}G</dd>
        </div>
      </dl>
      {excludeBound && result.paid < result.cost && (
        <p className={styles.small}>
          더보기 골드 {count(result.cost)}G 중 귀속 골드 {count(result.cost - result.paid)}G는 빼고 계산했어요.
        </p>
      )}
      {excludeBound && boundGold === null && (
        <p className={styles.small}>
          이 관문은 귀속 골드를 하나로 정할 수 없어(자료 없음, 또는 노말과 싱글이 다름) 전액으로 계산했어요.
        </p>
      )}
      <ul className={styles.lines}>
        {result.lines.map((line) => (
          <li key={line.name}>
            <span>
              {line.name} <b>×{count(line.qty)}</b>
              {note(line.name) && <small>{note(line.name)}</small>}
            </span>
            <span>
              {line.unit != null
                ? `1개 ${unitText(line.unit)}G · ${count(line.value)}G`
                : untradable(line.name)
                  ? "거래 불가 · 손익에 넣지 않음"
                  : "값 없음 · 0G"}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function RaidRows({
  raid,
  results,
  open,
  setOpen,
  renderDetail,
  bestKey,
  priced,
  order,
}: {
  /** Raid position, for the entry stagger (capped at 8 steps by .k-reveal). */
  order: number;
  bestKey: string | null;
  /** Prices arrived; before that the cells show the cost only. */
  priced: boolean;
  raid: MoreRaid;
  results: Record<string, GateResult>;
  open: string | null;
  setOpen: (key: string | null) => void;
  renderDetail: (raid: MoreRaid, modeLabel: string, gate: MoreGate) => ReactNode;
}) {
  return (
    <>
      {raid.modes.map((mode, mi) => {
        const openGate = mode.gates.find((g) => open === gateKey(raid.id, mode.label, g.gate));
        return (
          <Fragment key={mode.label}>
            {/* 모션 목록(더보기): rows enter once on arrival, 30ms apart per raid.
                Price refreshes keep the rows, so it does not replay. */}
            <tr role="row" className="k-reveal" style={{ "--i": order } as CSSProperties}>
              <th scope="row" role="rowheader" className={styles.raid}>
                {mi === 0 ? raid.name : <span className={styles.sr}>{raid.name}</span>}
              </th>
              <td role="cell" className={styles.mode}>{mode.label}</td>
              {[1, 2, 3].map((n) => {
                const gate = mode.gates.find((g) => g.gate === n);
                // data-label: the gate's name on a phone, where the header row is hidden.
                if (!gate) return <td key={n} role="cell" aria-hidden="true" data-empty="" />;
                const key = gateKey(raid.id, mode.label, n);
                const r = results[key];
                return (
                  <td key={n} role="cell" data-label={`${n}관문`}>
                    <button
                      type="button"
                      className={styles.cell}
                      aria-expanded={open === key}
                      data-gain={priced ? (r.gain >= 0 ? "up" : "down") : "none"}
                      data-pick={bestKey === key || undefined}
                      onClick={() => setOpen(open === key ? null : key)}
                    >
                      {priced ? (
                        <>
                          {bestKey === key && <em className={styles.pick}>추천</em>}
                          <b>{signed(r.gain)}</b>
                          <small>
                            {r.gain >= 0 ? "누르기" : "넘기기"} · {r.paid > 0 ? `${(r.value / r.paid).toFixed(2)}배` : "무료"}
                          </small>
                        </>
                      ) : (
                        <>
                          {/* Shorter than the verdict text so no row grows when prices arrive. */}
                          <b>{count(r.paid)}G</b>
                          <small>더보기 골드</small>
                        </>
                      )}
                    </button>
                  </td>
                );
              })}
            </tr>
            {openGate && (
              <tr role="row" className={styles.detailRow}>
                <td role="cell" colSpan={5}>{renderDetail(raid, mode.label, openGate)}</td>
              </tr>
            )}
          </Fragment>
        );
      })}
    </>
  );
}

export function MoreRewardTool() {
  // The price basis and the bound-gold switch are kept in the address (M51, PM 총괄 11-21); typed prices are not
  // (they are this browser's guesses, as 지옥 보상's typed values).
  const [basis, setBasis] = useUrlState<PriceBasis>("price", "RECENT_PRICE", oneOfCodec(priceBases.map((b) => b.value)));
  const [excludeBound, setExcludeBound] = useUrlState("bound", false, boolCodec);
  const [userUnits, setUserUnits] = useState<Record<string, string>>({});
  const [open, setOpen] = useState<string | null>(null);


  const names = useMemo(() => priceNames(), []);
  const requested = useMemo(() => marketNames(), []);
  const prices = useQuery({
    queryKey: ["more-reward-prices", basis, requested],
    queryFn: ({ signal }) => postMaterialPrices({ priceBasis: basis, names: requested }, signal),
    staleTime: MINUTE,
    refetchInterval: MINUTE,
    // 사용자 지적 10-12 01:36: switching the basis emptied the data, every
    // cell changed shape and the list below came and went. The old basis'
    // table stays, dimmed and marked as loading, until the new one lands.
    placeholderData: keepPreviousData,
    retry: false,
    refetchOnWindowFocus: false,
  });
  const switching = prices.isPlaceholderData;
  const now = useClock(MINUTE);
  const limit = useRateLimit(prices.error);
  const priceList: MaterialPrice[] = prices.data?.data.items ?? [];
  const market = new Map(
    priceList
      .filter((p) => p.status === "PRICED" && p.unitPriceGold != null)
      .map((p) => [p.name, p.unitPriceGold as number]),
  );
  const marketPrice = (name: string) => market.get(name) ?? null;
  const unpricedNames = names.filter(
    (n) =>
      prices.data &&
      !market.has(n) &&
      exchangeValue(n, marketPrice) == null &&
      guaranteeValue(n, marketPrice) == null &&
      !(INPUT_MATERIALS as readonly string[]).includes(n),
  );
  const exchangeNote = (name: string) => {
    const recipe = EXCHANGES[name];
    // Only when the recipe actually priced it (not typed, contents priced).
    if (recipe && !userUnits[name] && exchangeValue(name, marketPrice) != null) return `${recipe.into}(${recipe.per}개 교환) 구성 시세 ÷ ${recipe.per}`;
    const least = guaranteeRecipe(name, marketPrice);
    if (least && !userUnits[name])
      return `최소 보장 가치: ${least.into}(${GUARANTEE_EXCHANGES[name].per}개 교환)에서 가장 싼 결과 ÷ ${GUARANTEE_EXCHANGES[name].per} · 결과 확률이 공개되지 않아 하한으로 매겨요`;
    return null;
  };
  const unitValue = (name: string) => {
    const typed = userUnits[name];
    if (typed !== undefined && typed !== "") return Number(typed);
    return market.get(name) ?? exchangeValue(name, marketPrice) ?? guaranteeValue(name, marketPrice);
  };
  // Automatic values the user may overwrite (고급 설정).
  const autoNames = [...Object.keys(EXCHANGES), ...Object.keys(GUARANTEE_EXCHANGES)].filter(
    (name) => names.includes(name) && !market.has(name),
  );
  const autoValue = (name: string) => exchangeValue(name, marketPrice) ?? guaranteeValue(name, marketPrice);

  const results: Record<string, GateResult> = {};
  for (const raid of MORE_DATA.raids)
    for (const mode of raid.modes)
      for (const gate of mode.gates) {
        const key = gateKey(raid.id, mode.label, gate.gate);
        results[key] = gateResult(
          gate,
          {},
          unitValue,
          boundGoldFor(raid.id, mode.label, gate.gate),
          excludeBound,
        );
      }
  const priced = !!prices.data;
  const all = Object.values(results);
  const best = MORE_DATA.raids
    .flatMap((raid) =>
      raid.modes.flatMap((mode) =>
        mode.gates.map((g) => ({ key: gateKey(raid.id, mode.label, g.gate), title: `${raid.name} ${mode.label} ${g.gate}관문`, r: results[gateKey(raid.id, mode.label, g.gate)] })),
      ),
    )
    .filter(() => priced)
    .sort((a, b) => b.r.gain - a.r.gain)[0];
  const failure =
    prices.error instanceof MarketQueryError
      ? prices.error.info
      : prices.error
        ? { code: "LOST_ARK_API_ERROR", status: 502 }
        : null;
  const observedAt = priceList.map((p) => p.observedAt).sort().at(-1);

  return (
    <div className={quote.page}>
      <a className={quote.skip} href="#more-main">
        본문으로 건너뛰기
      </a>
      <SiteHeader />
      <main id="more-main">
        <section className={quote.hero} aria-labelledby="more-heading">
          <p className={quote.heroKicker}>레이드 · 보상</p>
          <h1 id="more-heading">더보기 손익</h1>
          {/* Short enough for one line at 360 in the fallback face too: the longer
              line wrapped until the web font came and then pulled the page up
              20px (점검표 A6, 360 CLS 0.0185). */}
          <p className={quote.heroCopy}>관문마다 더보기가 남는지, 지금 시세로.</p>
          <span className={quote.heroIcon} aria-hidden="true">
            <Gift size={18} />
          </span>
          <Link href="/" className={quote.back}>
            <ArrowLeft size={14} aria-hidden="true" /> 홈으로
          </Link>
          <HubTabs hub="raid" />
        </section>

        <div className={quote.band}>
          <div className={styles.workspace}>
            <section className={styles.main} aria-labelledby="gates-heading">
              <h2 id="gates-heading" className={styles.sectionTitle}>
                관문별 더보기
              </h2>
              <div className={styles.verdict} aria-live="polite" aria-busy={switching || undefined} data-stale={switching || undefined}>
                {/* The failure sits in the card itself, not far below in the side
                    panel (390: y=3210), so nobody waits on a load that ended. */}
                {failure && (
                  <div className={quote.notice}>
                    {/* The alert holds the sentence only; the retry countdown
                        ticks outside it so it is not re-announced every second. */}
                    <div role="alert">
                      <strong>시세를 불러오지 못했어요</strong>
                      <p>
                        {prices.data
                          ? `${observedAt && now != null ? agoText(now, observedAt).replace(" 기준", "") : "이전"} 시세로 판정했어요. `
                          : ""}
                        {marketFailureCopy(failure).text}
                      </p>
                    </div>
                    <button
                      type="button"
                      className={quote.outlinePill}
                      aria-disabled={prices.isFetching || limit.seconds > 0 || undefined}
                      aria-busy={prices.isFetching || undefined}
                      onClick={() => !prices.isFetching && limit.seconds === 0 && prices.refetch()}
                    >
                      {retryLabel(limit.seconds, "시세 다시 불러오기")}
                    </button>
                  </div>
                )}
                {!prices.data ? (
                  !failure && (
                    // Same two lines as the verdict (head + pick), so the table
                    // below does not move when prices arrive (390 CLS).
                    <>
                      <p className={styles.verdictHead} role="status">
                        시세를 불러오고 있어요.
                      </p>
                      <p aria-hidden="true">&nbsp;</p>
                    </>
                  )
                ) : (
                  <>
                    <p className={styles.verdictHead}>
                      누를 더보기 <b>{all.filter((r) => r.gain >= 0).length}</b>관문
                      <span> · 전체 {all.length}관문 중</span>
                    </p>
                    {best && best.r.gain >= 0 ? (
                      <p>
                        <em className={styles.pick}>추천</em> {best.title} <b className={styles.up}>{signed(best.r.gain)}G</b>
                      </p>
                    ) : (
                      <p>
                        <span className={styles.down} aria-hidden="true">✕ </span>지금 시세로는 모든 관문이 손해예요.
                      </p>
                    )}
                  </>
                )}
              </div>
              <p className={styles.condition}>
                {/* The time is last: it arrives after the first paint (the clock is
                    client-only), and placed earlier it pushed the words after it
                    onto the next line (PM-프론트 #556, 360 CLS 0.0017). */}
                {priceBases.find((b) => b.value === basis)?.label} 기준 · 귀속 골드 제외 {excludeBound ? "켬" : "끔"} ·{" "}
                <a href="#value-heading" className="hit-44" data-fp-whole="">
                  값 매기기 바꾸기
                  <FpEnd />
                </a>
                {observedAt && now != null && (
                  <>
                    {" "}
                    <span className={styles.when}>· {agoText(now, observedAt)}</span>
                  </>
                )}
              </p>
              <div className={styles.tableArea}>
              {/* Always laid out, shown by opacity: text arriving would change its
                  width and slide it. The announcement is a separate line. */}
              <p className={styles.switchBadge} aria-hidden="true" data-show={switching || undefined}>
                이 기준으로 다시 불러오고 있어요…
              </p>
              <p className={styles.sr} role="status">
                {switching ? "이 기준으로 다시 불러오고 있어요…" : ""}
              </p>
              <div className={styles.tableScroll} aria-busy={switching || undefined} data-stale={switching || undefined}>
                {/* Drawn once whole (data-fp-whole, A7 rest sweep): a raid's name cell spans its difficulty rows and is centred,
                    so each later row moved the name down. */}
                <table role="table" className={styles.table} data-fp-whole="">
                  <caption className={styles.sr}>레이드·난이도·관문별 더보기 이득</caption>
                  {/* Explicit roles: on a phone the table is laid out as cards (display:
                  block), which can drop table semantics; the roles keep them. */}
              {/* Fixed columns: widths no longer follow the text, so the web
                      font arriving late does not slide the gate columns (A6). */}
                  <colgroup>
                    <col className={styles.colRaid} />
                    <col className={styles.colMode} />
                    <col />
                    <col />
                    <col />
                  </colgroup>
                  <thead role="rowgroup">
                    <tr role="row">
                      <th scope="col" role="columnheader">레이드</th>
                      <th scope="col" role="columnheader">난이도</th>
                      <th scope="col" role="columnheader">1관문</th>
                      <th scope="col" role="columnheader">2관문</th>
                      <th scope="col" role="columnheader">3관문</th>
                    </tr>
                  </thead>
                  <tbody role="rowgroup">
                    {MORE_DATA.raids.map((raid, order) => (
                      <RaidRows
                        order={order}
                        key={raid.id}
                        raid={raid}
                        results={results}
                        open={open}
                        setOpen={setOpen}
                        bestKey={best && best.r.gain >= 0 ? best.key : null}
                        priced={priced}
                        renderDetail={(r, label, gate) => {
                          const key = gateKey(r.id, label, gate.gate);
                          return (
                            <GateDetail
                              title={`${r.name} ${label} ${gate.gate}관문`}
                              result={results[key]}
                              boundGold={boundGoldFor(r.id, label, gate.gate)}
                              excludeBound={excludeBound}
                              note={exchangeNote}
                              untradable={(name) => unpricedNames.includes(name)}
                            />
                          );
                        }}
                      />
                    ))}
                  </tbody>
                  <FpEnd />
                </table>
              </div>
              </div>
              <p className={styles.small}>
                이득 = 받는 재료 가치 − 더보기 골드. 거래소에서 사고팔 수 없는 재료는 손익에 넣지 않아요.
              </p>
            </section>

            <aside className={styles.side} aria-labelledby="value-heading">
              <h2 id="value-heading" className={styles.sectionTitle}>
                재료 값 매기기
              </h2>
              <p className={styles.small}>
                거래소 {priceBases.find((b) => b.value === basis)?.label} 기준으로 자동으로 매기고 1분마다 새로 불러와요.
                {/* Its own line, held from the first paint: the time arrives after
                    it (client clock) and inside the sentence it moved the full
                    stop (PM-프론트 #556, 1280 CLS 0.0001). */}
                <span className={styles.agoLine}>{observedAt && now != null ? agoText(now, observedAt) : ""}</span>
              </p>
              <details className={styles.advanced}>
                <summary>고급 설정</summary>
                <SegmentedControl
                  fill
                  aria-label="시세 기준"
                  value={basis}
                  onValueChange={(value) => setBasis(value as PriceBasis)}
                >
                  {priceBases.map((item) => (
                    <SegmentedItem key={item.value} value={item.value}>
                      {item.label}
                    </SegmentedItem>
                  ))}
                </SegmentedControl>
                <label className={styles.switch}>
                  <span>
                    <strong>귀속 골드 비용 제외</strong>
                    <small>더보기 골드는 귀속 골드부터 빠져요. 그만큼은 손익에 넣지 않아요.</small>
                  </span>
                  <input
                    type="checkbox"
                    role="switch"
                    checked={excludeBound}
                    onChange={(event) => setExcludeBound(event.target.checked)}
                  />
                  <i aria-hidden="true" />
                </label>
                {autoNames.length > 0 && (
                  <fieldset className={styles.inputs}>
                    <legend>자동 값 바꾸기</legend>
                    <p className={styles.small}>비워 두면 자동 값(교환 구성 시세·최소 보장 가치)을 써요.</p>
                    <div className={styles.inputGrid}>
                      {autoNames.map((name) => {
                        const auto = autoValue(name);
                        return (
                          <label key={name}>
                            <span>{name}</span>
                            <input
                              type="number"
                              inputMode="decimal"
                              min={0}
                              placeholder={auto == null ? "0" : auto.toFixed(2)}
                              value={userUnits[name] ?? ""}
                              onChange={(event) =>
                                setUserUnits((prev) => ({ ...prev, [name]: event.target.value.replace(/[^\d.]/g, "") }))
                              }
                            />
                          </label>
                        );
                      })}
                    </div>
                  </fieldset>
                )}
              </details>
              {/* 사용자 지적 10-12 01:36: no input for bound materials (a typed
                  value only moved the result); they are marked in each gate. */}

            </aside>
          </div>
        </div>
      </main>
      <footer className={quote.footer}>
        LOAKraken · 공식 공지·거래소 시세 기반 계산
      </footer>
    </div>
  );
}
