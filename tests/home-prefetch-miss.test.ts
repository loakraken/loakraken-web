import assert from "node:assert/strict";
import test from "node:test";
import type { BackendResult } from "../lib/api/backend";
import { prefetchMiss, watchPrefetch } from "../lib/home/prefetch-miss";

// #2584: one line per missed home list, with the list, the reason and the time only; nothing for a list that arrived.
const ok: BackendResult<unknown> = { ok: true, envelope: { data: { items: [{ characterName: "이름" }] } } };
const failed = (code: string): BackendResult<unknown> => ({ ok: false, error: { code, status: 502 } });
const KEYS = ["event", "list", "ms", "reason"];

// A clock that moves by `step` ms per read, and a deadline that is or is not spent.
const clock = (step: number) => {
  let t = 1000;
  return () => (t += step);
};
const deadline = (aborted: boolean) => (aborted ? AbortSignal.abort() : new AbortController().signal);

async function lines(list: "popular" | "popular-guilds", result: BackendResult<unknown>, aborted: boolean, step = 40) {
  const written: string[] = [];
  const passed = await watchPrefetch(list, Promise.resolve(result), deadline(aborted), (line) => written.push(line), clock(step));
  assert.equal(passed, result, "the answer passes through unchanged");
  return written;
}

test("the page deadline running out writes one timeout line", async () => {
  // The backend maps the page deadline's abort to a plain error code: the deadline itself decides the reason.
  const written = await lines("popular", failed("LOST_ARK_API_ERROR"), true, 2500);
  assert.equal(written.length, 1);
  assert.deepEqual(JSON.parse(written[0]), { event: "home_prefetch_miss", list: "popular", reason: "timeout", ms: 2500 });
});

test("the request's own timeout is a timeout too", () => {
  assert.equal(prefetchMiss("popular-guilds", failed("LOST_ARK_API_TIMEOUT"), 15, false)?.reason, "timeout");
});

test("an error before the deadline writes one error line", async () => {
  const written = await lines("popular-guilds", failed("INVALID_API_RESPONSE"), false);
  assert.equal(written.length, 1);
  assert.deepEqual(JSON.parse(written[0]), { event: "home_prefetch_miss", list: "popular-guilds", reason: "error", ms: 40 });
});

test("a list that arrived writes nothing, even after the deadline", async () => {
  assert.deepEqual(await lines("popular", ok, false), []);
  assert.deepEqual(await lines("popular-guilds", ok, true), []);
});

test("the line holds the fixed fields only: no names, codes, statuses or request data", async () => {
  for (const code of ["LOST_ARK_API_ERROR", "LOST_ARK_RATE_LIMITED", "FRONTEND_API_NOT_CONFIGURED"]) {
    const [line] = await lines("popular", { ok: false, error: { code, status: 429, retryAt: 1, limit: "client" } }, false);
    const parsed = JSON.parse(line);
    assert.deepEqual(Object.keys(parsed).sort(), KEYS);
    assert.ok(!line.includes(code) && !line.includes("429"), line);
    assert.ok(Number.isInteger(parsed.ms) && parsed.ms >= 0);
  }
});
