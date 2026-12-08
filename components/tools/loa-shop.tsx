"use client";

import { HubTabs } from "@/components/site/hub-tabs";

import { useId, useMemo, useState } from "react";
import Link from "next/link";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { ArrowLeft } from "@/components/ui/icons/arrow-left";
import { Box } from "@/components/ui/icons/box";
import { SiteHeader } from "@/components/site/site-header";
import { SegmentedControl, SegmentedItem } from "@/components/ui/segmented-control";
import { MarketQueryError, postMaterialPrices } from "@/lib/market/client";
import { marketFailureCopy, priceBases, type MaterialPrice, type PriceBasis } from "@/lib/market/model";
import { oneOfCodec, useUrlState, type UrlCodec } from "@/lib/tools/url-state";
import { retryLabel } from "@/lib/api/rate-limit";
import { useRateLimit } from "@/lib/api/use-rate-limit";
import { MINUTE, useClock } from "@/components/home/clock";
import {
  SHOP_DATA,
  marketNames,
  onSale,
  shopEmptyCopy,
  splitBySale,
  SALE_KINDS,
  filterBySaleKind,
  saleKindLabel,
  saleResultCopy,
  type SaleKind,
  packageValue,
  UNTRADEABLE,
  breakEvenRate,
  type BreakEven,
  type PackageValue,
  type UnitPrice,
  type ShopPackage,
  canExclude,
  defaultPurchases,
  formatExclusions,
  formatPurchases,
  purchaseChoices,
  purchaseLabel,
  readExclusions,
  readPurchases,
  toggleExcluded,
  type Exclusions,
  type PackageChoice,
  type Purchases,
} from "@/lib/tools/loa-shop";
import quote from "./material-quote.module.css";
import { goldText, signedGold } from "@/lib/tools/format";
import styles from "./loa-shop.module.css";
import { MoreDetail } from "@/components/ui/more-detail";
import { FpEnd } from "@/components/ui/fp-end";
import { useCrystalRate } from "./crystal-rate-store";
import { CrystalItemCalc } from "./crystal-item-calc";
import { RATE_INVALID } from "@/lib/tools/crystal-rate";

// The only comparison basis for this tool rounds the absolute value half away
// from zero (−1,087.5 → −1,088; PM 총괄 2026-10-14).
const count = (value: number) => goldText(value, "awayFromZero");
const signed = (value: number) => signedGold(value, "awayFromZero");
const UNKNOWN = "미확인";
const NOT_TRADED = "거래 불가";
const EXCLUDED = "제외";
/** A line the player left out (backlog row 15). */
const LEFT_OUT = "뺌";
/**
 * "뺀 구성품 1개 · 거래 불가 2개 제외 · 페온 1개 제외" under the total: said in words, not by colour alone. 페온 and the
 * player's own choice are known before prices arrive.
 */
const excludedNote = (value: PackageValue, priced: boolean) =>
  [
    value.excluded.length ? `뺀 구성품 ${value.excluded.length}개` : "",
    priced && value.untradeable.length ? `거래 불가 ${value.untradeable.length}개 제외` : "",
    value.pheon.length ? `페온 ${value.pheon.length}개 제외` : "",
  ]
    .filter(Boolean)
    .join(" · ");

/** A unit or gold cell: 페온 and the player's left-out lines are said in words before and after prices arrive. */
const cellText = (item: PackageValue["items"][number], priced: boolean, figure: string | null) =>
  item.pheon ? EXCLUDED : item.excluded ? LEFT_OUT : !priced ? "—" : item.untradeable ? NOT_TRADED : (figure ?? UNKNOWN);

/** The plan line after the sale kind: purchases, the sets they give and the price of one (backlog row 15). */
const planText = (pkg: ShopPackage, value: PackageValue) =>
  value.sets > value.purchases
    ? `${value.purchases}회 구매 + 보너스 = ${value.sets}세트 기준 (1회 ${count(pkg.priceRoyal)})`
    : value.purchases > 1
      ? `${value.purchases}회 구매 기준 (1회 ${count(pkg.priceRoyal)})`
      : "1회 구매 기준";

const unitText = (value: number) => value.toLocaleString("ko-KR", { maximumFractionDigits: value < 1 ? 4 : 2 });
const agoText = (now: number, iso: string) => {
  const minutes = Math.max(0, Math.floor((now - Date.parse(iso)) / MINUTE));
  return minutes === 0 ? "방금 기준" : `${minutes}분 전 기준`;
};

/**
 * A right-aligned figure drawn as a new node whenever it changes: rewriting the
 * text in place slid it sideways as its width changed (prices arriving and the
 * minute refresh, A6).
 */
function Figure({ text }: { text: string }) {
  return <span key={text}>{text}</span>;
}

function Verdict({
  value,
  rate,
  priced,
  breakEven,
}: {
  value: PackageValue;
  rate: number | null;
  priced: boolean;
  breakEven: BreakEven | null;
}) {
  // Always two lines, so prices or the rate arriving only change text (A6·A7).
  if (!priced)
    return (
      <div className={styles.verdict}>
        <p>시세를 불러오고 있어요.</p>
        <p aria-hidden="true">&nbsp;</p>
      </div>
    );
  if (value.onlyPheon)
    return (
      <div className={styles.verdict}>
        <p>페온만 들어 있어 골드로 매길 구성품이 없어요.</p>
        <p>페온의 골드 값은 정하지 않아 이득을 계산하지 않아요.</p>
      </div>
    );
  if (value.nothingLeft)
    return (
      <div className={styles.verdict}>
        <p>구성품을 모두 뺐어요.</p>
        <p>하나 이상 넣으면 가치와 이득을 계산해요.</p>
      </div>
    );
  if (value.gain != null)
    return (
      <div className={styles.verdict}>
        <p>
          로열 크리스탈로 환산한 가치 <b>{count(value.royalValue!)}</b>
        </p>
        <p>
          판매가보다{" "}
          <b className={signed(value.gain) === "0" ? undefined : value.gain > 0 ? styles.up : styles.down}>{signed(value.gain)}</b> 로열 크리스탈
        </p>
      </div>
    );
  // No rate typed: the break-even rate instead of nothing (A23). The number
  // and its unit stay on one line (A37).
  if (rate == null && breakEven)
    return (
      <div className={styles.verdict}>
        {breakEven.kind === "rate" ? (
          <>
            <p>
              게임 안 크리스탈 교환소 시세가 <b className={styles.nowrap}>{count(breakEven.rate)}골드</b> 이하면 이득이에요.
            </p>
            <p>블루 크리스탈 100개당 시세예요. 교환소 시세를 넣으면 이득을 계산해요.</p>
          </>
        ) : breakEven.kind === "always" ? (
          <>
            <p>교환소 시세와 상관없이 이득이에요.</p>
            <p>들어 있는 크리스탈만으로 판매가를 넘어요.</p>
          </>
        ) : (
          <>
            <p>교환소 시세와 상관없이 판매가보다 적어요.</p>
            <p>골드로 매길 수 있는 구성품이 없어요.</p>
          </>
        )}
      </div>
    );
  return (
    <div className={styles.verdict}>
      <p>{value.unknown.length ? `${UNKNOWN} 구성품이 있어 이득을 계산하지 않았어요.` : "교환소 시세를 넣으면 이득을 계산해요."}</p>
      <p>{rate == null ? "아래 표의 골드 가치와 판매가를 나란히 보세요." : `${UNKNOWN} 구성품은 합계에서 뺐어요.`}</p>
    </div>
  );
}

function PackageCard({
  pkg,
  value,
  rate,
  priced,
  now,
  breakEven,
  onPurchases,
  onToggle,
  told,
}: {
  pkg: ShopPackage;
  value: PackageValue;
  rate: number | null;
  priced: boolean;
  now: number | null;
  breakEven: BreakEven | null;
  /** The purchase count picked (backlog row 15). */
  onPurchases: (purchases: number) => void;
  /** A content line, by its place, put in or left out (backlog row 15). */
  onToggle: (index: number) => void;
  /** What the card now says after the player's last change, read out (empty until then). */
  told: string;
}) {
  const source = SHOP_DATA.sources[pkg.source];
  const ended = now != null && !onSale(pkg, now);
  const headingId = `pkg-${pkg.id}`;
  const choices = purchaseChoices(pkg);
  // The crystals the plan holds, left out or not (the comparison line's own number).
  const crystalsIn = value.items.filter((i) => i.kind === "crystal").reduce((sum, i) => sum + i.total, 0);
  return (
    <section className={styles.card} aria-labelledby={headingId}>
      <div className={styles.cardHead}>
        <h3 id={headingId}>{pkg.name}</h3>
        {/* Drawn once whole (data-fp-whole, A7 rest sweep): the price sits at the right end, so its unit arriving moved it left. */}
        <p className={styles.price} data-fp-whole="">
          {count(value.priceRoyal)} <small>로열 크리스탈</small>
          <FpEnd />
        </p>
      </div>
      <p className={styles.plan}>
        {/* One text node: 기간 판매 / 상시 판매 first, then the purchase plan. */}
        {`${saleKindLabel(pkg)} · ${planText(pkg, value)}`}
      </p>
      {/* How many purchases (backlog row 15: 1 · 2 · 3+1), up to the notice's limit; one purchase only: no choice. In
          the first HTML with its fixed labels, so a press changes only the figures. */}
      {choices.length > 1 && (
        <SegmentedControl
          aria-label={`${pkg.name} 구매 횟수`}
          className={styles.purchases}
          value={String(value.purchases)}
          onValueChange={(next) => onPurchases(Number(next))}
        >
          {choices.map((n) => (
            <SegmentedItem key={n} value={String(n)}>
              {purchaseLabel(pkg, n)}
            </SegmentedItem>
          ))}
        </SegmentedControl>
      )}
      {/* The card's figures after the player's own change (count or a line in or out), read out; out of the layout. */}
      <p className={styles.sr} role="status">
        {told}
      </p>
      <dl className={styles.facts}>
        <div>
          <dt>판매 기간</dt>
          <dd>
            {pkg.period}
            {/* Held from the first paint: the date comes from the client clock. */}
            {/* saleUnconfirmed: missing from the official shop screen with no end notice, so not claimed as on sale. */}
            <span className={styles.ended}>
              {ended ? " · 판매 기간이 지났어요" : pkg.saleUnconfirmed ? ` · 판매 여부 확인 안 됨(${pkg.saleUnconfirmed} 공식 상점 화면에 없음)` : ""}
            </span>
          </dd>
        </div>
        <div>
          <dt>구매 제한</dt>
          <dd>{pkg.limit}</dd>
        </div>
        {pkg.bonus && (
          <div>
            <dt>구매 보너스</dt>
            <dd>{pkg.bonus.text}</dd>
          </div>
        )}
      </dl>

      <div className={styles.tableScroll}>
        <table className={styles.table}>
          <caption className={styles.sr}>{pkg.name} 구성품 가치</caption>
          <colgroup>
            <col className={styles.colItem} />
            <col />
            <col />
            <col />
          </colgroup>
          <thead>
            <tr>
              <th scope="col">구성품</th>
              <th scope="col" className={styles.num}>
                수량
              </th>
              <th scope="col" className={styles.num}>
                1개 골드
              </th>
              <th scope="col" className={styles.num}>
                골드 가치
              </th>
            </tr>
          </thead>
          <tbody>
            {value.items.map((item, index) => (
              <tr key={item.name} data-left-out={item.excluded || undefined}>
                <th scope="row">
                  {canExclude(item) && item.untradeable ? (
                    // Out anyway (#2039 P2-1): no box to offer, but the box's room is kept so the name does not move
                    // when the prices say so.
                    <span className={styles.include}>
                      <span className={styles.includeSlot} aria-hidden="true" />
                      <span>{item.name}</span>
                    </span>
                  ) : canExclude(item) ? (
                    // The name is the box's label (the whole name is the tap area): checked = counted (backlog row 15).
                    // Named after the line ("용암의 숨결 계산에 넣기"), so the row's own name still starts with the line.
                    <label className={styles.include}>
                      <input
                        type="checkbox"
                        aria-label={`${item.name} 계산에 넣기`}
                        checked={!item.excluded}
                        onChange={() => onToggle(index)}
                      />
                      <span>{item.name}</span>
                    </label>
                  ) : (
                    item.name
                  )}
                  {item.detail && <small>{item.detail}</small>}
                </th>
                <td className={styles.num}>{count(item.total)}</td>
                <td className={styles.num} data-empty={(priced && item.unit == null) || undefined}>
                  <Figure text={cellText(item, priced, item.unit == null ? null : unitText(item.unit))} />
                </td>
                <td className={styles.num} data-empty={(priced && item.gold == null) || undefined}>
                  <Figure text={cellText(item, priced, item.gold == null ? null : count(item.gold))} />
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              {/* Two columns each: the total is the widest figure (360: 1,664,800G). */}
              <th scope="row" colSpan={2}>
                {value.unknown.length
                  ? "확인된 구성품 합계"
                  : value.excluded.length
                    ? "넣은 구성품 가치"
                    : value.untradeable.length || value.pheon.length
                      ? "거래 가능한 구성품 가치"
                      : "합계"}
                {/* Said in words, not by colour alone; the line is held from the first
                    paint so prices arriving never push the card (A6). */}
                <small className={styles.footNote}>
                  {excludedNote(value, priced)}
                </small>
              </th>
              <td className={styles.num} colSpan={2}>
                <Figure text={priced ? `${count(value.gold)}G` : "—"} />
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
      {/* Whenever the package holds crystals, left out or not (#2039 P2-2): the line staying keeps the verdict and the
          cards below in place; left out, it says so with the same number. */}
      {crystalsIn > 0 && (
        // Both sentences in one cell, the unused one unseen: the line is as tall as the longer either way, so leaving
        // the crystals out never wraps it anew.
        <p className={`${styles.note} ${styles.noteStack}`}>
          {[false, true].map((out) => (
            <span key={String(out)} data-unused={out !== value.crystals < crystalsIn || undefined} aria-hidden={out !== value.crystals < crystalsIn || undefined}>
              {`같은 로열 크리스탈로 공식 상점에서 크리스탈을 사면 ${count(value.crystalsForPrice)}개, 이 상품은 ${count(crystalsIn)}개예요${
                out ? "(계산에서 뺌)" : ""
              }.`}
            </span>
          ))}
        </p>
      )}
      <Verdict value={value} rate={rate} priced={priced} breakEven={breakEven} />
      <p className={styles.source}>
        공식 상점 공지 「{source.title}」 기준 ·{" "}
        <a href={source.url} target="_blank" rel="noreferrer">
          공지 보기
        </a>
      </p>
    </section>
  );
}

const NO_PURCHASES: Purchases = {};
const NO_EXCLUSIONS: Exclusions = {};
const purchasesCodec: UrlCodec<Purchases> = { parse: (raw) => readPurchases(raw), format: (value) => formatPurchases(value) };
const exclusionsCodec: UrlCodec<Exclusions> = { parse: (raw) => readExclusions(raw), format: (value) => formatExclusions(value) };

/** Read out after a count or a line changes: the plan, how many lines are out, and the result in one sentence. */
function choiceCopy(pkg: ShopPackage, value: PackageValue, priced: boolean) {
  const out = value.excluded.length ? `, 뺀 구성품 ${value.excluded.length}개` : "";
  const result = value.onlyPheon
    ? "페온만 들어 있어 골드로 매기지 않아요"
    : value.nothingLeft
      ? "구성품을 모두 뺐어요"
      : value.gain != null
        ? `판매가보다 ${signed(value.gain)} 로열 크리스탈`
        : priced && !value.unknown.length
          ? `구성품 가치 ${count(value.gold)}G`
          : "시세를 불러오면 계산해요";
  return `${pkg.name} ${planText(pkg, value)}${out}: ${result}`;
}

/** `renderedAt`: the server render time (epoch ms), the clock until the client one starts. */
export function LoaShopTool({ renderedAt }: { renderedAt: number }) {
  // Kept in the address (M51, PM 총괄 11-21); the typed rate is not (it stays in this browser, useCrystalRate).
  const [basis, setBasis] = useUrlState<PriceBasis>("price", "CURRENT_MIN_PRICE", oneOfCodec(priceBases.map((b) => b.value)));
  // Which packages: every one, 기간 판매 or 상시 판매 (backlog row 15). In the address as the price basis.
  const [sale, setSale] = useUrlState<SaleKind>("sale", "ALL", oneOfCodec(SALE_KINDS.map((k) => k.value)));
  // Each package's purchase count and left-out lines (backlog row 15), in the address too; the defaults are not written.
  const [buy, setBuy] = useUrlState<Purchases>("buy", NO_PURCHASES, purchasesCodec);
  const [drop, setDrop] = useUrlState<Exclusions>("drop", NO_EXCLUSIONS, exclusionsCodec);
  const [told, setTold] = useState<{ id: string; text: string } | null>(null);
  const { text: rateText, change: changeRate, rate, invalid: rateInvalid } = useCrystalRate();
  const rateId = useId();
  const hintId = useId();
  const errorId = useId();

  const requested = useMemo(() => marketNames(SHOP_DATA.packages), []);
  const prices = useQuery({
    queryKey: ["loa-shop-prices", basis, requested],
    queryFn: ({ signal }) => postMaterialPrices({ priceBasis: basis, names: requested }, signal),
    staleTime: MINUTE,
    refetchInterval: MINUTE,
    placeholderData: keepPreviousData,
    retry: false,
    refetchOnWindowFocus: false,
  });
  const now = useClock(MINUTE);
  // Which packages are on sale is decided from the server's render time until
  // the client clock starts, so the first HTML already folds the ended ones
  // away and nothing moves after it (A6).
  // 기간 판매 / 상시 판매 (backlog row 15): filtered first, so the on-sale, unconfirmed and past groups all follow it.
  const { current, unconfirmed, past } = splitBySale(filterBySaleKind(SHOP_DATA.packages, sale), now ?? renderedAt);
  const unitPrice = (name: string) => market.get(name) ?? null;
  const choiceOf = (pkg: ShopPackage, b: Purchases = buy, d: Exclusions = drop): PackageChoice => ({
    purchases: b[pkg.id],
    excluded: d[pkg.id],
  });
  // After the player's own change only (not when prices or the rate move): the card's new figures, read out.
  const tell = (pkg: ShopPackage, choice: PackageChoice) =>
    setTold({ id: pkg.id, text: choiceCopy(pkg, packageValue(pkg, unitPrice, rate, undefined, choice), priced) });
  const card = (pkg: ShopPackage) => (
    <PackageCard
      key={pkg.id}
      pkg={pkg}
      value={packageValue(pkg, unitPrice, rate, undefined, choiceOf(pkg))}
      breakEven={breakEvenRate(pkg, unitPrice, undefined, choiceOf(pkg))}
      rate={rate}
      priced={priced}
      now={now ?? renderedAt}
      told={told?.id === pkg.id ? told.text : ""}
      onPurchases={(purchases) => {
        const next: Record<string, number> = { ...buy };
        if (purchases === defaultPurchases(pkg)) delete next[pkg.id];
        else next[pkg.id] = purchases;
        setBuy(next);
        tell(pkg, choiceOf(pkg, next));
      }}
      onToggle={(index) => {
        const lines = toggleExcluded(drop[pkg.id], index);
        const next: Record<string, readonly number[]> = { ...drop };
        if (lines.length) next[pkg.id] = lines;
        else delete next[pkg.id];
        setDrop(next);
        tell(pkg, choiceOf(pkg, buy, next));
      }}
    />
  );
  const limit = useRateLimit(prices.error);
  const priceList: MaterialPrice[] = prices.data?.data.items ?? [];
  // PRICED → its price; UNTRADEABLE → left out of the gold; anything else
  // (no listing, no price now, or a status this screen does not know yet) is 미확인.
  const market = new Map<string, UnitPrice>();
  for (const p of priceList) {
    if (p.status === "PRICED" && p.unitPriceGold != null) market.set(p.name, p.unitPriceGold);
    else if (p.status === "UNTRADEABLE") market.set(p.name, UNTRADEABLE);
  }
  const priced = !!prices.data;
  const failure =
    prices.error instanceof MarketQueryError
      ? prices.error.info
      : prices.error
        ? { code: "LOST_ARK_API_ERROR", status: 502 }
        : null;
  const observedAt = priceList.map((p) => p.observedAt).sort().at(-1);

  return (
    <div className={quote.page}>
      <a className={quote.skip} href="#shop-main">
        본문으로 건너뛰기
      </a>
      <SiteHeader />
      <main id="shop-main">
        <section className={quote.hero} aria-labelledby="shop-heading">
          <p className={quote.heroKicker}>성장 도구</p>
          <h1 id="shop-heading">로아샵 효율</h1>
          <p className={quote.heroCopy}>패키지 구성품, 지금 거래소 시세로.</p>
          <span className={quote.heroIcon} aria-hidden="true">
            <Box size={18} />
          </span>
          <Link href="/" className={quote.back}>
            <ArrowLeft size={14} aria-hidden="true" /> 홈으로
          </Link>
          <HubTabs hub="gold" />
        </section>

        <div className={quote.band}>
          <div className={styles.workspace}>
            <section className={styles.settings} aria-labelledby="settings-heading">
              <h2 id="settings-heading" className={styles.sectionTitle}>
                계산 기준
              </h2>
              {/* The field and its error slot are one item of the column: the slot is always there (one line), so a
                  message coming or going moves nothing below (codex P3 on #1889). */}
              <div className={styles.fieldGroup}>
                <label className={styles.field} htmlFor={rateId}>
                  <span>게임 안 크리스탈 교환소 시세(블루 크리스탈 100개당 골드)</span>
                  <input
                    id={rateId}
                    type="text"
                    inputMode="numeric"
                    autoComplete="off"
                    placeholder="비워 두면 이득을 계산하지 않아요"
                    maxLength={20}
                    aria-invalid={rateInvalid || undefined}
                    aria-describedby={rateInvalid ? `${errorId} ${hintId}` : hintId}
                    value={rateText}
                    onChange={(event) => changeRate(event.target.value)}
                  />
                </label>
                {/* The slot is as tall as the message would be here, wrapped or not (an unseen copy sizes it, codex P3
                    on #1899: at 320 with 200% text the message took two lines and pushed the hint down). The live
                    line sits over the copy; it is always in the page, so the message is read when it appears. */}
                <div className={styles.rateErrorSlot}>
                  <span className={styles.rateErrorSizer} aria-hidden="true">
                    {RATE_INVALID}
                  </span>
                  <p id={errorId} className={styles.rateError} role="status">
                    {rateInvalid ? RATE_INVALID : ""}
                  </p>
                </div>
              </div>
              <p id={hintId} className={styles.small}>
                게임 안 크리스탈 교환소에서 블루 크리스탈 100개를 살 때 드는 골드를 넣어 주세요. 이 브라우저에만 저장하고
                서버로 보내지 않아요. 공식 상점에서 블루 크리스탈 100개는 로열 크리스탈 {count(SHOP_DATA.crystal.royalPer100)}
                개예요.
              </p>
              {failure && (
                <div className={quote.notice}>
                  <div role="alert">
                    <strong>시세를 불러오지 못했어요</strong>
                    <p>{marketFailureCopy(failure).text}</p>
                  </div>
                  <button
                    type="button"
                    className={quote.outlinePill}
                    aria-disabled={prices.isFetching || limit.seconds > 0 || undefined}
                    onClick={() => !prices.isFetching && limit.seconds === 0 && prices.refetch()}
                  >
                    {retryLabel(limit.seconds, "시세 다시 불러오기")}
                  </button>
                </div>
              )}
            </section>

            <section className={styles.list} aria-labelledby="packages-heading" aria-busy={prices.isPlaceholderData || undefined}>
              <h2 id="packages-heading" className={styles.sectionTitle}>
                판매 중인 패키지
              </h2>
              <p className={styles.small}>
                {/* The unknown sentence only while there is something unknown (an empty list read "… 은 미확인이에요."). */}
                {`공식 상점 공지 기준 · 확인 ${SHOP_DATA.checkedAt}.${
                  SHOP_DATA.unknown.length ? ` ${SHOP_DATA.unknown.join(" · ")}은 ${UNKNOWN}이에요.` : ""
                }`}
              </p>
              {/* Here, in the wide column: in the narrow settings column the
                  row did not fit and turned into a list after the fonts came,
                  moving the page (A6). */}
              <div className={styles.basis}>
                <SegmentedControl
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
                <p className={styles.small}>
                  거래소 {priceBases.find((b) => b.value === basis)?.label} 기준, 1분마다 새로 불러와요.
                  <span className={styles.agoLine}>{observedAt && now != null ? agoText(now, observedAt) : ""}</span>
                </p>
              </div>
              {/* Fixed labels from the first paint, so a press changes only the list below it. */}
              <div className={styles.basis}>
                <SegmentedControl aria-label="판매 방식" value={sale} onValueChange={(value) => setSale(value as SaleKind)}>
                  {SALE_KINDS.map((item) => (
                    <SegmentedItem key={item.value} value={item.value}>
                      {item.label}
                    </SegmentedItem>
                  ))}
                </SegmentedControl>
                {/* Read out after each press (#2035): what the list now holds, also when no card is left. In the page
                    from the first paint and out of the layout, so it moves nothing. */}
                <p className={styles.sr} role="status">
                  {saleResultCopy(sale, { current: current.length, unconfirmed: unconfirmed.length, past: past.length })}
                </p>
              </div>
              {current.length ? (
                <div className={styles.cards}>{current.map(card)}</div>
              ) : (
                // Nothing on sale by the official notices: said plainly, the ended ones stay folded below.
                <p className={styles.empty}>{shopEmptyCopy(past.length, sale)}</p>
              )}
              {/* Not ended by any notice, but not on the official shop screen either: its own group under the
                  list, never counted as on sale (11-19 recheck). From the data alone, so the first HTML has it. */}
              {unconfirmed.length > 0 && (
                <section className={styles.unconfirmed} aria-labelledby="unconfirmed-heading">
                  <h3 id="unconfirmed-heading" className={styles.groupTitle}>
                    판매하는지 확인하지 못한 패키지
                  </h3>
                  <p className={styles.small}>공식 상점 화면에서 찾지 못했고, 판매가 끝났다는 공지도 없어요.</p>
                  <div className={styles.cards}>{unconfirmed.map(card)}</div>
                </section>
              )}
              {/* Ended sales, folded by default below the list: opening it only adds below (A7). */}
              {past.length > 0 && (
                <details className={styles.past}>
                  <summary className="hit-44">지난 상품 {past.length}개</summary>
                  <div className={styles.cards}>{past.map(card)}</div>
                </details>
              )}
              {/* One line on the page, the calc basis folded (#1112): nothing removed. */}
              <p className={styles.small}>구성품 가치 = 수량 × 거래소 1개 가격(묶음 가격 ÷ 묶음 수).</p>
              <MoreDetail className={styles.small}>
                귀속 구성품도 같은 재료의 거래소 가격으로 매겨요.
                로열 크리스탈 환산 가치 = 골드 가치 × {count(SHOP_DATA.crystal.royalPer100)} ÷ 교환소 시세, 이득 = 환산 가치
                − 판매가. 거래소에 없는 구성품은 0이 아니라 {UNKNOWN}으로 두고 이득을 계산하지 않아요.
              </MoreDetail>
              {/* 크리스탈 상품 골드 손익 (backlog row 15 PR2b): its own module; it takes the price basis and the rate above. */}
              <CrystalItemCalc basis={basis} rate={rate} />
            </section>
          </div>
        </div>
      </main>
      <footer className={quote.footer}>LOAKraken · 공식 상점 공지 기준 자료</footer>
    </div>
  );
}
