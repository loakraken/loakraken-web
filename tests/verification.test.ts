// Regression against the calc-verification team's samples (backend repo
// src/test/resources/verification, copied to tests/verification-fixtures —
// source commits in tests/verification-fixtures/README.md).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { calculateAuction, MAX_PARTY, MIN_PARTY } from "../lib/tools/auction";

const read = (path: string) =>
  JSON.parse(readFileSync(new URL(`./verification-fixtures/${path}`, import.meta.url), "utf8"));

type Case = {
  price: number;
  party: number;
  expected: Record<string, number> & { shares: Record<string, number> };
};
// The rule now (official update notice 2025-07-23): the 분배 fee is 5% of the whole winning bid (#2414).
const sample: { status: string; cases: Case[] } = read("auction/official-share-fee-whole-bid-2026-12-05.json");

test("auction: every value of the 12-05 sample (5% of the whole bid) matches", () => {
  assert.match(sample.status, /낙찰액 전체의 5%/);
  assert.equal(sample.cases.length, 16);
  for (const c of sample.cases) {
    const where = `${c.price}/${c.party}`;
    const r = calculateAuction(c.price, c.party);
    const by = Object.fromEntries(r.strategies.map((s) => [s.id, s]));
    const actual: Record<string, number> = {
      fee: r.fee,
      saleGold: r.saleGold,
      saleBreakEven: r.breakEven,
      breakEvenShare: r.breakEvenShare,
      useMyself: r.useMyself,
      preempt: by.preempt.bid,
      keep75: by.keep75.bid,
      keep50: by.keep50.bid,
      keep25: by.keep25.bid,
    };
    const { shares, ...values } = c.expected;
    // Every value the sample gives is checked, and every value it should give is there.
    assert.deepEqual(Object.keys(values).sort(), Object.keys(actual).sort(), where);
    for (const [key, value] of Object.entries(values)) assert.equal(actual[key], value, `${where} ${key}`);
    assert.deepEqual(Object.keys(shares).sort(), Object.keys(by).sort(), `${where} shares`);
    for (const [id, share] of Object.entries(shares)) assert.equal(by[id].share, share, `${where} share ${id}`);
  }
});

test("auction: the break-even is the last bid where the winner keeps at least a share (sample rule, n = 2..30)", () => {
  // The share compared here is the exact 0.95 × y ÷ (n − 1), before rounding down (×20(n − 1), all whole numbers):
  // the rounded share can tie at y + 1 (it does in 15 of the 16 sample cases, large bids too), so it cannot tell the last
  // bid.
  for (const { price } of sample.cases)
    for (let n = MIN_PARTY; n <= MAX_PARTY; n += 1) {
      const { saleGold: s, breakEven: y } = calculateAuction(price, n);
      const scale = 20 * (n - 1);
      assert.ok((s - y) * scale >= 19 * y, `${price}/${n} keeps a share at ${y}`);
      assert.ok((s - y - 1) * scale < 19 * (y + 1), `${price}/${n} keeps less than a share at ${y + 1}`);
    }
});
