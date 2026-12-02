// 스펙업 목록의 순위 열쇠(F1, #2231 리뷰 P1, 12-02): api SpecUpService.hasRankKey와 같은 표 — 전투력 증가(DELTA, 기본)는
// 모든 줄, 효율은 1만G당 전투력이 있는 줄, 크라켄은 10만G당 점수가 있는 줄(묶음 ①). 모르는 정렬은 모든 줄(전처럼 번호).
import assert from "node:assert/strict";
import test from "node:test";
import { hasRankKey, DEFAULT_SORT } from "../lib/spec-up/model";

const row = (per10k: number | null, per100k: number | null) => ({ combatPowerPer10kGold: per10k, krakenScorePer100kGold: per100k });
// A priced row, a cost-unknown row (no per-gold either way), a KRAKEN group ② row (Δ점수 > 0 but no per-gold).
const priced = row(0.39, 12.5);
const costUnknown = row(null, null);
const kraken2 = row(1.2, null);

test("the api's table: DELTA every row, EFFICIENCY per-10k, KRAKEN per-100k (group ①)", () => {
  const table: [string, typeof priced, boolean][] = [
    ["DELTA", priced, true],
    ["DELTA", costUnknown, true],
    ["DELTA", kraken2, true],
    ["EFFICIENCY", priced, true],
    ["EFFICIENCY", costUnknown, false],
    ["EFFICIENCY", kraken2, true],
    ["KRAKEN", priced, true],
    ["KRAKEN", costUnknown, false],
    ["KRAKEN", kraken2, false],
  ];
  for (const [sort, r, ranked] of table) assert.equal(hasRankKey(sort, r), ranked, `${sort} ${JSON.stringify(r)}`);
});

test("the default list (전투력 증가) numbers every row; an unknown or missing sort keeps the old numbering", () => {
  assert.equal(DEFAULT_SORT, "DELTA");
  assert.equal(hasRankKey(DEFAULT_SORT, costUnknown), true);
  assert.equal(hasRankKey("SOMETHING_NEW", costUnknown), true);
  assert.equal(hasRankKey(null, costUnknown), true);
  assert.equal(hasRankKey(undefined, costUnknown), true);
});
