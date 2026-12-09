"use client";

import { FpEnd } from "@/components/ui/fp-end";
import { HubTabs } from "@/components/site/hub-tabs";

import { useEffect, useId, useRef, useState } from "react";
import { ArrowLeft } from "@/components/ui/icons/arrow-left";
import { Copy } from "@/components/ui/icons/copy";
import { InfoCircle } from "@/components/ui/icons/info-circle";
import { Judge } from "@/components/ui/icons/judge";
import { TickCircle } from "@/components/ui/icons/tick-circle";
import Link from "next/link";
import { SiteHeader } from "@/components/site/site-header";
import { SegmentedControl, SegmentedItem } from "@/components/ui/segmented-control";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  MAX_PARTY,
  MIN_PARTY,
  PARTY_MESSAGE,
  PARTY_PRESETS,
  PRICE_MESSAGES,
  calculateAuction,
  formatGold,
  formatSigned,
  parseGold,
  partyError,
  priceError,
  type AuctionResult,
  type StrategyId,
} from "@/lib/tools/auction";
import quote from "./material-quote.module.css";
import styles from "./auction-bid.module.css";
import { MoreDetail } from "@/components/ui/more-detail";

const STRATEGY_COPY: Record<
  StrategyId,
  { name: string; note: string; formula: string }
> = {
  preempt: {
    name: "선점",
    note: "누가 10% 올려 불러도 남는 게 없는 값",
    formula: "판매 손익 분기 ÷ 1.1",
  },
  keep75: {
    name: "이득 75%",
    note: "남는 골드가 선점의 4분의 3 정도",
    formula: "판매 손익 분기 ÷ 1.075",
  },
  keep50: {
    name: "이득 50%",
    note: "남는 골드가 선점의 절반 정도",
    formula: "판매 손익 분기 ÷ 1.05",
  },
  keep25: {
    name: "이득 25%",
    note: "남는 골드가 선점의 4분의 1 정도",
    formula: "판매 손익 분기 ÷ 1.025",
  },
  breakEven: {
    name: "판매 손익 분기",
    note: "팔면 파티원과 똑같이 나눠 갖게 되는 값",
    formula: "판매가 × 0.95 × (인원 − 1) ÷ (인원 − 0.05)",
  },
  useMyself: {
    name: "직접 사용",
    note: "팔지 않고 쓸 때 여기까지는 손해가 아니에요",
    formula: "가격 × (인원 − 1) ÷ (인원 − 0.05) — 거래소 수수료 없음",
  },
};

function FormulaTip({ label, formula }: { label: string; formula: string }) {
  return (
    <Tooltip>
      <TooltipTrigger
        className={`${styles.tipButton} hit-44`}
        aria-label={`${label} 계산식`}
      >
        <InfoCircle size={14} aria-hidden="true" />
      </TooltipTrigger>
      <TooltipContent>{formula}</TooltipContent>
    </Tooltip>
  );
}

// Embedded browsers and some in-app webviews refuse the Clipboard API; the
// selection-based copy still works there.
function legacyCopy(text: string) {
  const previous = document.activeElement as HTMLElement | null;
  const area = document.createElement("textarea");
  area.value = text;
  area.setAttribute("readonly", "");
  area.style.position = "fixed";
  area.style.opacity = "0";
  document.body.append(area);
  area.select();
  let ok = false;
  try {
    ok = document.execCommand("copy");
  } catch {
    ok = false;
  }
  area.remove();
  previous?.focus();
  return ok;
}

function useCopy() {
  const [copied, setCopied] = useState<{ id: StrategyId; ok: boolean } | null>(
    null,
  );
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  async function copy(id: StrategyId, value: number) {
    let ok = true;
    try {
      await navigator.clipboard.writeText(String(value));
    } catch {
      ok = legacyCopy(String(value));
    }
    setCopied({ id, ok });
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(null), 2000);
  }
  return { copied, copy };
}

// Worked example for the empty state (same formula as the result).
const EXAMPLE = calculateAuction(100_000, 8);
// Hidden sizers (#2354, #2358): the result's boxes are drawn from the first frame as wide and tall as an 8-digit
// result (any price up to the cap, 99,999,999: #2573), each stacked in one grid cell with what shows, so a price coming in, or
// its digits changing, never moves the card, the columns or what is below.
const HELD = 99_999_999;
const SIZE = calculateAuction(HELD, 8);
const SIZE_BID = formatGold(HELD);
const SIZE_SHARE = `1인 ${formatGold(HELD)}`;
// The sale profit and the use-it-yourself loss are 7 digits at most up to that price (about 7,600,000 and 4,400,000).
const SIZE_PROFIT = formatSigned(9_999_999);
const SIZE_LOSS = formatSigned(-9_999_999);
// No one string of digits is the widest at every size. The numbers are tabular-nums, but on Linux each digit's width
// is rounded to a whole pixel on its own, and which digit comes out widest depends on the type size: at 320/360 '9'
// was ('+5,835,893G' drew 1px wider than a sizer of that result's own digits), at 390/1280 '2', '4', '5' and '7' were
// 2–4px wider than '9' (CI: the profit column grew 4px when the result came). So each column holds one sizer per digit
// (0000…, 1111…, …, 9999…, same sign and words): any number of that many digits is at most as wide as the widest of
// them (its width is the sum of its digits'), whatever the font and size. The column's width is the most of all its
// rows, so the ten are in one row per column (the first; the loss row for its words) and the rest keep the 9s one.
const DIGITS = [..."0123456789"];
const eachDigit = (text: string) => DIGITS.map((d) => text.replace(/9/g, d));
const SIZE_BIDS = eachDigit(SIZE_BID);
const SIZE_SHARES = eachDigit(formatGold(HELD)).map((t) => `1인 ${t}`);
const SIZE_PROFITS = eachDigit(SIZE_PROFIT);
const SIZE_LOSSES = eachDigit(SIZE_LOSS);
// The card's two lines, each one text node (the words after a number are not a node of their own that moves
// when the digits change), and each held by the same line with every number at 8 digits (#2354, #2358).
const noteText = (useMyself: string) =>
  `판매 손익 분기 · 이보다 높게 부르면 팔아도 손해예요. 직접 쓸 거라면 ${useMyself}까지.`;
const altText = (bid: string, profit: string) => `남기고 싶다면 선점 ${bid} · 팔면 ${profit} 남아요`;
const SIZE_NOTE = noteText(SIZE_BID);
const SIZE_ALT = altText(SIZE_BID, formatSigned(HELD));

/**
 * 모션 목록(경매): when a result settles — the inputs rest for 300ms — its
 * numbers cross-fade once (opacity only, 160ms). Typing does not replay it,
 * and reduced motion skips it.
 */
function useSettleFade(key: string, root: React.RefObject<HTMLElement | null>) {
  const [settled, setSettled] = useState(key);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(key), 300);
    return () => clearTimeout(timer);
  }, [key]);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (!settled || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    root.current?.querySelectorAll("[data-figure]").forEach((node) =>
      node.animate([{ opacity: 0.35 }, { opacity: 1 }], { duration: 160, easing: "cubic-bezier(0.23, 1, 0.32, 1)" }),
    );
  }, [settled, root]);
}

/**
 * One line of the card on its own hidden 8-digit sizer: a longer number that wraps the line to one more row grows
 * nothing, so the line below does not move either (#2354).
 */
function HeldLine({ className, size, text }: { className: string; size: string; text: string }) {
  return (
    <div className={styles.pickStack}>
      <p className={className} data-hidden="" aria-hidden="true">
        {size}
      </p>
      <p className={className}>{text}</p>
    </div>
  );
}

/** The card's answer for one result. Drawn hidden (no button, not read) as a sizer when `onCopy` is absent. */
function PickAnswer({
  result,
  copied = false,
  onCopy,
}: {
  result: AuctionResult;
  copied?: boolean;
  onCopy?: () => void;
}) {
  const preempt = result.strategies.find((item) => item.id === "preempt");
  // The number on a hidden 8-digit sizer, held at its right end next to the icon: the button and the icon stay
  // put while the digits change (#2354).
  const figure = (
    <>
      <span className={styles.stack}>
        <span className={styles.anchor} data-hidden="" aria-hidden="true">
          {SIZE_BID}
        </span>
        <span className={styles.anchor}>{formatGold(result.breakEven)}</span>
      </span>
      {copied ? <TickCircle size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />}
    </>
  );
  return (
    <div data-hidden={onCopy ? undefined : ""} aria-hidden={onCopy ? undefined : true}>
      <p className={styles.pickValue} data-figure={onCopy ? "" : undefined}>
        {onCopy ? (
          <button
            type="button"
            className={styles.copy}
            onClick={onCopy}
            aria-label={`추천 입찰 상한 ${formatGold(result.breakEven)} 복사`}
          >
            {figure}
          </button>
        ) : (
          <span className={styles.copy}>{figure}</span>
        )}
      </p>
      <HeldLine className={styles.pickNote} size={SIZE_NOTE} text={noteText(formatGold(result.useMyself))} />
      {preempt && (
        <HeldLine
          className={styles.pickAlt}
          size={SIZE_ALT}
          text={altText(formatGold(preempt.bid), formatSigned(preempt.saleProfit))}
        />
      )}
    </div>
  );
}

function BidPick({ result }: { result: AuctionResult | null }) {
  const { copied, copy } = useCopy();
  const done = copied?.id === "breakEven";
  return (
    <section className={styles.pick} aria-labelledby="auction-pick">
      <p id="auction-pick" className={styles.pickLabel}>
        이 값까지 입찰하세요{" "}
        <span className={styles.badge} data-hidden={result ? undefined : ""} aria-hidden={result ? undefined : true}>
          추천
        </span>
      </p>
      {/* The empty state, an 8-digit answer and the answer in one grid cell, only one shown (#2354). */}
      <div className={styles.pickStack}>
        <div data-hidden={result ? "" : undefined} aria-hidden={result ? true : undefined}>
          <p className={styles.pickEmpty}>
            아이템 가격과 파티 인원을 넣으면 손해 보지 않는 입찰 상한을 알려 드려요.
          </p>
          <p className={styles.pickNote}>
            예: 거래소 {formatGold(EXAMPLE.price)} · {EXAMPLE.party}인이면 {formatGold(EXAMPLE.breakEven)}까지
          </p>
          <p className={styles.pickAlt}>
            남기고 싶다면 선점 {formatGold(EXAMPLE.strategies[0].bid)}처럼 더 낮은 값도 함께 알려 드려요
          </p>
        </div>
        <PickAnswer result={SIZE} />
        {result && (
          <PickAnswer
            result={result}
            copied={done && copied.ok}
            onCopy={() => copy("breakEven", result.breakEven)}
          />
        )}
      </div>
      <p className={styles.sr} role="status" aria-live="polite">
        {done ? (copied.ok ? "추천 입찰 상한을 복사했어요." : "복사하지 못했어요.") : ""}
      </p>
    </section>
  );
}

function Summary({ result }: { result: AuctionResult | null }) {
  const value = (pick: (r: AuctionResult) => number) =>
    result ? formatGold(pick(result)) : "—";
  return (
    <section className={styles.summary} aria-labelledby="auction-summary">
      <h2 id="auction-summary" className={styles.sr}>
        요약
      </h2>
      <div className={styles.headline}>
        <div>
          <p className={styles.headLabel}>
            판매 손익 분기
            <FormulaTip
              label="판매 손익 분기"
              formula={STRATEGY_COPY.breakEven.formula}
            />
          </p>
          <p className={styles.headValue} data-tone="sale" data-figure="">
            {value((r) => r.breakEven)}
          </p>
          <p className={styles.headNote}>거래소에 팔 때 · 수수료 5% 반영</p>
        </div>
        <div>
          <p className={styles.headLabel}>
            직접 사용 손익 분기
            <FormulaTip
              label="직접 사용 손익 분기"
              formula={STRATEGY_COPY.useMyself.formula}
            />
          </p>
          <p className={styles.headValue} data-figure="">
            {value((r) => r.useMyself)}
          </p>
          <p className={styles.headNote}>내가 쓸 때 · 수수료 없음</p>
        </div>
      </div>
      <dl className={styles.facts}>
        <div>
          <dt>판매하면 받는 골드</dt>
          <dd data-figure="">{value((r) => r.saleGold)}</dd>
        </div>
        <div>
          <dt>판매 수수료 5%(1골드 이하 면제)</dt>
          <dd data-figure="">{value((r) => r.fee)}</dd>
        </div>
        <div>
          <dt>1인 분배금 (판매 손익 분기)</dt>
          <dd data-figure="">{value((r) => r.breakEvenShare)}</dd>
        </div>
      </dl>
    </section>
  );
}

function Strategies({ result }: { result: AuctionResult | null }) {
  const { copied, copy } = useCopy();
  const rows = result?.strategies ?? null;
  const ids = Object.keys(STRATEGY_COPY) as StrategyId[];
  return (
    <section className={styles.strategies} aria-labelledby="auction-bids">
      <div className={styles.tableHead}>
        <h2 id="auction-bids">입찰가</h2>
        <p className={quote.caption}>입찰가를 누르면 복사돼요</p>
      </div>
      {/* Drawn once whole (data-fp-whole): the columns size from every row, so a row that came
          later moved the number cells already drawn (A7, user-checklist:119 /tools/auction @1280). */}
      <div className={styles.tableBox} data-fp-whole="">
      <table className={styles.table}>
        <thead>
          <tr>
            <th scope="col">전략</th>
            <th scope="col" className={styles.num}>
              입찰가
            </th>
            <th scope="col" className={styles.num}>
              <span className={styles.thTip}>
                판매 시 손익
                <FormulaTip
                  label="판매 시 손익"
                  formula="판매 손익 분기 − 입찰가. 팔았을 때 똑같이 나눈 몫보다 더 남는 골드예요."
                />
              </span>
            </th>
          </tr>
        </thead>
        <tbody>
          {ids.map((id) => {
            const row = rows?.find((r) => r.id === id) ?? null;
            const text = STRATEGY_COPY[id];
            const done = copied?.id === id;
            // The row that holds each column's ten digit sizers (SIZE_BIDS); the others keep the 9s one.
            const first = id === ids[0];
            return (
              <tr
                key={id}
                data-kind={id === "useMyself" ? "use" : "sale"}
                data-pick={(row && id === "breakEven") || undefined}
              >
                <th scope="row">
                  <span className={styles.strategyName}>
                    {text.name}
                    {/* Kept in place before a result (hidden), so the name column does not widen when it comes (#2354). */}
                    {id === "breakEven" && (
                      <span className={styles.badge} data-hidden={row ? undefined : ""} aria-hidden={row ? undefined : true}>
                        추천
                      </span>
                    )}
                    <FormulaTip label={text.name} formula={text.formula} />
                  </span>
                  <span className={styles.strategyNote}>{text.note}</span>
                </th>
                <td className={styles.num}>
                  {/* Each number sits on a hidden 8-digit sizer (SIZE), and before a result the button's box
                      and the 1인 line are held: the row and the columns keep their size (#2354). */}
                  <span className={styles.stack}>
                    {(first ? SIZE_BIDS : [SIZE_BID]).map((size) => (
                      <span key={size} className={`${styles.copy} ${styles.copyEmpty}`} data-hidden="" aria-hidden="true">
                        <span className={`${styles.bid} ${styles.anchor}`}>{size}</span>
                        <Copy size={14} aria-hidden="true" />
                      </span>
                    ))}
                    {row ? (
                      <button
                        type="button"
                        className={`${styles.copy} hit-44`}
                        onClick={() => copy(id, row.bid)}
                        aria-label={`${text.name} 입찰가 ${formatGold(row.bid)} 복사`}
                      >
                        <span className={`${styles.bid} ${styles.anchor}`} data-figure="">
                          {formatGold(row.bid)}
                        </span>
                        {done && copied.ok ? (
                          <TickCircle size={14} aria-hidden="true" />
                        ) : (
                          <Copy size={14} aria-hidden="true" />
                        )}
                      </button>
                    ) : (
                      <span className={`${styles.copy} ${styles.copyEmpty}`}>
                        <span className={`${styles.bid} ${styles.anchor}`}>—</span>
                        <Copy size={14} aria-hidden="true" />
                      </span>
                    )}
                  </span>
                  <span className={styles.stack}>
                    {(first ? SIZE_SHARES : [SIZE_SHARE]).map((size) => (
                      <span key={size} className={`${styles.share} ${styles.anchor}`} data-hidden="" aria-hidden="true">
                        {size}
                      </span>
                    ))}
                    <span className={`${styles.share} ${styles.anchor}`} aria-hidden={row ? undefined : true}>
                      {row ? `1인 ${formatGold(row.share)}` : "\u00a0"}
                    </span>
                  </span>
                </td>
                {/* data-sign is there before a result too (empty): the cell is bold from the first frame, so
                    its width does not change when the numbers come (#2354). */}
                <td
                  className={styles.num}
                  data-sign={row ? Math.sign(row.saleProfit) : ""}
                >
                  <span className={styles.stack}>
                    {id === "useMyself"
                      ? SIZE_LOSSES.map((size) => (
                          <span key={size} className={styles.anchor} data-hidden="" aria-hidden="true">
                            {size}
                            <span className={`${styles.loss} ${styles.anchor}`}> 손해</span>
                          </span>
                        ))
                      : (first ? SIZE_PROFITS : [SIZE_PROFIT]).map((size) => (
                          <span key={size} className={styles.anchor} data-hidden="" aria-hidden="true">
                            {size}
                          </span>
                        ))}
                    <span className={styles.anchor}>
                      {row ? formatSigned(row.saleProfit) : "—"}
                      {row && row.saleProfit < 0 && <span className={`${styles.loss} ${styles.anchor}`}> 손해</span>}
                    </span>
                  </span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <FpEnd />
      </div>
      <p className={styles.copyStatus} role="status" aria-live="polite">
        {copied
          ? copied.ok
            ? `${STRATEGY_COPY[copied.id].name} 입찰가를 복사했어요.`
            : "복사하지 못했어요. 값을 직접 선택해 복사해 주세요."
          : ""}
      </p>
      {/* One line on the page, the rest folded (#1112): nothing removed. */}
      <p className={quote.caption}>
        경매에 쓴 골드는 수수료 5%를 뗀 뒤, 낙찰자를 뺀{" "}
        {result ? `나머지 ${result.party - 1}명에게` : "나머지 인원에게"} 고르게
        돌아가요.
      </p>
      <MoreDetail className={quote.caption}>
        낙찰액 전체에서 5%를 떼고 나눠요. 표의
        &lsquo;1인&rsquo;은 그 값에 낙찰됐을 때 다른 한 사람이 받는 골드예요.
      </MoreDetail>
    </section>
  );
}

function Basis() {
  return (
    <details className={styles.basis}>
      <summary>계산 기준</summary>
      <ul>
        <li>
          거래소 판매 수수료는 5%이고(1골드 이하 면제), 1골드 미만은 올려서 계산해요.
        </li>
        <li>
          낙찰 골드는 낙찰자에게 돌아가지 않고 나머지 인원이 나눠요. 손익
          분기는 낙찰자에게 남는 골드와 다른 한 사람의 몫이 같아지는
          입찰가예요.
        </li>
        <li>
          분배금은 낙찰액 전체에서 5%를 떼고 나눠요(2025년 7월 23일 업데이트
          공지부터). 금액과 상관없이 모든 낙찰에 똑같이 적용돼요.
        </li>
        <li>
          선점·이득 단계는 다음 입찰이 10% 이상 높아야 한다는 기준으로
          계산해요. <strong>추정</strong>: 경매에서 실제로 쓰이는 입찰 단위이지만
          공식 안내 문구는 아직 확인하지 못했어요.
        </li>
        <li>
          판매 손익 분기 = 가격 × 0.95 × (인원 − 1) ÷ (인원 − 0.05), 직접 사용 =
          가격 × (인원 − 1) ÷ (인원 − 0.05)이에요. 앞의 0.95는 거래소 판매
          수수료, 나누는 수의 0.05는 분배 수수료예요. 선점은 판매 손익 분기 ÷
          1.1, 이득 75%·50%·25%는 각각 ÷ 1.075·1.05·1.025예요.
        </li>
        <li>
          경매 입찰가는 그 아이템의 최근 7일 평균 낙찰가의 1,000%까지만 넣을 수
          있어요(상한은 적어도 30,000골드, 엔드 콘텐츠 명예 보상은 상한 없음).
          계산한 값이 그보다 높으면 상한까지만 입찰할 수 있어요.
        </li>
        <li>입찰가와 분배금은 골드 단위로 내려서 보여 줘요.</li>
        <li>
          계산은 브라우저에서만 해요. 입력한 가격은 서버로 보내지 않아요.
        </li>
      </ul>
    </details>
  );
}

/** The line under the form when there is no result: what to enter (#2354, #2565). */
const HINTS = {
  price: "가격을 넣으면 인원에 맞는 입찰가를 계산해요.",
  party: `인원을 ${MIN_PARTY}~${MAX_PARTY}명으로 고치면 계산해요.`,
} as const;

/**
 * A field's message line, in the page from the start (#2565): one grid cell holds every message the field can show,
 * hidden, and the live line over them. A message coming, changing or going moves nothing below (it used to come in
 * as a new line and push the 파티 인원 group down 31px). The live line is always there, so it is read when it fills.
 */
function ErrorLine({ id, messages, error }: { id: string; messages: readonly string[]; error: string | null }) {
  return (
    <div className={styles.errorSlot}>
      {messages.map((message) => (
        <span key={message} className={`${quote.inputError} ${styles.errorSizer}`} aria-hidden="true">
          {message}
        </span>
      ))}
      <p id={id} className={quote.inputError} role="alert">
        {error}
      </p>
    </div>
  );
}

function AuctionContent({
  initialPrice,
  initialParty,
}: {
  initialPrice: string;
  initialParty: number;
}) {
  const priceId = useId();
  const partyId = useId();
  const [priceText, setPriceText] = useState(initialPrice);
  const [party, setParty] = useState(initialParty);
  const [customText, setCustomText] = useState(
    PARTY_PRESETS.some((p) => p.size === initialParty)
      ? ""
      : String(initialParty),
  );

  const pError = priceError(priceText);
  const price = parseGold(priceText);
  const cParty = customText ? Number(customText) : null;
  const cError = cParty === null ? null : partyError(cParty);
  const result =
    price !== null && !pError && !cError
      ? calculateAuction(price, party)
      : null;
  const output = useRef<HTMLDivElement>(null);
  useSettleFade(result ? `${result.price}:${result.party}` : "", output);

  // Keep the URL shareable without a server round trip.
  useEffect(() => {
    const params = new URLSearchParams();
    if (price !== null && !pError) params.set("price", String(price));
    params.set("party", String(party));
    window.history.replaceState(null, "", `?${params}`);
  }, [price, pError, party]);

  return (
    <div className={quote.page}>
      <a className={quote.skip} href="#auction-main">
        본문으로 건너뛰기
      </a>
      <SiteHeader />
      <main id="auction-main">
        <section className={quote.hero} aria-labelledby="auction-heading">
          {/* A still icon: the calculation is instant, so nothing here
              should read as loading. */}
          <p className={quote.heroKicker}>레이드 계산</p>
          <h1 id="auction-heading">경매 입찰가</h1>
          <p className={quote.heroCopy}>
            아이템 가격과 파티 인원으로 손해 없는 입찰가를 바로.
          </p>
          <span className={styles.heroIcon} aria-hidden="true">
            <Judge size={18} />
          </span>
          <Link href="/" className={quote.back}>
            <ArrowLeft size={14} aria-hidden="true" /> 홈으로
          </Link>
          <HubTabs hub="raid" />
        </section>

        <div className={quote.band}>
          <div className={styles.columns}>
            <form
              className={styles.inputs}
              onSubmit={(event) => event.preventDefault()}
              noValidate
            >
              <h2 className={styles.inputsTitle}>조건</h2>
              <div className={quote.field}>
                <label htmlFor={priceId}>
                  <span>아이템 가격 (거래소 최저가)</span>
                </label>
                <div className={styles.goldInput}>
                  <input
                    id={priceId}
                    value={priceText}
                    onChange={(event) => setPriceText(event.target.value)}
                    inputMode="numeric"
                    autoComplete="off"
                    placeholder="0"
                    maxLength={16}
                    aria-invalid={!!pError}
                    aria-describedby={pError ? `${priceId}-error` : undefined}
                  />
                  <em aria-hidden="true">G</em>
                </div>
                <ErrorLine id={`${priceId}-error`} messages={Object.values(PRICE_MESSAGES)} error={pError} />
              </div>

              <fieldset className={styles.party}>
                <legend>파티 인원</legend>
                <SegmentedControl
                  className={styles.partySegment}
                  aria-label="파티 인원"
                  // A typed size equal to a preset lights that preset too;
                  // an invalid or other typed size lights none.
                  value={!cError && PARTY_PRESETS.some((p) => p.size === party) ? party : null}
                  onValueChange={(value) => {
                    setCustomText("");
                    setParty(value as number);
                  }}
                >
                  {PARTY_PRESETS.map((preset) => (
                    <SegmentedItem
                      key={preset.size}
                      // 12px sides: four items fit the 254px side column on one
                      // row (263px at 16px), so the row is never re-measured
                      // into a stack after the font loads (A6, 1280 CLS 0.0094).
                      className="px-3"
                      value={preset.size}
                      title={"hint" in preset ? preset.hint : undefined}
                    >
                      {preset.label}
                    </SegmentedItem>
                  ))}
                </SegmentedControl>
                <p className={styles.partyHint}>
                  30인은 필드 보스·카오스게이트 기준이에요.
                </p>
                <div className={quote.field}>
                  <label htmlFor={partyId}>
                    <span>
                      직접 입력 ({MIN_PARTY}~{MAX_PARTY}명)
                    </span>
                  </label>
                  <input
                    id={partyId}
                    className={styles.partyInput}
                    inputMode="numeric"
                    autoComplete="off"
                    maxLength={3}
                    placeholder="예: 6"
                    value={customText}
                    onChange={(event) => {
                      const text = event.target.value;
                      setCustomText(text);
                      const next = Number(text);
                      if (text && !partyError(next)) setParty(next);
                    }}
                    aria-invalid={!!cError}
                    aria-describedby={cError ? `${partyId}-error` : undefined}
                  />
                  <ErrorLine id={`${partyId}-error`} messages={[PARTY_MESSAGE]} error={cError} />
                </div>
              </fieldset>
              {/* Kept (hidden) once a result shows, so the result below does not move up (#2354), and while the
                  price has a message (that message says what to fix; #2565: taking the line out moved the result).
                  Both its texts are hidden sizers in its cell: where they wrap to different line counts, switching
                  between them moves nothing below either. */}
              <div className={styles.errorSlot}>
                {Object.values(HINTS).map((hint) => (
                  <span key={hint} className={`${styles.empty} ${styles.errorSizer}`} aria-hidden="true">
                    {hint}
                  </span>
                ))}
                <p
                  className={styles.empty}
                  data-hidden={result || pError ? "" : undefined}
                  aria-hidden={result || pError ? true : undefined}
                >
                  {cError && price !== null && !pError ? HINTS.party : HINTS.price}
                </p>
              </div>
            </form>

            <div className={styles.output} ref={output}>
              <BidPick result={result} />
              <Summary result={result} />
              <Strategies result={result} />
              <Basis />
            </div>
          </div>
        </div>
      </main>
      <footer className={quote.footer}>
        LOAKraken · 브라우저 안에서만 계산
      </footer>
    </div>
  );
}

export function AuctionBidTool(props: {
  initialPrice: string;
  initialParty: number;
}) {
  // The formula tooltips of the summary and the strategy table share one group.
  return (
    <TooltipProvider>
      <AuctionContent {...props} />
    </TooltipProvider>
  );
}
