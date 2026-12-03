// 스펙업 아바타 비용(api #1315, PM 총괄 12-04): 거래소 최저가로 산 줄(AVATAR_BUY, OK · 금액)은 금액 아래 '거래소 최저가 구매 기준',
// 시세를 확인하는 중(PENDING)이면 '확인 중'(숫자는 없음), 매물이 없으면(AVATAR_NO_LISTING) '매물 없음'. 다른 종류의 줄은 예전 말
// 그대로(시세 대기 · 비용 미확인), 이 빌드가 모르는 status는 어느 줄이든 '—'(api의 열린 문자열: 새 값이 줄을 깨지 않음).
import assert from "node:assert/strict";
import test from "node:test";
import { AVATAR_BUY_LINE, avatarBuyLine, costWords, hasRankKey } from "../lib/spec-up/model";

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

test("a priced avatar row ranks under 효율 like any other row (a 1만G당 figure); 크라켄 still has none", () => {
  assert.equal(hasRankKey("EFFICIENCY", { combatPowerPer10kGold: 1000 }), true);
  assert.equal(hasRankKey("KRAKEN", { combatPowerPer10kGold: 1000, krakenScorePer100kGold: null }), false);
});
