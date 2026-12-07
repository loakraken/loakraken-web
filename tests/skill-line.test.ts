import assert from "node:assert/strict";
import test from "node:test";
import { skillBreakLine } from "../lib/character/skill-line";

// #2466: the short skill card's 부위 파괴 · 카운터 line; the skills panel's height on phones counts the same answer.
test("skillBreakLine: 부위 파괴 and 카운터, either, or none", () => {
  assert.equal(skillBreakLine({ partBreakLevel: 2, counter: true }), "부위 파괴 Lv.2 · 카운터");
  assert.equal(skillBreakLine({ partBreakLevel: 1, counter: false }), "부위 파괴 Lv.1");
  assert.equal(skillBreakLine({ partBreakLevel: null, counter: true }), "카운터");
  assert.equal(skillBreakLine({ partBreakLevel: null, counter: null }), null);
  assert.equal(skillBreakLine({}), null);
});
