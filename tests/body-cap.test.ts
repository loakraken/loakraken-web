import assert from "node:assert/strict";
import test from "node:test";
import { MAX_BODY_BYTES, bodyRefused, readBoundedJson } from "../lib/api/body-cap";
import { MAX_CHANGES } from "../lib/combat-power/model";

// Wave A #12 (보안 12-02): the web's POST bodies are capped at the api's 64 KB — refused on Content-Length before the
// body is read, else counted as read and cancelled at N + 1; parsed from those bytes only.

/** A body stream that records how much was pulled and whether it was cancelled. */
function stream(bytes: Uint8Array, chunk = 4096) {
  const seen = { pulled: 0, cancelled: false };
  let at = 0;
  const body = new ReadableStream<Uint8Array>({
    pull(controller) {
      if (at >= bytes.length) return controller.close();
      const next = bytes.slice(at, at + chunk);
      at += next.length;
      seen.pulled += next.length;
      controller.enqueue(next);
    },
    cancel() {
      seen.cancelled = true;
    },
    // No pull of its own before a reader asks (the default would fill one chunk up front).
  }, { highWaterMark: 0 });
  return { body, seen };
}
const encode = (text: string) => new TextEncoder().encode(text);
/** A JSON string of exactly n bytes. */
const jsonOf = (n: number) => encode(JSON.stringify("x".repeat(n - 2)));
const post = (body: ReadableStream<Uint8Array>, length?: number) =>
  new Request("http://localhost/api/x", {
    method: "POST",
    body,
    headers: { "content-type": "application/json", ...(length !== undefined ? { "content-length": String(length) } : {}) },
    duplex: "half",
  } as RequestInit);

test("Content-Length over the cap: 413 before any of the body is read", async () => {
  const { body, seen } = stream(jsonOf(MAX_BODY_BYTES + 10));
  assert.deepEqual(await readBoundedJson(post(body, MAX_BODY_BYTES + 10)), { ok: false, status: 413 });
  assert.equal(seen.pulled, 0);
});

test("no Content-Length (chunked) over the cap: 413, read no further than the cap, then cancelled", async () => {
  const { body, seen } = stream(jsonOf(MAX_BODY_BYTES * 4));
  assert.deepEqual(await readBoundedJson(post(body)), { ok: false, status: 413 });
  assert.ok(seen.pulled <= MAX_BODY_BYTES + 4096, `pulled ${seen.pulled}`);
  assert.equal(seen.cancelled, true);
});

test("a lying Content-Length (says small, sends more): still stopped at the cap", async () => {
  const { body } = stream(jsonOf(MAX_BODY_BYTES + 100));
  assert.deepEqual(await readBoundedJson(post(body, 10)), { ok: false, status: 413 });
});

test("exactly the cap passes, and the JSON is the body's", async () => {
  const bytes = jsonOf(MAX_BODY_BYTES);
  assert.equal(bytes.length, MAX_BODY_BYTES);
  const { body } = stream(bytes);
  const read = await readBoundedJson(post(body, MAX_BODY_BYTES));
  assert.equal(read.ok, true);
  assert.equal(read.ok && (read.body as string).length, MAX_BODY_BYTES - 2);
});

test("the client aborts mid-body: a quiet close (499, no body), never a thrown 500 (PM-프론트 P3 on #2241)", async () => {
  let sent = 0;
  const body = new ReadableStream<Uint8Array>(
    {
      pull(controller) {
        if (sent++ === 0) controller.enqueue(encode('{"a":'));
        else controller.error(new DOMException("aborted", "AbortError"));
      },
    },
    { highWaterMark: 0 },
  );
  const read = await readBoundedJson(post(body));
  assert.deepEqual(read, { ok: false, status: 499 });
  const response = bodyRefused(499);
  assert.equal(response.status, 499);
  assert.equal(await response.text(), "");
});

test("not JSON: 400", async () => {
  const { body } = stream(encode("{not json"));
  assert.deepEqual(await readBoundedJson(post(body)), { ok: false, status: 400 });
});

test("the largest simulator body a page can send passes, far under the cap (보안: tell if over 16 KB)", async () => {
  // MAX_CHANGES changes of the longest kind the simulator sends (a polish line names its option).
  const change = { kind: "POLISH", equipmentIndex: 12, option: "적에게 주는 피해 증가 %", grade: "HIGH" };
  const bytes = encode(JSON.stringify({ characterName: "가".repeat(12), changes: Array.from({ length: MAX_CHANGES }, () => change) }));
  assert.ok(bytes.length < 16_384, `${bytes.length} bytes`);
  const { body } = stream(bytes);
  assert.equal((await readBoundedJson(post(body, bytes.length))).ok, true);
});
