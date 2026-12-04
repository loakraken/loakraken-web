import { test } from "node:test";
import assert from "node:assert/strict";
import { BLOODSTONE_SHOP_ID, SHOP_DATA, shopMarketNames, visibleShopData } from "../lib/tools/shop-exchange";

test("nothing removed: the very same data (the page draws as before)", () => {
  assert.equal(visibleShopData([]), SHOP_DATA);
  assert.equal(visibleShopData(["POLISH", "EVOLUTION"]), SHOP_DATA);
});

test("BLOODSTONE_SHOP: the 길드 혈석 shop, its rows and its currency are gone; the other shops stay as they are", () => {
  const data = visibleShopData(["BLOODSTONE_SHOP"]);
  assert.ok(SHOP_DATA.shops.some((shop) => shop.id === BLOODSTONE_SHOP_ID));
  assert.deepEqual(
    data.shops.map((shop) => shop.id),
    SHOP_DATA.shops.filter((shop) => shop.id !== BLOODSTONE_SHOP_ID).map((shop) => shop.id),
  );
  for (const shop of data.shops) assert.equal(shop, SHOP_DATA.shops.find((s) => s.id === shop.id));
  assert.ok(shopMarketNames(SHOP_DATA).includes("실마엘 혈석"));
  assert.ok(!shopMarketNames(data).includes("실마엘 혈석"));
});
