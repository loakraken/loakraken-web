import assert from "node:assert/strict";
import test from "node:test";
import { GAME_UPDATE_COPY, GAME_UPDATE_UNSUPPORTED, isGameUpdate } from "../lib/api/game-update";
import { KRAKEN_NOTE_ALL, guardedGuide, krakenUnavailableCopy, krakenUnavailableNote } from "../lib/spec-up/model";
import { bandLabel, roleLine, roleReasonOf, type Simulation } from "../lib/combat-power/model";

// 2부 raw-shape guard (api contract draft 11-28, web #1977).
test("game update: the code is known by its exact value only", () => {
  assert.equal(isGameUpdate(GAME_UPDATE_UNSUPPORTED), true);
  for (const other of [null, undefined, "", "MODEL_UNCONFIRMED", "game_update_unsupported"]) assert.equal(isGameUpdate(other), false, String(other));
});

test("game update: the spec-up sort line and note say the game update, never '효율 순' over an empty list", () => {
  assert.equal(krakenUnavailableCopy(GAME_UPDATE_UNSUPPORTED), GAME_UPDATE_COPY.specUp);
  assert.equal(krakenUnavailableNote(GAME_UPDATE_UNSUPPORTED), GAME_UPDATE_COPY.specUpNote);
  assert.doesNotMatch(krakenUnavailableNote(GAME_UPDATE_UNSUPPORTED)!, /효율 순/);
  // The bar holds the room of its longest note: the new one is among them.
  assert.ok(KRAKEN_NOTE_ALL.includes(GAME_UPDATE_COPY.specUpNote));
  // Other codes keep their lines.
  assert.match(krakenUnavailableNote("DISABLED")!, /효율 순$/);
  assert.match(krakenUnavailableCopy("SOMETHING_NEW")!, /보여 드려요\.$/);
});

test("game update: a guide is guarded when every candidate (or the sort reason) carries the code", () => {
  const c = (reasonCode: string | null) => ({ reasonCode });
  assert.equal(guardedGuide({ candidates: [c(GAME_UPDATE_UNSUPPORTED), c(GAME_UPDATE_UNSUPPORTED)] }), true);
  assert.equal(guardedGuide({ candidates: [], krakenSortUnavailableReason: GAME_UPDATE_UNSUPPORTED }), true);
  assert.equal(guardedGuide({ candidates: [c(GAME_UPDATE_UNSUPPORTED), c("MODEL_UNCONFIRMED")] }), false);
  assert.equal(guardedGuide({ candidates: [] }), false);
  assert.equal(guardedGuide({ candidates: [c(null)], krakenSortUnavailableReason: "DISABLED" }), false);
});

test("game update: the simulator line counts the changes", () => {
  assert.equal(GAME_UPDATE_COPY.simulator(2), "바꾼 2개 항목은 게임 업데이트로 바뀐 캐릭터 정보라 아직 계산하지 않아요.");
});

// 2부-day guard walk (PM 총괄 12-04): with every change held the band shows today's official value, so it is not '예상'.
test("game update: the simulator band reads 전투력 when the guard holds every change", () => {
  assert.equal(bandLabel(0, false), "전투력");
  assert.equal(bandLabel(2, false), "예상 전투력");
  assert.equal(bandLabel(2, true), "전투력");
});

// Role-blocked (PM 총괄 12-08): today's official value with its date, never '예상'; the line by reason, and a character
// whose role was not read is never called a supporter.
test("role-blocked: the band says 공식 전투력 with its date, and the line names the reason", () => {
  assert.equal(bandLabel(1, false, "12월 8일 04:23"), "공식 전투력 · 12월 8일 04:23 기준");
  assert.equal(bandLabel(1, true, "12월 8일 04:23"), "공식 전투력 · 12월 8일 04:23 기준");
  assert.equal(bandLabel(0, false, "12월 8일 04:23"), "전투력");
  assert.match(roleLine("SUPPORTER_MODEL_PENDING"), /^서포터 전투력은 아직 계산하지 않아/);
  assert.match(roleLine("ROLE_UNKNOWN"), /^딜러인지 서포터인지 읽지 못해/);
  assert.doesNotMatch(roleLine("ROLE_UNKNOWN"), /서포터 전투력/);
  assert.doesNotMatch(roleLine("A_LATER_ROLE_REASON"), /서포터/);
  for (const line of [roleLine("SUPPORTER_MODEL_PENDING"), roleLine("ROLE_UNKNOWN")]) assert.doesNotMatch(line, /예상|준비 중|확인하고/);
});

test("role-blocked: the reason is read from the rows, whichever way the api says the number", () => {
  const row = (reasonCode: string | null) => ({ kind: "GEM_LEVEL", target: "보석", from: "9", to: "8", delta: null, status: "UNSUPPORTED" as const, basis: "", reasonCode });
  const answer = (rows: ReturnType<typeof row>[], after: number | null, delta: number | null) =>
    ({ ruleVersion: "v", characterName: "a", fetchedAt: "2026-12-08T04:23:00+09:00", before: 3345.24, modelBefore: null, after, delta, deltaPercent: delta, partial: true, contributions: rows, unsupportedCount: rows.length, assumptions: [] }) as Simulation;
  assert.equal(roleReasonOf(answer([row("SUPPORTER_MODEL_PENDING")], 3345.24, 0)), "SUPPORTER_MODEL_PENDING");
  assert.equal(roleReasonOf(answer([row("ROLE_UNKNOWN")], null, null)), "ROLE_UNKNOWN");
  assert.equal(roleReasonOf(answer([row("MODEL_UNCONFIRMED")], 3345.24, 0)), null);
  assert.equal(roleReasonOf(null), null);
});