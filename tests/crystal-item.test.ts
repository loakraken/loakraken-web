import assert from "node:assert/strict";
import test from "node:test";
import { CRYSTAL_ITEMS, MAX_COUNT, crystalItemValue, isCrystalItem, parseWhole } from "../lib/tools/crystal-item";
import { UNTRADEABLE } from "../lib/tools/loa-shop";

// 크리스탈 상품 골드 손익 (backlog row 15 PR2b). Lots and crystal prices are the 2026-11-29 look at the official shop
// page (레퍼런스 note); the market prices are made up (the 10-12 calc verification sample's 용암 508 · 빙하 455, and
// 232 for a 파편 pouch). Rate 27,300 gold per 100 blue crystals.
const value = (unitPrice: number | null | typeof UNTRADEABLE, count: number | null, crystalPrice: number | null, rate: number | null = 27300) =>
  crystalItemValue({ unitPrice, count, crystalPrice, goldPer100: rate });

test("the samples (계산 검증): item gold, crystal cost, gain and break-even", () => {
  // 용암의 숨결 [30] for 39: 15,240G against 10,647G.
  assert.deepEqual(value(508, 30, 39), { untradeable: false, gold: 15240, cost: 10647, gain: 4593, breakEven: 39076 });
  // 빙하의 숨결 [30] for 45: 13,650G against 12,285G.
  assert.deepEqual(value(455, 30, 45), { untradeable: false, gold: 13650, cost: 12285, gain: 1365, breakEven: 30333 });
  // 용암의 숨결 [45] for 59: 22,860G against 16,107G.
  assert.deepEqual(value(508, 45, 59), { untradeable: false, gold: 22860, cost: 16107, gain: 6753, breakEven: 38745 });
  // 운명의 파편 주머니(대) [35] for 44: 8,120G against 12,012G, a loss; [15] for 19: 3,480G against 5,187G.
  assert.deepEqual(value(232, 35, 44), { untradeable: false, gold: 8120, cost: 12012, gain: -3892, breakEven: 18454 });
  assert.deepEqual(value(232, 15, 19), { untradeable: false, gold: 3480, cost: 5187, gain: -1707, breakEven: 18315 });
  // At the break-even rate it is no loss; one gold above, a loss.
  assert.ok(value(508, 30, 39, 39076).gain! >= 0);
  assert.ok(value(508, 30, 39, 39077).gain! < 0);
});

test("the line rounding is the packages' (lineGold): up to whole gold, float error snapped", () => {
  assert.equal(value(1.97, 30, 1).gold, 60); // 59.1 → 60
  assert.equal(value(1.1, 100, 1).gold, 110); // 110.00000000000001 stays 110
  // A crystal cost need not be whole: 7 crystals at 27,350 is 1,914.5G (shown rounded on screen, not here).
  assert.equal(value(100, 1, 7, 27350).cost, 1914.5);
});

test("unknowns: no rate, no count, no price, no market price or an untradeable item never give a gain", () => {
  assert.deepEqual(value(508, 30, 39, null), { untradeable: false, gold: 15240, cost: null, gain: null, breakEven: 39076 });
  assert.deepEqual(value(508, null, 39), { untradeable: false, gold: null, cost: 10647, gain: null, breakEven: null });
  assert.deepEqual(value(508, 30, null), { untradeable: false, gold: 15240, cost: null, gain: null, breakEven: null });
  assert.deepEqual(value(null, 30, 39), { untradeable: false, gold: null, cost: 10647, gain: null, breakEven: null });
  assert.deepEqual(value(0, 30, 39).gold, null, "a 0 price is unknown, never 0");
  assert.deepEqual(value(UNTRADEABLE, 30, 39), { untradeable: true, gold: null, cost: null, gain: null, breakEven: null });
  assert.equal(value(508, 30, 39, 0).cost, null, "a 0 rate is no rate");
});

test("the fields take a positive whole number (commas allowed) up to the limit", () => {
  assert.equal(parseWhole("39"), 39);
  assert.equal(parseWhole("1,200"), 1200);
  assert.equal(parseWhole(" 45 "), 45);
  assert.equal(parseWhole("999,999"), 999_999);
  // Malformed commas or inner spaces are invalid, never read as another number (codex P2 on #2043: '1,5' was 15).
  for (const bad of ["", "0", "-3", "1.5", "abc", "1e3", "1,5", "12,34", "1,2345", ",300", "300,", "1 200", String(MAX_COUNT + 1)])
    assert.equal(parseWhole(bad), null, bad);
  assert.equal(parseWhole(String(MAX_COUNT)), MAX_COUNT);
});

test("the helper takes no count or crystal price of 0 or less (break-even divides by the price)", () => {
  for (const bad of [0, -39]) {
    const out = crystalItemValue({ unitPrice: 508, count: 30, crystalPrice: bad, goldPer100: 27_300 });
    assert.deepEqual(out, { untradeable: false, gold: 15_240, cost: null, gain: null, breakEven: null }, `price ${bad}`);
    assert.equal(crystalItemValue({ unitPrice: 508, count: bad, crystalPrice: 39, goldPer100: 27_300 }).gold, null, `count ${bad}`);
  }
});

test("the items are market-tradable crystal-shop goods, nothing else", () => {
  assert.deepEqual(CRYSTAL_ITEMS, ["용암의 숨결", "빙하의 숨결", "운명의 파편 주머니(소)", "운명의 파편 주머니(중)", "운명의 파편 주머니(대)"]);
  assert.equal(isCrystalItem("빙하의 숨결"), true);
  assert.equal(isCrystalItem("초급 생명의 기운 회복물약"), false);
});
