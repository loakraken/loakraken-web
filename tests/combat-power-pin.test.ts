import assert from "node:assert/strict";
import test from "node:test";
import { fullyComputed, pinDelta, type Simulation } from "../lib/combat-power/model";

// N36 (PM 총괄 12-02): 고정한 상태보다 = the api's after for the edits now − its after for the pinned edits, nothing
// worked out here; '—' (null) when either answer left a change out.
const sim = (after: number | null, over: Partial<Simulation> = {}): Simulation =>
  ({
    before: 4000,
    after,
    delta: after == null ? null : after - 4000,
    deltaPercent: null,
    partial: false,
    unsupportedCount: 0,
    contributions: [{ status: "OK", delta: after == null ? null : after - 4000 }],
    ...over,
  }) as unknown as Simulation;

test("고정한 상태보다: now's after − the pinned after, as the two answers give them", () => {
  assert.equal(pinDelta(sim(4123.45), true, sim(4111.11)), 12.34);
  assert.equal(pinDelta(sim(4100), true, sim(4112.34)), -12.34);
  assert.equal(pinDelta(sim(4100), true, sim(4100)), 0);
});

test("고정한 상태보다: with no edits now (초기화 keeps the pin), now is the character as it is (the pinned answer's before)", () => {
  assert.equal(pinDelta(null, false, sim(4012.5)), -12.5);
});

test("고정한 상태보다 is '—' when the two answers were worked out on different character data (a refresh between)", () => {
  const fresh = sim(4123.45, { fetchedAt: "2026-12-02T10:00:00Z" } as Partial<Simulation>);
  const old = sim(4111.11, { fetchedAt: "2026-12-02T09:00:00Z" } as Partial<Simulation>);
  assert.equal(pinDelta(fresh, true, old), null);
  assert.equal(pinDelta(fresh, true, { ...old, fetchedAt: "2026-12-02T10:00:00Z" } as Simulation), 12.34);
});

test("고정한 상태보다 with no edits is '—' unless the pinned answer is on the character data on screen", () => {
  const pinnedOld = sim(4012.5, { fetchedAt: "2026-12-02T09:00:00Z" } as Partial<Simulation>);
  assert.equal(pinDelta(null, false, pinnedOld, "2026-12-02T10:00:00Z"), null);
  assert.equal(pinDelta(null, false, pinnedOld, "2026-12-02T09:00:00Z"), -12.5);
});

test("고정한 상태보다 is '—' when an answer left a change out, is held, or is not in", () => {
  const partial = sim(4050, { partial: true });
  const held = sim(4050, { contributions: [{ status: "OK", delta: 50 }, { status: "UNSUPPORTED", delta: null }] } as Partial<Simulation>);
  assert.equal(pinDelta(sim(4100), true, partial), null);
  assert.equal(pinDelta(partial, true, sim(4100)), null);
  assert.equal(pinDelta(held, true, sim(4100)), null);
  assert.equal(pinDelta(sim(4100), true, held), null);
  assert.equal(pinDelta(null, true, sim(4100)), null);
  assert.equal(pinDelta(sim(4100), true, null), null);
  assert.equal(fullyComputed(held), false);
  assert.equal(fullyComputed(sim(4100)), true);
});
