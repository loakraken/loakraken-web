import { test } from "node:test";
import assert from "node:assert/strict";
import { FREE_CURRENCIES, freeCodec, freeEcho, freeParam, knownFree, parseFree } from "../lib/spec-up/free-currencies";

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
