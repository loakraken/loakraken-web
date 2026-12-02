// 흔들림 기록의 글자 위치(#2063, Wave C #36): every case of the recorder's 'before → now' pinned with fake rects (codex
// #2063 P3: cases 1 and 3 had no test; an ancestor source was not looked up).
import assert from "node:assert/strict";
import test from "node:test";
import { glyphTops } from "../e2e/support/glyph-tops.mjs";

const y = (n: number) => ({ y: n });

test("own source: both tops from the element's own rects of the same moment", () => {
  // Element 100 → 124 and text 104 → 128: the glyphs sit +4 in it both times (layout, not a font change).
  const out = glyphTops({
    textPrev: y(104),
    textNow: y(128),
    own: { prev: y(100), now: y(124) },
    ancestor: null,
    elementTopNow: 124,
    textTopNow: 128,
    sourceCount: 2,
  });
  assert.deepEqual(out, { before: 4, now: 4, how: "own" });
});

test("an ancestor source: the element moved with it, so its top then is now less the ancestor's move", () => {
  // codex's case: the element went 100 → 124 with its parent (a source), the text is listed on its own. Read against
  // the element's top now, 'before' would be 104 − 124 = −20 (a font change that never happened); it is +4.
  const out = glyphTops({
    textPrev: y(104),
    textNow: y(128),
    own: null,
    ancestor: { prev: y(80), now: y(104) },
    elementTopNow: 124,
    textTopNow: 128,
    sourceCount: 2,
  });
  assert.deepEqual(out, { before: 4, now: 4, how: "ancestor" });
});

test("no source above it, under the 5-source cap: the element stood still, the glyphs moved inside it", () => {
  // The hell-reward CI case: the text 2px lower inside a box that did not move.
  const out = glyphTops({ textPrev: y(202), textNow: y(214), own: null, ancestor: null, elementTopNow: 200, textTopNow: 214, sourceCount: 1 });
  assert.deepEqual(out, { before: 2, now: 14, how: "still" });
});

test("at the cap with no source above it: a mover may have been cut, so 'before' is unknown", () => {
  const out = glyphTops({ textPrev: y(202), textNow: y(214), own: null, ancestor: null, elementTopNow: 200, textTopNow: 214, sourceCount: 5 });
  assert.deepEqual(out, { before: null, now: 14, how: "capped" });
});

test("an ancestor at the cap still answers (it is known to have moved)", () => {
  const out = glyphTops({ textPrev: y(104), textNow: y(128), own: null, ancestor: { prev: y(80), now: y(104) }, elementTopNow: 124, textTopNow: 128, sourceCount: 5 });
  assert.equal(out.how, "ancestor");
  assert.equal(out.before, 4);
});

test("no previous rect for the text: 'before' is unknown whatever else is there", () => {
  const out = glyphTops({ textPrev: null, textNow: y(128), own: { prev: y(100), now: y(124) }, ancestor: null, elementTopNow: 124, textTopNow: 128, sourceCount: 1 });
  assert.deepEqual(out, { before: null, now: 4, how: "capped" });
});
