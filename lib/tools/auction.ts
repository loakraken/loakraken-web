// Raid auction bid calculator — pure, client-only. Checked 2026-10-08 with
// 100,000G·4인 and 99,999G·8인 (계산 검증 표본, tests/verification-fixtures).
// "Use it myself" has no market fee (PM 총괄 결정 2026-10-08).
//
// Rules:
// - The winning bid is split equally among the other party members.
// - Selling on the market costs a 5% fee, rounded up (99,999 → 5,000); a sale
//   of 1 gold or less pays none. Sources (PM 총괄 2026-10-13, E36): the
//   exemption is the official game guide "거래소" (updated 2025-07-30,
//   https://lostark.game.onstove.com/GameGuide/Pages/%EA%B1%B0%EB%9E%98%EC%86%8C),
//   which states the fee without a rate. The 5% rate is official (update notice
//   2023-04-12, UI text "판매 수수료 (5%)"), and so is the per-item × quantity
//   basis (update notice 2026-01-07). The round-up has no official text yet.
// - A counter-bid must be 10% higher, so bidding break-even ÷ 1.1 leaves no
//   room for a profitable counter-bid. The official rule text was not checked, so the UI marks it "추정".
// - Every winning bid loses a 5% share fee before it is shared, whatever its
//   size: the official update notice of 2025-07-23 moved the fee from the part
//   over 100,000 to the whole winning bid; the 5% rate is from the official
//   notice of 2023-01-18 (계산 검증 12-05, PM 총괄 12-05). Each other member
//   gets 0.95 × y ÷ (n − 1), and the break-even solves S − y = 0.95 × y ÷ (n − 1):
//   y = S × (n − 1) ÷ (n − 0.05).
// - A bid is capped at 1,000% of the item's 7-day average winning price (the
//   2025-07-23 notice set 500%, the 2025-08-06 notice raised it to 1,000%, the
//   2025-08-13 notice made the cap at least 30,000 gold; end-content 명예 보상
//   has none). The tool does not know that average, so the UI only says so.
// Bids and shares round down to whole gold. Everything stays in integer
// arithmetic (×20 keeps 5% whole) so large prices never drift.

export const MARKET_FEE_PERCENT = 5;
/** Sales at or below this price pay no market fee (official guide "거래소"). */
export const MARKET_FEE_FREE_UPTO = 1;
export const MIN_PARTY = 2;
export const MAX_PARTY = 30;
/**
 * Our own bound, not a game limit (#2573): 8 digits at most, so the highest bid (about 96,800,000 for 30 players) stays
 * inside the bid table's 8-digit held boxes (#2358) and nothing moves when a bid grows. It was 1,000,000,000.
 */
export const MAX_PRICE = 99_999_999;
/** Taken from the whole winning bid before it is shared (official notice 2025-07-23). */
export const SHARE_FEE_PERCENT = 5;
/** In twentieths, the fee is whole: a bid shares 19/20 of itself (1/20 = 5%). */
const FEE_20THS = (20 * SHARE_FEE_PERCENT) / 100;

export const PARTY_PRESETS = [
  { size: 4, label: "4인" },
  { size: 8, label: "8인" },
  { size: 16, label: "16인" },
  { size: 30, label: "30인", hint: "필드 보스·카오스게이트" },
] as const;

export const DEFAULT_PARTY = 8;

export type StrategyId =
  | "preempt"
  | "keep75"
  | "keep50"
  | "keep25"
  | "breakEven"
  | "useMyself";

/** Bid = break-even × num ÷ den. Preempt is ÷1.1, keep N% is ÷(1 + 0.1·N%). */
const RATIOS: Record<Exclude<StrategyId, "useMyself">, [number, number]> = {
  preempt: [10, 11],
  keep75: [40, 43],
  keep50: [20, 21],
  keep25: [40, 41],
  breakEven: [1, 1],
};

export const STRATEGY_ORDER: StrategyId[] = [
  "preempt",
  "keep75",
  "keep50",
  "keep25",
  "breakEven",
  "useMyself",
];

export type Strategy = {
  id: StrategyId;
  bid: number;
  /** Gold each other member receives if this bid wins. */
  share: number;
  /** Sold on the market: gold left over a fair 1/n split (break-even − bid). */
  saleProfit: number;
};

export type AuctionResult = {
  price: number;
  party: number;
  fee: number;
  /** Gold received when sold on the market (price − fee). */
  saleGold: number;
  breakEven: number;
  /** Share each other member gets at break-even. */
  breakEvenShare: number;
  useMyself: number;
  strategies: Strategy[];
};

const scale = (value: number, num: number, den: number) =>
  Math.floor((value * num) / den);

export function marketFee(price: number) {
  if (price <= MARKET_FEE_FREE_UPTO) return 0;
  return Math.ceil((price * MARKET_FEE_PERCENT) / 100);
}

/** Gold each other member receives when `bid` wins: ⌊bid × 0.95 ÷ (n − 1)⌋, any bid. */
export function shareOf(bid: number, party: number) {
  return scale(bid, 20 - FEE_20THS, 20 * (party - 1));
}

/** The bid where the winner keeps exactly what each other member gets: ⌊S × (n − 1) ÷ (n − 0.05)⌋. */
function evenBid(gold: number, party: number) {
  // ×20 top and bottom: S·(n − 1)·20 ÷ (20n − 1).
  return scale(gold, 20 * (party - 1), 20 * party - FEE_20THS);
}

export function calculateAuction(price: number, party: number): AuctionResult {
  const fee = marketFee(price);
  const saleGold = price - fee;
  const breakEven = evenBid(saleGold, party);
  const useMyself = evenBid(price, party);
  const strategies = STRATEGY_ORDER.map((id): Strategy => {
    const bid =
      id === "useMyself" ? useMyself : scale(breakEven, ...RATIOS[id]);
    return {
      id,
      bid,
      share: shareOf(bid, party),
      saleProfit: breakEven - bid,
    };
  });
  return {
    price,
    party,
    fee,
    saleGold,
    breakEven,
    breakEvenShare: shareOf(breakEven, party),
    useMyself,
    strategies,
  };
}

/** Accepts "100,000", "100000G", " 1 000 " — digits only after stripping. */
export function parseGold(text: string): number | null {
  const digits = text.replace(/[\s,G골드]/gi, "");
  if (!digits) return null;
  if (!/^\d+$/.test(digits)) return Number.NaN;
  return Number(digits);
}

/** Every message the price field can show: the page holds the line at the size of the longest one (#2565). */
export const PRICE_MESSAGES = {
  notNumber: "숫자만 입력해 주세요.",
  tooLow: "1골드 이상 입력해 주세요.",
  tooHigh: "99,999,999골드 이하로 입력해 주세요.",
} as const;

/** The party field's one message. */
export const PARTY_MESSAGE = `${MIN_PARTY}~${MAX_PARTY}명 사이로 입력해 주세요.`;

export function priceError(text: string): string | null {
  const value = parseGold(text);
  if (value === null) return null;
  if (Number.isNaN(value)) return PRICE_MESSAGES.notNumber;
  if (value < 1) return PRICE_MESSAGES.tooLow;
  if (value > MAX_PRICE) return PRICE_MESSAGES.tooHigh;
  return null;
}

export function partyError(value: number): string | null {
  if (!Number.isInteger(value) || value < MIN_PARTY || value > MAX_PARTY) return PARTY_MESSAGE;
  return null;
}

/** Reads ?price=&party= so a calculation can be shared as a link. */
export function readAuctionParams(params: {
  price?: string | string[];
  party?: string | string[];
}) {
  const one = (value?: string | string[]) =>
    typeof value === "string" ? value.slice(0, 16) : "";
  const priceText = one(params.price);
  const price = parseGold(priceText);
  const party = Number(one(params.party));
  return {
    price:
      price !== null && !priceError(priceText) ? String(price) : "",
    party: partyError(party) ? DEFAULT_PARTY : party,
  };
}

export const formatGold = (value: number) =>
  `${value.toLocaleString("ko-KR")}G`;

export const formatSigned = (value: number) =>
  value > 0 ? `+${formatGold(value)}` : value < 0 ? `−${formatGold(-value)}` : "0G";
