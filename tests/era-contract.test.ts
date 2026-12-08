import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { isHistoryEnvelope } from "../lib/character/validate";
import { isRankHistoryEnvelope } from "../lib/character/rank-history.backend";
import { isClassShareTrendEnvelope } from "../lib/stats/class-share-trend.backend";
import { isPopulationEnvelope } from "../lib/stats/population.backend";

// #2459: the api sends `era` (the data period: 1 before the rework, 2 from 2부) in these four answers, required, since
// api #1325 (live from v0.3.20). The web's contract copies now require it too, so an answer without it is refused
// like any other answer that breaks the contract.
const read = (path: string) => JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));

const answers: [string, (value: unknown) => boolean, () => { data: Record<string, unknown> }][] = [
  ["기록", isHistoryEnvelope, () => read("./history-fixtures/character-history.json")],
  ["인구", isPopulationEnvelope, () => read("./stats-fixtures/stats-population.json")],
  [
    "순위 기록",
    isRankHistoryEnvelope,
    () => ({
      code: "CHARACTER_RANK_HISTORY_SUCCESS",
      message: "성공",
      data: { metric: "COMBAT_POWER", days: 35, points: [{ date: "2026-12-01", rankAll: 12, rankServer: 3, rankClass: 2 }], era: 1 },
    }),
  ],
  [
    "직업 비율 추이",
    isClassShareTrendEnvelope,
    () => ({
      code: "STATS_CLASS_SHARE_TREND_SUCCESS",
      message: "ok",
      data: {
        days: 30,
        dates: [{ date: "2026-12-01", population: 10, classes: [{ className: "바드", characters: 2, dealers: null, supports: null, share: 20 }] }],
        era: 1,
      },
    }),
  ],
];

for (const [name, accepts, answer] of answers) {
  test(`${name}: the answer with era is taken, one without it is refused`, () => {
    assert.equal(accepts(answer()), true, "with era");
    const without = answer();
    delete without.data.era;
    assert.equal(accepts(without), false, "without era");
    assert.equal(accepts({ ...answer(), data: { ...answer().data, era: "1" } }), false, "era as text");
  });
}
