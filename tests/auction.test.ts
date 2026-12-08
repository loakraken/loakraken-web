import assert from "node:assert/strict";
import test from "node:test";
import {
  DEFAULT_PARTY,
  MAX_PARTY,
  MAX_PRICE,
  calculateAuction,
  formatSigned,
  marketFee,
  parseGold,
  partyError,
  priceError,
  readAuctionParams,
  shareOf,
} from "../lib/tools/auction";

const bids = (price: number, party: number) =>
  Object.fromEntries(
    calculateAuction(price, party).strategies.map((s) => [s.id, s.bid]),
  );

// The 분배금 fee is 5% of the whole winning bid, at any size (official update notice 2025-07-23; rate from the
// official notice 2023-01-18). Expected numbers: 계산 검증 12-05.
test("100,000G in a 4-player party: every bid shares 95% (계산 검증 12-05)", () => {
  const result = calculateAuction(100_000, 4);
  assert.equal(result.fee, 5_000);
  assert.equal(result.saleGold, 95_000);
  // ⌊95,000 × 3 ÷ 3.95⌋ (was 71,250 when bids up to 100,000 paid no 분배 fee).
  assert.equal(result.breakEven, 72_151);
  assert.equal(result.breakEvenShare, 22_847);
  assert.deepEqual(bids(100_000, 4), {
    preempt: 65_591,
    keep75: 67_117,
    keep50: 68_715,
    keep25: 70_391,
    breakEven: 72_151,
    useMyself: 75_949,
  });
  const profits = result.strategies.map((s) => s.saleProfit);
  assert.deepEqual(profits, [6_560, 5_034, 3_436, 1_760, 0, -3_798]);
});

test("99,999G in an 8-player party rounds down (계산 검증 12-05)", () => {
  const result = calculateAuction(99_999, 8);
  assert.equal(result.fee, 5_000, "the market fee rounds up");
  assert.equal(result.breakEven, 83_646, "bids round down");
  assert.equal(result.breakEvenShare, 11_351);
  assert.deepEqual(bids(99_999, 8), {
    preempt: 76_041,
    keep75: 77_810,
    keep50: 79_662,
    keep25: 81_605,
    breakEven: 83_646,
    useMyself: 88_049,
  });
});

test("the page example 100,000G · 8 and 300,000G · 8 (계산 검증 12-05)", () => {
  const example = calculateAuction(100_000, 8);
  assert.equal(example.breakEven, 83_647);
  assert.equal(example.breakEvenShare, 11_352);
  assert.equal(example.strategies[0].bid, 76_042);
  assert.equal(example.useMyself, 88_050);
  const big = calculateAuction(300_000, 8);
  assert.equal(big.breakEven, 250_943);
  assert.equal(big.breakEvenShare, 34_056);
  assert.equal(big.strategies[0].bid, 228_130);
  assert.equal(big.useMyself, 264_150);
});

test("30-player field boss party", () => {
  const result = calculateAuction(100_000, 30);
  // ⌊95,000 × 29 ÷ 29.95⌋.
  assert.equal(result.breakEven, 91_986);
  assert.equal(result.breakEvenShare, 3_013);
});

test("break-even leaves the winner a fair share", () => {
  for (const party of [2, 4, 8, 16, 30]) {
    const { saleGold, breakEven, breakEvenShare } = calculateAuction(
      1_000_000,
      party,
    );
    // Winner keeps saleGold − bid; others get 95% of the bid ÷ (n−1). Both round down, so equal within 2G.
    assert.ok(Math.abs(saleGold - breakEven - breakEvenShare) <= 2, `${party}`);
  }
});

test("bids never decrease across strategies", () => {
  for (const price of [1, 7, 99, 12_345, 987_654_321]) {
    for (const party of [2, 4, 8, 16, 30]) {
      const list = calculateAuction(price, party).strategies.map((s) => s.bid);
      for (let i = 1; i < list.length; i += 1)
        assert.ok(list[i] >= list[i - 1], `${price}/${party}`);
    }
  }
});

test("tiny and huge prices stay whole and finite", () => {
  const one = calculateAuction(1, 2);
  // 1 gold pays no market fee (official guide "거래소", E36).
  assert.equal(one.fee, 0);
  assert.equal(one.saleGold, 1);
  assert.equal(one.breakEven, 0);
  assert.equal(one.useMyself, 0);
  const big = calculateAuction(MAX_PRICE, 8);
  assert.equal(big.fee, 5_000_000);
  // ⌊94,999,999 × 7 ÷ 7.95⌋, kept whole by the ×20 arithmetic.
  assert.equal(big.breakEven, 83_647_797);
  for (const s of big.strategies) assert.ok(Number.isSafeInteger(s.bid));
  // #2573: at the highest price, for every party size, the numbers stay inside the bid table's held boxes (#2358):
  // bids and shares 8 digits at most (highest bid 96,828,045 at 30), sale profit and the use-it-yourself loss 7.
  for (let party = 2; party <= 30; party++) {
    const at = calculateAuction(MAX_PRICE, party);
    for (const s of at.strategies) {
      assert.ok(s.bid < 100_000_000 && s.share < 100_000_000, `${party}: ${s.bid} / ${s.share}`);
      assert.ok(Math.abs(s.saleProfit) < 10_000_000, `${party}: ${s.saleProfit}`);
    }
    assert.ok(Math.abs(at.breakEven - at.useMyself) < 10_000_000, `${party}: loss`);
  }
  // 1 gold or less pays no fee (official guide "거래소", E36).
  assert.equal(marketFee(1), 0);
  assert.equal(marketFee(2), 1);
  assert.equal(marketFee(20), 1);
  assert.equal(marketFee(21), 2);
});

test("price input accepts commas and rejects junk, zero, and overflow", () => {
  assert.equal(parseGold(""), null);
  assert.equal(parseGold("  "), null);
  assert.equal(parseGold("100,000"), 100_000);
  assert.equal(parseGold("1 000G"), 1_000);
  assert.ok(Number.isNaN(parseGold("12a")));
  assert.ok(Number.isNaN(parseGold("-5")));
  assert.ok(Number.isNaN(parseGold("1.5")));
  assert.equal(priceError(""), null);
  assert.equal(priceError("0"), "1골드 이상 입력해 주세요.");
  // #2573: 8 digits at most, so a bid stays inside the table's 8-digit held boxes.
  assert.equal(priceError("99,999,999"), null);
  assert.equal(priceError("100000000"), "99,999,999골드 이하로 입력해 주세요.");
  assert.equal(priceError(String(MAX_PRICE)), null);
  assert.equal(priceError(String(MAX_PRICE + 1)), "99,999,999골드 이하로 입력해 주세요.");
  assert.equal(priceError("abc"), "숫자만 입력해 주세요.");
});

test("party size is limited to 2..30 whole players", () => {
  assert.equal(partyError(2), null);
  assert.equal(partyError(MAX_PARTY), null);
  assert.ok(partyError(1));
  assert.ok(partyError(31));
  assert.ok(partyError(4.5));
  assert.ok(partyError(Number.NaN));
});

test("shared links fall back to safe defaults", () => {
  assert.deepEqual(readAuctionParams({ price: "100000", party: "4" }), {
    price: "100000",
    party: 4,
  });
  assert.deepEqual(readAuctionParams({ price: "x", party: "99" }), {
    price: "",
    party: DEFAULT_PARTY,
  });
  assert.deepEqual(readAuctionParams({ price: ["1", "2"] }), {
    price: "",
    party: DEFAULT_PARTY,
  });
});

test("signed gold uses a real minus sign", () => {
  assert.equal(formatSigned(1_234), "+1,234G");
  assert.equal(formatSigned(-3_750), "−3,750G");
  assert.equal(formatSigned(0), "0G");
});

test("the 분배 fee is 5% of the whole bid, under, at and over 100,000 alike (no 100,000 branch)", () => {
  // Shares if the bid is the price (계산 검증 12-05): ⌊bid × 0.95 ÷ (n − 1)⌋.
  assert.equal(shareOf(100_000, 4), 31_666, "exactly 100,000 pays the fee too (was 33,333)");
  assert.equal(shareOf(99_999, 8), 13_571);
  assert.equal(shareOf(100_000, 8), 13_571);
  assert.equal(shareOf(300_000, 8), 40_714);
  assert.equal(shareOf(50_000, 4), 15_833, "a bid under 100,000 pays it (was 16,666)");
  // The 2023 notice's own example bid: 150,000 now shares 142,500 in all (it shared 147,500 then).
  assert.equal(shareOf(150_000, 2), 142_500);
  // One rule on both sides of 100,000: the share grows by 95% of each gold, no step at 100,000.
  for (const party of [2, 4, 8, 16, 30])
    for (const bid of [99_999, 100_000, 100_001])
      assert.equal(shareOf(bid, party), Math.floor((bid * 19) / (20 * (party - 1))), `${bid}·${party}`);
});

test("break-even leaves the winner a fair share at any price", () => {
  for (const price of [50_000, 99_999, 100_000, 150_000, 280_000, 1_000_000, MAX_PRICE]) {
    for (const party of [2, 4, 8, 16, 30]) {
      const { saleGold, breakEven, breakEvenShare } = calculateAuction(price, party);
      // Both sides round down (the bid and the share), so up to 2G apart.
      assert.ok(Math.abs(saleGold - breakEven - breakEvenShare) <= 2, `${price}/${party}`);
    }
  }
});
