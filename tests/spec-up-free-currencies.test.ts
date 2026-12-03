import { test } from "node:test";
import assert from "node:assert/strict";
import { FREE_CURRENCIES, freeCodec, freeEcho, freeNames, freeParam, knownFree, parseFree, saveFree, savedFreeValue } from "../lib/spec-up/free-currencies";
import { requestSpecUp, requestSpecUpDetail, requestSpecUpGoal, requestSpecUpPath } from "../lib/spec-up/upstream";

// Row 8 '재화 가치' (api #1162 freeCurrencies): the web sends only the eight groups it knows, in the api's order,
// comma-joined, and nothing at all when none is chosen (the answer is then the same as before the feature).

test("eight groups in the api's order; no gold, no silver", () => {
  assert.deepEqual(
    FREE_CURRENCIES.map((c) => c.id),
    ["SHARD", "LAVA_BREATH", "GLACIER_BREATH", "BOOK", "FUSION", "DESTRUCTION", "GUARDIAN", "LEAPSTONE"],
  );
  assert.ok(!FREE_CURRENCIES.some((c) => c.id === ("GOLD" as string) || c.id === ("SILVER" as string)));
});

test("request value: known groups, api order, comma without spaces; none = no param", () => {
  assert.equal(freeParam(["LEAPSTONE", "SHARD", "BOOK"]), "SHARD,BOOK,LEAPSTONE");
  assert.equal(freeParam(["BOOK", "BOOK"]), "BOOK");
  assert.equal(freeParam([]), null);
  assert.equal(freeParam(["GOLD", "SILVER", "NEW_THING"]), null);
});

test("an address value: unknown, duplicate and empty entries dropped, order made canonical", () => {
  assert.deepEqual(parseFree("GUARDIAN,shard,SHARD,,FUTURE,SHARD"), ["SHARD", "GUARDIAN"]);
  assert.deepEqual(parseFree(null), []);
  assert.deepEqual(parseFree(""), []);
  assert.equal(freeCodec.format(freeCodec.parse("DESTRUCTION,FUSION") ?? []), "FUSION,DESTRUCTION");
  assert.equal(freeCodec.format([]), "");
});

test("the list's echo is an open list: an unknown or non-string entry is ignored, never an error", () => {
  assert.deepEqual(freeEcho(["BOOK", "A_NEW_GROUP", 7, null, "SHARD"]), ["SHARD", "BOOK"]);
  assert.deepEqual(freeEcho(undefined), []);
  assert.deepEqual(freeEcho("SHARD"), []);
  assert.deepEqual(knownFree(new Set(["LAVA_BREATH", "GLACIER_BREATH"])), ["LAVA_BREATH", "GLACIER_BREATH"]);
});

// 저장한 선택 (row 8, presets): a value kept in this browser is read as the address is, since another build (or a hand
// edit) may have left anything there; nothing saved stays apart from a saved empty choice.
test("the saved choice: nothing saved, a saved empty choice, and junk read the address's way", () => {
  assert.equal(savedFreeValue(null), null);
  assert.equal(savedFreeValue(""), "");
  assert.equal(savedFreeValue("LEAPSTONE,SHARD,SHARD"), "SHARD,LEAPSTONE");
  assert.equal(savedFreeValue("GOLD,junk"), "");
});

test("saving where storage cannot be used says so (false), never throws", () => {
  const had = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    get() {
      throw new Error("blocked");
    },
  });
  try {
    assert.equal(saveFree(["SHARD"]), false);
  } finally {
    if (had) Object.defineProperty(globalThis, "localStorage", had);
    else delete (globalThis as { localStorage?: unknown }).localStorage;
  }
});

test("the names read out when the list re-sorts: in order, with the particle the last name takes", () => {
  assert.equal(freeNames(["BOOK"]), "재련 책을");
  assert.equal(freeNames(["FUSION", "SHARD"]), "운명의 파편, 융화 재료를");
  assert.equal(freeNames(["LEAPSTONE", "GUARDIAN", "NEW_THING"]), "수호석, 돌파석을");
  assert.equal(freeNames([]), "");
});

// The server routes pass the browser's value on through these four (#2033): whatever a crafted request sends, the
// backend gets only known groups, once each, in the api's order, and no param at all for nothing known.
test("the routes clean the value before the backend: empty, junk, lowercase, duplicates and order", async () => {
  const seen: (string | null)[] = [];
  const fetcher = (async (input: RequestInfo | URL) => {
    seen.push(new URL(String(input)).searchParams.get("freeCurrencies"));
    return new Response("{}", { status: 200, headers: { "content-type": "application/json" } });
  }) as typeof fetch;
  const origin = "http://api.test";
  const values = ["", ",,", "junk", "shard", "BOOK,BOOK", "LEAPSTONE,SHARD,GOLD", null];
  const expected = [null, null, null, null, "BOOK", "SHARD,LEAPSTONE", null];
  const calls: [string, (v: string | null) => Promise<unknown>][] = [
    ["list", (v) => requestSpecUp("스펙캐시", "DELTA", origin, { fetcher }, null, v)],
    ["path", (v) => requestSpecUpPath("스펙캐시", "DELTA", origin, { fetcher }, v)],
    ["goal", (v) => requestSpecUpGoal("스펙캐시", "3100", origin, { fetcher }, v)],
    ["detail", (v) => requestSpecUpDetail("스펙캐시", "GEM_LEVEL:3:8", origin, { fetcher }, null, v)],
  ];
  for (const [name, call] of calls) {
    seen.length = 0;
    for (const value of values) await call(value);
    assert.deepEqual(seen, expected, name);
  }
});
