import assert from "node:assert/strict";
import test from "node:test";
import { tabOfAddress } from "../lib/character/tab-address";

const at = (path: string) => new URL(path, "http://localhost");

test("tabOfAddress: no tab (or an empty one) opens 전투, the page's default", () => {
  assert.equal(tabOfAddress(at("/character/%EC%83%81%EC%84%B8")), "combat");
  assert.equal(
    tabOfAddress(at("/character/%EC%83%81%EC%84%B8?tab=")),
    "combat",
  );
});

test("tabOfAddress: the address's own tab, beside other parameters", () => {
  assert.equal(
    tabOfAddress(at("/character/%EC%83%81%EC%84%B8?tab=siblings")),
    "siblings",
  );
  assert.equal(
    tabOfAddress(
      at("/character/%EC%83%81%EC%84%B8?sort=level&tab=collectibles"),
    ),
    "collectibles",
  );
});
