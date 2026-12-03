// 스펙업 아바타 비용(api #1315, PM 총괄 12-04): 거래소 최저가로 산 줄(AVATAR_BUY, OK · 금액)은 금액 아래 '거래소 최저가 구매 기준',
// 시세를 확인하는 중(PENDING)이면 '확인 중'(숫자는 없음), 매물이 없으면(AVATAR_NO_LISTING) '매물 없음'. 다른 종류의 줄은 예전 말
// 그대로(시세 대기 · 비용 미확인), 이 빌드가 모르는 status는 어느 줄이든 '—'(api의 열린 문자열: 새 값이 줄을 깨지 않음).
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

const avatar = (status: string, code: string, amount: number | null = null) => ({ kind: "AVATAR_GRADE", cost: { status, code, amount } });
const gem = (status: string, code: string, amount: number | null = null) => ({ kind: "GEM_LEVEL", cost: { status, code, amount } });

test("an avatar bought at the cheapest listing says so under its gold", () => {
  assert.equal(avatarBuyLine(avatar("OK", "AVATAR_BUY", 31)), AVATAR_BUY_LINE);
  assert.equal(AVATAR_BUY_LINE, "거래소 최저가 구매 기준");
  // Only an avatar row, only that code, only with an amount.
  assert.equal(avatarBuyLine(gem("OK", "AVATAR_BUY", 31)), null);
  assert.equal(avatarBuyLine(avatar("OK", "AVATAR_COST_UNCONFIRMED", 31)), null);
  assert.equal(avatarBuyLine(avatar("OK", "AVATAR_BUY", null)), null);
  assert.equal(avatarBuyLine(avatar("PENDING", "AVATAR_BUY", null)), null);
});

test("an avatar row with no figure: 확인 중 while pending (never a number), 매물 없음 with no listing", () => {
  assert.equal(costWords(avatar("PENDING", "PRICE_PENDING")), "확인 중");
  assert.equal(costWords(avatar("UNKNOWN", "AVATAR_NO_LISTING")), "매물 없음");
  assert.equal(costWords(avatar("UNKNOWN", "AVATAR_COST_UNCONFIRMED")), "비용 미확인");
  assert.doesNotMatch(costWords(avatar("PENDING", "PRICE_PENDING")), /\d/);
});

test("other rows keep their words; a status this build does not know reads '—' on any row", () => {
  assert.equal(costWords(gem("PENDING", "PRICE_PENDING")), "시세 대기");
  assert.equal(costWords(gem("UNKNOWN", "SOMETHING")), "비용 미확인");
  assert.equal(costWords(gem("UNKNOWN", "AVATAR_NO_LISTING")), "비용 미확인");
  for (const status of ["RETIRED", "", "ok"]) {
    assert.equal(costWords(gem(status, "X")), "—", status);
    assert.equal(costWords(avatar(status, "AVATAR_BUY")), "—", status);
  }
});

test("크라켄 점수 정렬 (api #1319): a scored avatar row ranks; one without a score is a tail row, with a line only for the mismatch", () => {
  const row = (fields: Partial<Candidate>) =>
    ({ id: "x", kind: "AVATAR_GRADE", status: "OK", deltaKrakenScore: null, krakenScorePer100kGold: null, ...fields }) as Candidate;
  const scored = row({ id: "AVATAR_GRADE:WEAPON:HERO", deltaKrakenScore: 4.2, krakenScorePer100kGold: 13.5 });
  const plain = row({ id: "AVATAR_GRADE:WEAPON:LEGENDARY" });
  const mismatch = row({ id: "AVATAR_GRADE:BOTTOM:HERO", krakenScoreReasonCode: "KRAKEN_SCORE_AVATAR_MISMATCH", krakenScoreReason: "x" });
  const unknown = row({ id: "AVATAR_GRADE:BOTTOM:LEGENDARY", krakenScoreReasonCode: "KRAKEN_SCORE_SOMETHING_NEW", krakenScoreReason: "y" });
  const { ok, folded } = splitKrakenCandidates([scored, plain, mismatch, unknown]);
  // Every one in the table, none folded; only the scored one has a rank.
  assert.deepEqual(ok.map((c) => c.id), [scored.id, plain.id, mismatch.id, unknown.id]);
  assert.deepEqual(folded, []);
  assert.deepEqual([scored, plain, mismatch, unknown].map((c) => hasRankKey("KRAKEN", c)), [true, false, false, false]);
  // The mismatch's own short line; an unknown code (and no code) adds nothing: the plain '—' row.
  assert.equal(avatarScoreNote(mismatch), AVATAR_MISMATCH_NOTE);
  assert.equal(AVATAR_MISMATCH_NOTE, "지금 아바타 수치를 확인할 수 없어 점수를 비워 뒀어요.");
  assert.equal(avatarScoreNote(unknown), null);
  assert.equal(avatarScoreNote(plain), null);
  assert.equal(avatarScoreNote(scored), null);
  // Not on other kinds.
  assert.equal(avatarScoreNote({ ...mismatch, kind: "GEM_LEVEL" }), null);
});

test("a priced avatar row ranks under 효율 like any other row (a 1만G당 figure); 크라켄 still has none", () => {
  assert.equal(hasRankKey("EFFICIENCY", { combatPowerPer10kGold: 1000 }), true);
  assert.equal(hasRankKey("KRAKEN", { combatPowerPer10kGold: 1000, krakenScorePer100kGold: null }), false);
});
