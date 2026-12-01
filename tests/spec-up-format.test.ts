// 스펙업 숫자의 부호 두 가지(PM 총괄 12-01, #2182 P3):
// - 변화(ΔCP, Δ점수): 오르면 '+', 내리면 '−'(U+2212), 0은 부호 없음.
// - 비율(골드당, %): 양수는 부호 없이(예전 그대로), 음수만 '−'.
// 보이는 값이 0이면 부호가 없고, '+-'나 ASCII '-'는 어디에도 나오지 않는다.
import assert from "node:assert/strict";
import test from "node:test";
import { pheonText, ratePercent, rateTwo, signedTwo, two } from "../lib/spec-up/format";

const noAsciiMinus = (text: string) => assert.ok(!/-/.test(text), `ASCII minus in ${text}`);

test("a change: '+' up, '−' (U+2212) down, no sign at 0, two decimals", () => {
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
    noAsciiMinus(signedTwo(v));
    assert.ok(!signedTwo(v).startsWith("+"), `plus on a negative: ${signedTwo(v)}`);
  }
  assert.equal(two(5490.12 - 5286.48), "203.64");
});

test("a rate: unsigned when positive (as before), '−' only when negative", () => {
  assert.equal(rateTwo(8.85), "8.85");
  assert.equal(rateTwo(1234.5), "1,234.50");
  assert.equal(rateTwo(-0.42), "−0.42");
  assert.equal(rateTwo(0), "0.00");
  assert.equal(rateTwo(-0.004), "0.00");
  assert.equal(ratePercent(0.123), "0.123%");
  assert.equal(ratePercent(-0.05), "−0.050%");
  assert.equal(ratePercent(0), "0.000%");
  for (const text of [rateTwo(8.85), rateTwo(-0.42), ratePercent(0.123), ratePercent(-0.05)]) {
    noAsciiMinus(text);
    assert.ok(!text.startsWith("+"), `plus on a rate: ${text}`);
  }
});

// 코어 젬 교체의 페온(api #1261, PM 총괄 12-01): '페온 약 N개 별도', 소수 하나, 끝의 0은 뺌.
test("the 페온 line: one decimal, a trailing zero dropped, nothing to show is null", () => {
  assert.equal(pheonText(24.5), "페온 약 24.5개 별도");
  assert.equal(pheonText(24.0), "페온 약 24개 별도");
  assert.equal(pheonText(24.04), "페온 약 24개 별도");
  assert.equal(pheonText(24.46), "페온 약 24.5개 별도");
  assert.equal(pheonText(1234.5), "페온 약 1,234.5개 별도");
  assert.equal(pheonText(0.04), null);
  assert.equal(pheonText(0), null);
  assert.equal(pheonText(null), null);
  assert.equal(pheonText(undefined), null);
  assert.equal(pheonText(Number.NaN), null);
});
