// 랭킹 어제 순위 비교(api #1287, PM 총괄 12-02): 비교하는 보기는 api의 snapshotColumn과 같은 규칙 — 조건이 모두 기본값,
// 또는 서버 하나만 · 직업 하나만 다름. 요청에서 정하므로 칸이 답보다 먼저 정해진다. 변동 = previousRank − rank(오르면 +).
import assert from "node:assert/strict";
import test from "node:test";
import { compareDayText, comparesWithYesterday, rankChange } from "../lib/stats/rankings";

const base = { metric: "COMBAT_POWER" as const, page: 1 };

test("the views the api compares: defaults, one server, one class (an explicit default counts as the default)", () => {
  assert.equal(comparesWithYesterday(base), true);
  assert.equal(comparesWithYesterday({ ...base, page: 3, metric: "ITEM_LEVEL" }), true);
  assert.equal(comparesWithYesterday({ ...base, server: "루페온" }), true);
  assert.equal(comparesWithYesterday({ ...base, className: "블레이드" }), true);
  assert.equal(comparesWithYesterday({ ...base, activeDays: 30, itemLevelMin: 1640 }), true);
});

test("every other view does not compare: two changes, a group, a guild, role, ranges, period, representative only", () => {
  const no = [
    { server: "루페온", className: "블레이드" },
    { classGroup: "전사" as const },
    { server: "루페온", guild: "길드" },
    { role: "SUPPORT" as const },
    { activeDays: 7 as const },
    { itemLevelMin: 1680 },
    { itemLevelMax: 1700 },
    { combatPowerMin: 3000 },
    { combatPowerMax: 5000 },
    { representativeOnly: true as const },
  ];
  for (const extra of no) assert.equal(comparesWithYesterday({ ...base, ...extra }), false, JSON.stringify(extra));
});

test("change = previousRank − rank; 'new' without a previous rank; nothing when the answer has no yesterday", () => {
  assert.equal(rankChange({ rank: 5, previousRank: 8 }, "2026-12-01"), 3);
  assert.equal(rankChange({ rank: 5, previousRank: 3 }, "2026-12-01"), -2);
  assert.equal(rankChange({ rank: 5, previousRank: 5 }, "2026-12-01"), 0);
  assert.equal(rankChange({ rank: 5 }, "2026-12-01"), "new");
  assert.equal(rankChange({ rank: 5, previousRank: 8 }, null), null);
  assert.equal(rankChange({ rank: 5, previousRank: 8 }, undefined), null);
});

test("the compared day as said under the table: M월 D일, no leading zeros", () => {
  assert.equal(compareDayText("2026-12-01"), "12월 1일");
  assert.equal(compareDayText("2027-01-09"), "1월 9일");
});
