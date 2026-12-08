// 2부 대비(직업 빌드): api가 응답에 이 응답이 쓰는 전투 특성 목록(combatStats)을 주면, 그 목록에 없는 특성 고정(옛 링크의
// 제압 등)은 빼고 그 이름을 한 줄로 말한다. 목록이 없는 예전 api에서는 오늘과 똑같다.
import assert from "node:assert/strict";
import test from "node:test";
import { COMBAT_STATS, dropGoneStats, goneStatsText, statsInPlay, type BuildFix } from "../lib/stats/class-builds";

const ERA2 = ["치명", "특화", "신속"];

test("the stats in play: the answer's list, or the six when an older api sends none", () => {
  assert.deepEqual(statsInPlay({ combatStats: ERA2 }), ERA2);
  assert.deepEqual(statsInPlay({}), COMBAT_STATS);
  assert.deepEqual(statsInPlay(undefined), COMBAT_STATS);
  // Today's api lists the six in the same order, so the tie note reads as before.
  assert.equal(statsInPlay({ combatStats: [...COMBAT_STATS] }).join("→"), "치명→특화→신속→제압→인내→숙련");
});

test("a stat fix the answer no longer has is dropped and named; the other fixes stay", () => {
  const fix: BuildFix = { engravings: ["원한"], topStat: "제압", bracelet: ["특화", "인내"] };
  const { fix: next, gone } = dropGoneStats(fix, ERA2);
  assert.deepEqual(next, { engravings: ["원한"], topStat: undefined, bracelet: ["특화"] });
  assert.deepEqual(gone, ["제압", "인내"]);
  assert.equal(goneStatsText(gone), "게임 업데이트로 없어진 제압·인내 고정은 뺐어요");
});

test("only gone stats fixed: no fix is left", () => {
  const { fix, gone } = dropGoneStats({ engravings: [], topStat: "숙련", bracelet: ["숙련"] }, ERA2);
  assert.equal(fix, undefined);
  assert.deepEqual(gone, ["숙련"]);
});

test("era 1, or an older api with no list: nothing changes", () => {
  const fix: BuildFix = { engravings: [], topStat: "제압", bracelet: ["인내"] };
  assert.deepEqual(dropGoneStats(fix, [...COMBAT_STATS]), { fix, gone: [] });
  assert.deepEqual(dropGoneStats(fix, undefined), { fix, gone: [] });
  assert.deepEqual(dropGoneStats(undefined, ERA2), { fix: undefined, gone: [] });
});
