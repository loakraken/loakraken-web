import assert from "node:assert/strict";
import test from "node:test";
import type { BackendResult } from "../lib/api/backend";
import { POPULAR_ROWS, shapeOf } from "../lib/home/popular-shape";
import { forgetShapes, shapeToHold, type ShapeKey } from "../lib/home/popular-shape-memory";

// #2593: the home remembers each popular list's shape (count and status only) and a card that waits holds it.
type Answer = Parameters<typeof shapeToHold>[1];
const list = (rows: number, sampleStatus = "READY"): Answer => ({
  ok: true,
  envelope: { data: { sampleStatus, items: Array.from({ length: rows }, (_, i) => ({ rank: i + 1, characterName: `이름${i}` })) } },
});
const missed: Answer = { ok: false, error: { code: "LOST_ARK_API_TIMEOUT", status: 504 } } as BackendResult<never>;

test("an answer's shape is drawn the way the cards draw it", () => {
  assert.deepEqual(shapeOf({ sampleStatus: "READY", items: [1, 2, 3, 4] }), { status: "LIST", rows: 4 });
  assert.deepEqual(shapeOf({ sampleStatus: "COLLECTING", items: [1, 2] }), { status: "COLLECTING" });
  assert.deepEqual(shapeOf({ sampleStatus: "READY", items: [] }), { status: "COLLECTING" }, "no rows: the still-counting line");
  assert.deepEqual(shapeOf({ items: Array(25).fill(0) }), { status: "LIST", rows: POPULAR_ROWS }, "never more than a full list");
});

test("nothing known yet: the card holds a full list (null)", () => {
  forgetShapes();
  assert.equal(shapeToHold("popular", missed), null);
  assert.equal(shapeToHold("popular-guilds:7d", missed), null);
});

test("a list that came is remembered and the card needs nothing; a miss then holds that shape", () => {
  forgetShapes();
  assert.equal(shapeToHold("popular", list(4)), null, "the list is in hand");
  assert.deepEqual(shapeToHold("popular", missed), { status: "LIST", rows: 4 });
  assert.deepEqual(shapeToHold("popular", missed), { status: "LIST", rows: 4 }, "a miss leaves it as it was");
  assert.equal(shapeToHold("popular", list(0, "COLLECTING")), null);
  assert.deepEqual(shapeToHold("popular", missed), { status: "COLLECTING" }, "the newest answer wins");
});

test("each list and period has its own shape", () => {
  forgetShapes();
  shapeToHold("popular", list(10));
  shapeToHold("popular-guilds:24h", list(3));
  shapeToHold("popular-guilds:7d", list(0, "COLLECTING"));
  assert.deepEqual(shapeToHold("popular", missed), { status: "LIST", rows: 10 });
  assert.deepEqual(shapeToHold("popular-guilds:24h", missed), { status: "LIST", rows: 3 });
  assert.deepEqual(shapeToHold("popular-guilds:7d", missed), { status: "COLLECTING" });
});

test("a key outside the fixed set is never kept (the memory cannot grow from the address)", () => {
  forgetShapes();
  for (const key of ["popular-guilds:30d", "popular-guilds:7d&x=1", "popular:7d", "x".repeat(500)])
    assert.equal(shapeToHold(key as ShapeKey, list(4)), null);
  for (const key of ["popular-guilds:30d", "popular-guilds:7d&x=1", "popular:7d", "x".repeat(500)])
    assert.equal(shapeToHold(key as ShapeKey, missed), null, key.slice(0, 30));
});

test("a failed or broken answer is never kept as a shape", () => {
  forgetShapes();
  shapeToHold("popular", list(4));
  for (const failed of [
    { ok: false, error: { code: "LOST_ARK_API_ERROR", status: 502 } },
    { ok: false, error: { code: "INVALID_RESPONSE", status: 502 } },
  ] as Answer[])
    assert.deepEqual(shapeToHold("popular", failed), { status: "LIST", rows: 4 }, "a failure leaves the shape");
  for (const broken of [{ data: { items: null } }, { data: {} }, {}] as unknown[])
    assert.equal(shapeToHold("popular", { ok: true, envelope: broken } as Answer), null, "an answer in hand needs no shape");
  assert.deepEqual(shapeToHold("popular", missed), { status: "LIST", rows: 4 }, "a broken answer was not kept");
});

test("a shape holds a count and a status only: nothing of the rows", () => {
  forgetShapes();
  shapeToHold("popular", list(4));
  const held = shapeToHold("popular", missed);
  assert.deepEqual(Object.keys(held ?? {}).sort(), ["rows", "status"]);
  assert.ok(!JSON.stringify(held).includes("이름"));
});
