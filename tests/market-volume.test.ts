import assert from "node:assert/strict";
import test from "node:test";
import { ITEM_PRICES_MAX, SORTS, parseItemPricesRequest, rowDayText, volumeDay, volumeShort } from "../lib/market/board";
import { isItemPricesEnvelope } from "../lib/market/validate";

// Wave C #22 (PM 총괄 12-02): 거래량 순, the row's '전일 평균 · 거래량' line, 전일 거래량's day, 즐겨찾기만's batch.

test("거래량 순 is a board sort", () => {
  assert.deepEqual(SORTS.at(-1), { id: "volume", label: "거래량 순" });
});

test("the row's volume: 9,876 · 1.2만 · 3.4억, never rounded up, none → null (never 0)", () => {
  assert.equal(volumeShort(9876), "9,876");
  assert.equal(volumeShort(12_345), "1.2만");
  assert.equal(volumeShort(19_999), "1.9만");
  assert.equal(volumeShort(20_000), "2만");
  assert.equal(volumeShort(1_234_567), "123.4만");
  assert.equal(volumeShort(340_000_000), "3.4억");
  assert.equal(volumeShort(0), "0");
  assert.equal(volumeShort(null), null);
  assert.equal(volumeShort(undefined), null);
});

test("the row's second line: each part only when known", () => {
  assert.equal(rowDayText({ yesterdayAvgPrice: 190, tradesYesterday: 12_345 }), "전일 평균 190G · 거래량 1.2만");
  assert.equal(rowDayText({ yesterdayAvgPrice: 190, tradesYesterday: null }), "전일 평균 190G");
  assert.equal(rowDayText({ yesterdayAvgPrice: null, tradesYesterday: 500 }), "거래량 500");
  assert.equal(rowDayText({ yesterdayAvgPrice: null }), "");
});

test("전일 거래량's day from the api's KST date", () => {
  assert.equal(volumeDay("2026-12-01"), "12월 1일");
  assert.equal(volumeDay(null), null);
  assert.equal(volumeDay("12/01"), null);
});

test("즐겨찾기만's request: 1~50 items, item id, a board tab, tier 1~4 or none", () => {
  assert.deepEqual(parseItemPricesRequest({ items: [{ itemId: 6861012, tab: "REFINING", tier: 4 }, { itemId: 7, tab: "LIFE", tier: null }] }), {
    items: [{ itemId: 6861012, tab: "REFINING", tier: 4 }, { itemId: 7, tab: "LIFE" }],
  });
  assert.equal(parseItemPricesRequest({ items: [] }), null);
  assert.equal(parseItemPricesRequest({ items: Array.from({ length: ITEM_PRICES_MAX + 1 }, (_, i) => ({ itemId: i + 1, tab: "LIFE" })) }), null);
  assert.equal(parseItemPricesRequest({ items: [{ itemId: 0, tab: "LIFE" }] }), null);
  assert.equal(parseItemPricesRequest({ items: [{ itemId: 1_000_000_000, tab: "LIFE" }] }), null);
  assert.equal(parseItemPricesRequest({ items: [{ itemId: 1, tab: "GEMS" }] }), null);
  assert.equal(parseItemPricesRequest({ items: [{ itemId: 1, tab: "REFINING", tier: 5 }] }), null);
  assert.equal(parseItemPricesRequest(null), null);
});

test("즐겨찾기만's answer: READY with a scan time, PENDING without one; another code is refused", () => {
  const row = (status: string, observedAt: string | null) => ({
    itemId: 1, status, name: "a", icon: null, grade: null, bundleCount: 1, tradeRemainCount: null,
    currentMinPrice: 1, recentPrice: 1, yesterdayAvgPrice: 1, changeDay: 0, observedAt,
  });
  const envelope = (items: unknown[], code = "MARKET_ITEM_PRICES_SUCCESS") => ({ code, message: "ok", data: { items } });
  assert.equal(isItemPricesEnvelope(envelope([row("READY", "2026-12-02T03:00:00Z"), row("PENDING", null)])), true);
  assert.equal(isItemPricesEnvelope(envelope([row("READY", "not a time")])), false);
  assert.equal(isItemPricesEnvelope(envelope([], "MARKET_BOARD_SUCCESS")), false);
});

test("a tier only where the tab has tiers: dropped from the batch and from a stale favourite (PM-프론트 P3 on #2262)", async () => {
  const { favoritePriceItem, isTieredTab } = await import("../lib/market/board");
  const { parseFavorites } = await import("../lib/market/favorites");
  assert.equal(isTieredTab("REFINING"), true);
  assert.equal(isTieredTab("LIFE"), false);
  assert.deepEqual(favoritePriceItem({ itemId: 1, tab: "LIFE", tier: 4 }), { itemId: 1, tab: "LIFE" });
  assert.deepEqual(favoritePriceItem({ itemId: 2, tab: "REFINING", tier: 4 }), { itemId: 2, tab: "REFINING", tier: 4 });
  // The web route drops it too (a request built elsewhere): never a 400 for the whole batch.
  assert.deepEqual(parseItemPricesRequest({ items: [{ itemId: 3, tab: "FOOD", tier: 3 }, { itemId: 4, tab: "REFINING_EXTRA", tier: 4 }] }), {
    items: [{ itemId: 3, tab: "FOOD" }, { itemId: 4, tab: "REFINING_EXTRA", tier: 4 }],
  });
  const stored = JSON.stringify([{ itemId: 5, name: "a", tab: "LIFE", tier: 4, icon: null, grade: null }]);
  assert.equal(parseFavorites(stored)[0].tier, null);
});
