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

// QA v0.3.19 C-5 P3-2: both answers leave out the same change (armour refine 계산하지 않음, bulk-set to +21 before the
// pin), so both afters are without it and the gap is like for like: '고정한 상태보다 ▲+34.11', not '—'.
const ARMOUR = { kind: "ARMOR_REFINE", target: "투구", from: "+18", to: "+21", status: "UNSUPPORTED", delta: null, reasonCode: "ARMOR_REFINE_UNSUPPORTED" };
const gem = (to: string, delta: number) => ({ kind: "GEM_LEVEL", target: "보석 9번", from: "6", to, status: "OK", delta, reasonCode: null });
const leftOutSim = (after: number, rows: object[]) =>
  sim(after, { partial: true, unsupportedCount: rows.filter((r) => (r as { status: string }).status !== "OK").length, contributions: rows } as unknown as Partial<Simulation>);

test("고정한 상태보다: both answers left out the very same change, so the gap of their afters stands", () => {
  const pinned = leftOutSim(4000, [ARMOUR]);
  const now = leftOutSim(4034.11, [ARMOUR, gem("7", 34.11)]);
  assert.equal(pinDelta(now, true, pinned), 34.11);
  // Order of rows does not matter, only which changes were left out.
  assert.equal(pinDelta(leftOutSim(4034.11, [gem("7", 34.11), ARMOUR]), true, pinned), 34.11);
});

test("고정한 상태보다 stays '—' when the left-out changes differ, or an answer is partial without naming one", () => {
  const pinned = leftOutSim(4000, [ARMOUR]);
  // The armour asked again at another value: a different change left out.
  assert.equal(pinDelta(leftOutSim(4034.11, [{ ...ARMOUR, to: "+22" }, gem("7", 34.11)]), true, pinned), null);
  // Only one side left it out (now has no armour edit, or the pinned one had none).
  assert.equal(pinDelta(sim(4034.11), true, pinned), null);
  assert.equal(pinDelta(leftOutSim(4034.11, [ARMOUR, gem("7", 34.11)]), true, sim(4000)), null);
  // An extra left-out change on one side.
  assert.equal(pinDelta(leftOutSim(4034.11, [ARMOUR, { ...ARMOUR, target: "상의" }, gem("7", 34.11)]), true, pinned), null);
  // With no edits now the character left nothing out: a pin that did stays '—'.
  assert.equal(pinDelta(null, false, pinned), null);
  // A held answer (all rows game-update, after null) never compares.
  assert.equal(pinDelta(leftOutSim(4034.11, [ARMOUR]), true, { ...pinned, after: null } as Simulation), null);
});

test("고정한 상태보다 stays '—' when a left-out change is an ark grid gem swap (its 'to' does not name the will efficiency)", () => {
  // Two swaps that differ only in will efficiency, both WILL_SHORT, read the same (kind, target, from, to).
  const swap = { kind: "ARK_GRID_GEM", target: "질서 해 2번 젬", from: "견고 5P", to: "견고 5P 공격력·보스 피해", status: "UNSUPPORTED", delta: null, reasonCode: "ARK_GRID_WILL_SHORT" };
  assert.equal(pinDelta(leftOutSim(4034.11, [swap, gem("7", 34.11)]), true, leftOutSim(4000, [swap])), null);
  // Only on one side: '—' as before.
  assert.equal(pinDelta(leftOutSim(4034.11, [ARMOUR, gem("7", 34.11)]), true, leftOutSim(4000, [ARMOUR, swap])), null);
  // A computed gem swap (OK with a value) does not block the gap of the armour left out on both sides.
  const counted = { ...swap, status: "OK", delta: 12.5, reasonCode: null };
  assert.equal(pinDelta(leftOutSim(4046.61, [ARMOUR, counted, gem("7", 34.11)]), true, leftOutSim(4000, [ARMOUR])), 46.61);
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
