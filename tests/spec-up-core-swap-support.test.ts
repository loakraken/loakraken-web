// 서포터 코어 젬 교체 비용(api #1321, 스위치 SPEC_UP_SUPPORT_CORE_COST): 서포터의 코어 줄에 CORE_GEM_SWAP_EXPECTED_SUPPORT(금액 · 페온)와
// 크라켄 점수가 온다. 스위치가 켜지면 딜러의 젬 교체 줄(CORE_GEM_SWAP_EXPECTED)처럼, 점수가 낮아져도 '빌드가 바뀌어' 줄을 달지 않는다
// (바꾸는 젬의 옵션이 빠져 낮아질 수 있음, PM 총괄 12-02). 꺼지면(기본) 이 짝 전과 같다.
import assert from "node:assert/strict";
import test from "node:test";
import { buildDrop } from "../lib/spec-up/model";
import { NO_SPEC_UP_PARTS } from "../lib/spec-up/parts";

const row = (deltaKrakenScore: number | null, code: string) => ({ deltaKrakenScore, cost: { code } });
const ON = { ...NO_SPEC_UP_PARTS, supportCoreCost: true };

test("a core gem swap's drop (dealer or supporter) gets no build-switch line; any other drop does (switch on)", () => {
  assert.equal(buildDrop(row(-30.25, "CORE_GEM_SWAP_EXPECTED"), ON), false);
  assert.equal(buildDrop(row(-12.5, "CORE_GEM_SWAP_EXPECTED_SUPPORT"), ON), false);
  assert.equal(buildDrop(row(-449.83, "CORE_COST_UNCONFIRMED"), ON), true);
  assert.equal(buildDrop(row(-1, "GEM_UPGRADE"), ON), true);
  // No drop, no line.
  assert.equal(buildDrop(row(12, "GEM_UPGRADE"), ON), false);
  assert.equal(buildDrop(row(null, "GEM_UPGRADE"), ON), false);
  assert.equal(buildDrop({ deltaKrakenScore: -1, cost: null }, ON), true);
});

test("switch off: only the dealer's swap is spared, as before the pair", () => {
  for (const parts of [NO_SPEC_UP_PARTS, { avatarCost: true, avatarScore: true, supportCoreCost: false }]) {
    assert.equal(buildDrop(row(-30.25, "CORE_GEM_SWAP_EXPECTED"), parts), false);
    assert.equal(buildDrop(row(-12.5, "CORE_GEM_SWAP_EXPECTED_SUPPORT"), parts), true);
    assert.equal(buildDrop(row(-1, "GEM_UPGRADE"), parts), true);
    assert.equal(buildDrop(row(12, "CORE_GEM_SWAP_EXPECTED_SUPPORT"), parts), false);
  }
});
