import assert from "node:assert/strict";
import test from "node:test";
import { CombatPowerQueryError, isTransient, withTimeout } from "../lib/combat-power/client";

// armor-cp-gate CI 12-02: the simulator's options must not stay lost — a stalled call ends, a no-answer / 5xx is retried.

test("isTransient: no answer, a timeout and a 5xx are retried; a 4xx (429 too) is not", () => {
  assert.equal(isTransient(new TypeError("Failed to fetch")), true);
  assert.equal(isTransient(new DOMException("timed out", "TimeoutError")), true);
  assert.equal(isTransient(new CombatPowerQueryError({ code: "LOST_ARK_API_ERROR", status: 502 })), true);
  assert.equal(isTransient(new CombatPowerQueryError({ code: "CLIENT_RATE_LIMITED", status: 429 })), false);
  assert.equal(isTransient(new CombatPowerQueryError({ code: "NOT_FOUND", status: 404 })), false);
});

test("withTimeout: aborts after the time, and with the query's own signal", async () => {
  const timed = withTimeout(undefined, 10);
  assert.equal(timed.aborted, false);
  await new Promise((resolve) => setTimeout(resolve, 30));
  assert.equal(timed.aborted, true);
  assert.equal((timed.reason as DOMException).name, "TimeoutError");

  const parent = new AbortController();
  const child = withTimeout(parent.signal, 60_000);
  parent.abort();
  assert.equal(child.aborted, true);

  const early = new AbortController();
  early.abort();
  assert.equal(withTimeout(early.signal, 60_000).aborted, true);
});
