// 스펙업 변화 값의 부호 하나(PM 총괄 · PM-프론트 #2182 P3): 오르면 '+', 내리면 '−'(U+2212), 0은 부호 없음. 음수가
// '+-'나 ASCII '-'로 나오지 않는다.
import assert from "node:assert/strict";
import test from "node:test";
import { signedPercent, signedTwo, two } from "../lib/spec-up/format";

test("signedTwo: '+' up, '−' (U+2212) down, no sign at 0, two decimals", () => {
  assert.equal(signedTwo(120.5), "+120.50");
  assert.equal(signedTwo(-449.83), "−449.83");
  assert.equal(signedTwo(-1234.5), "−1,234.50");
  assert.equal(signedTwo(0), "0.00");
  assert.equal(signedTwo(-0), "0.00");
  // Rounds to 0 as shown: no sign either way.
  assert.equal(signedTwo(-0.004), "0.00");
  assert.equal(signedTwo(0.004), "0.00");
  assert.equal(signedTwo(-0.006), "−0.01");
  for (const v of [-0.006, -1, -449.83]) {
    assert.ok(!signedTwo(v).includes("-"), `ASCII minus in ${signedTwo(v)}`);
    assert.ok(!signedTwo(v).startsWith("+"), `plus on a negative: ${signedTwo(v)}`);
  }
  assert.equal(two(5490.12 - 5286.48), "203.64");
});

test("signedPercent: the same rule with three decimals", () => {
  assert.equal(signedPercent(1.147), "+1.147%");
  assert.equal(signedPercent(-0.25), "−0.250%");
  assert.equal(signedPercent(0), "0.000%");
});
