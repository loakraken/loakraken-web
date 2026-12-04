// 스펙업 아바타 비용(api #1315, 스위치 SPEC_UP_AVATAR_COST)과 아바타 크라켄 점수 줄(api #1319, 스위치 SPEC_UP_AVATAR_SCORE), PM 총괄 12-04.
// 켜면: 거래소 최저가로 산 줄(AVATAR_BUY, OK · 금액)은 금액 아래 '거래소 최저가 구매 기준', 시세를 확인하는 중(PENDING)이면 '확인 중'(숫자
// 없음), 매물이 없으면(AVATAR_NO_LISTING) '매물 없음', 이 빌드가 모르는 status는 어느 줄이든 '—'(api의 열린 문자열). 꺼지면(기본) 이 짝
// 전과 같은 말(시세 대기 · 비용 미확인, 아래 줄 없음).
import assert from "node:assert/strict";
import test from "node:test";
import {
  AVATAR_BUY_LINE,
  AVATAR_MISMATCH_NOTE,
  avatarBuyLine,
  avatarScoreNote,
  costWords,
  hasRankKey,
  splitKrakenCandidates,
  type Candidate,
} from "../lib/spec-up/model";
import { NO_SPEC_UP_PARTS } from "../lib/spec-up/parts";
import { specUpParts } from "../lib/tools/flags";

const avatar = (status: string, code: string, amount: number | null = null) => ({ kind: "AVATAR_GRADE", cost: { status, code, amount } });
const gem = (status: string, code: string, amount: number | null = null) => ({ kind: "GEM_LEVEL", cost: { status, code, amount } });
const ALL = { avatarCost: true, avatarScore: true, supportCoreCost: true };
const COST = { ...NO_SPEC_UP_PARTS, avatarCost: true };
const SCORE = { ...NO_SPEC_UP_PARTS, avatarScore: true };
/** The words before api #1315 (develop): 시세 대기 while pending, else 비용 미확인. */
const before = (status: string) => (status === "PENDING" ? "시세 대기" : "비용 미확인");

test("the three switches are fail-closed: on only where exactly 'on', each on its own", () => {
  assert.deepEqual(specUpParts({}), NO_SPEC_UP_PARTS);
  assert.deepEqual(specUpParts({ SPEC_UP_AVATAR_COST: " ON ", SPEC_UP_AVATAR_SCORE: "on", SPEC_UP_SUPPORT_CORE_COST: "On" }), ALL);
  assert.deepEqual(specUpParts({ SPEC_UP_AVATAR_COST: "on" }), COST);
  assert.deepEqual(specUpParts({ SPEC_UP_AVATAR_SCORE: "on" }), SCORE);
  assert.deepEqual(specUpParts({ SPEC_UP_SUPPORT_CORE_COST: "on" }), { ...NO_SPEC_UP_PARTS, supportCoreCost: true });
  for (const value of ["", "1", "true", "yes", "off", "onn"])
    for (const SITE_URL of [undefined, "https://example.test"])
      assert.deepEqual(
        specUpParts({ SPEC_UP_AVATAR_COST: value, SPEC_UP_AVATAR_SCORE: value, SPEC_UP_SUPPORT_CORE_COST: value, SITE_URL }),
        NO_SPEC_UP_PARTS,
        `${value} ${SITE_URL}`,
      );
  // The 아바타 등급 switch does not turn any of them on.
  assert.deepEqual(specUpParts({ SPEC_UP_AVATAR_GRADE: "on" }), NO_SPEC_UP_PARTS);
});

test("an avatar bought at the cheapest listing says so under its gold (switch on)", () => {
  assert.equal(avatarBuyLine(avatar("OK", "AVATAR_BUY", 31), COST), AVATAR_BUY_LINE);
  assert.equal(AVATAR_BUY_LINE, "거래소 최저가 구매 기준");
  // Only an avatar row, only that code, only with an amount.
  assert.equal(avatarBuyLine(gem("OK", "AVATAR_BUY", 31), COST), null);
  assert.equal(avatarBuyLine(avatar("OK", "AVATAR_COST_UNCONFIRMED", 31), COST), null);
  assert.equal(avatarBuyLine(avatar("OK", "AVATAR_BUY", null), COST), null);
  assert.equal(avatarBuyLine(avatar("PENDING", "AVATAR_BUY", null), COST), null);
  // Off (and with only the other switches on): no line, as before the pair.
  assert.equal(avatarBuyLine(avatar("OK", "AVATAR_BUY", 31), NO_SPEC_UP_PARTS), null);
  assert.equal(avatarBuyLine(avatar("OK", "AVATAR_BUY", 31), { ...ALL, avatarCost: false }), null);
});

test("an avatar row with no figure: 확인 중 while pending (never a number), 매물 없음 with no listing (switch on)", () => {
  assert.equal(costWords(avatar("PENDING", "PRICE_PENDING"), COST), "확인 중");
  assert.equal(costWords(avatar("UNKNOWN", "AVATAR_NO_LISTING"), COST), "매물 없음");
  assert.equal(costWords(avatar("UNKNOWN", "AVATAR_COST_UNCONFIRMED"), COST), "비용 미확인");
  assert.doesNotMatch(costWords(avatar("PENDING", "PRICE_PENDING"), COST), /\d/);
});

test("other rows keep their words; a status this build does not know reads '—' on any row (switch on)", () => {
  assert.equal(costWords(gem("PENDING", "PRICE_PENDING"), COST), "시세 대기");
  assert.equal(costWords(gem("UNKNOWN", "SOMETHING"), COST), "비용 미확인");
  assert.equal(costWords(gem("UNKNOWN", "AVATAR_NO_LISTING"), COST), "비용 미확인");
  for (const status of ["RETIRED", "", "ok"]) {
    assert.equal(costWords(gem(status, "X"), COST), "—", status);
    assert.equal(costWords(avatar(status, "AVATAR_BUY"), COST), "—", status);
  }
});

test("switch off: every cost reads as before the pair, whatever the row and status", () => {
  for (const parts of [NO_SPEC_UP_PARTS, { ...ALL, avatarCost: false }])
    for (const status of ["PENDING", "UNKNOWN", "OK", "RETIRED", "", "ok"])
      for (const code of ["PRICE_PENDING", "AVATAR_NO_LISTING", "AVATAR_BUY", "AVATAR_COST_UNCONFIRMED", "X"]) {
        assert.equal(costWords(avatar(status, code), parts), before(status), `avatar ${status} ${code}`);
        assert.equal(costWords(gem(status, code), parts), before(status), `gem ${status} ${code}`);
      }
});

test("크라켄 점수 정렬 (api #1319): a scored avatar row ranks; one without a score is a tail row, with a line only for the mismatch (switch on)", () => {
  const row = (fields: Partial<Candidate>) =>
    ({ id: "x", kind: "AVATAR_GRADE", status: "OK", deltaKrakenScore: null, krakenScorePer100kGold: null, ...fields }) as Candidate;
  const scored = row({ id: "AVATAR_GRADE:WEAPON:HERO", deltaKrakenScore: 4.2, krakenScorePer100kGold: 13.5 });
  const plain = row({ id: "AVATAR_GRADE:WEAPON:LEGENDARY" });
  const mismatch = row({ id: "AVATAR_GRADE:BOTTOM:HERO", krakenScoreReasonCode: "KRAKEN_SCORE_AVATAR_MISMATCH", krakenScoreReason: "x" });
  const unknown = row({ id: "AVATAR_GRADE:BOTTOM:LEGENDARY", krakenScoreReasonCode: "KRAKEN_SCORE_SOMETHING_NEW", krakenScoreReason: "y" });
  const { ok, folded } = splitKrakenCandidates([scored, plain, mismatch, unknown]);
  // Every one in the table, none folded; only the scored one has a rank (the same rule as before the pair).
  assert.deepEqual(ok.map((c) => c.id), [scored.id, plain.id, mismatch.id, unknown.id]);
  assert.deepEqual(folded, []);
  assert.deepEqual([scored, plain, mismatch, unknown].map((c) => hasRankKey("KRAKEN", c)), [true, false, false, false]);
  // The mismatch's own short line; an unknown code (and no code) adds nothing: the plain '—' row.
  assert.equal(avatarScoreNote(mismatch, SCORE), AVATAR_MISMATCH_NOTE);
  assert.equal(AVATAR_MISMATCH_NOTE, "지금 아바타 수치를 확인할 수 없어 점수를 비워 뒀어요.");
  assert.equal(avatarScoreNote(unknown, SCORE), null);
  assert.equal(avatarScoreNote(plain, SCORE), null);
  assert.equal(avatarScoreNote(scored, SCORE), null);
  // Not on other kinds.
  assert.equal(avatarScoreNote({ ...mismatch, kind: "GEM_LEVEL" }, SCORE), null);
  // Off (and with only the other switches on): no line, the plain '—' row as before the pair.
  assert.equal(avatarScoreNote(mismatch, NO_SPEC_UP_PARTS), null);
  assert.equal(avatarScoreNote(mismatch, { ...ALL, avatarScore: false }), null);
});

test("a priced avatar row ranks under 효율 like any other row (a 1만G당 figure); 크라켄 still has none", () => {
  assert.equal(hasRankKey("EFFICIENCY", { combatPowerPer10kGold: 1000 }), true);
  assert.equal(hasRankKey("KRAKEN", { combatPowerPer10kGold: 1000, krakenScorePer100kGold: null }), false);
});
