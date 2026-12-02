// 직업 통계 스킬 (PM 총괄 12-02 (c)): the skill in the address, the skill shown, tripods grouped by tier.
import assert from "node:assert/strict";
import test from "node:test";
import { parseSkillParam, pickSkill, tripodTiers, type ClassBuildSkillDetail } from "../lib/stats/class-builds";

const detail = (skill: string): ClassBuildSkillDetail => ({
  skill,
  users: 10,
  tripods: { known: 10, hidden: { count: 0, share: null }, cells: [] },
  runes: { known: 10, hidden: { count: 0, share: null }, cells: [] },
});

test("the address's skill: trimmed, at most 40 letters, else none", () => {
  assert.equal(parseSkillParam(" 회오리 베기 "), "회오리 베기");
  assert.equal(parseSkillParam(""), undefined);
  assert.equal(parseSkillParam("   "), undefined);
  assert.equal(parseSkillParam(null), undefined);
  assert.equal(parseSkillParam("가".repeat(41)), undefined);
});

test("the skill shown: the address's when this answer has it, else the first (most picked)", () => {
  const list = [detail("가"), detail("나")];
  assert.equal(pickSkill(list, "나")?.skill, "나");
  assert.equal(pickSkill(list, "다")?.skill, "가");
  assert.equal(pickSkill(list, undefined)?.skill, "가");
  assert.equal(pickSkill([], "가"), undefined);
});

test("tripods by tier in tier order, the api's cell order kept, a cell with no tier last", () => {
  const cell = (tier: number | null, name: string) => ({ tier, name, count: 5, share: 50 });
  const groups = tripodTiers([cell(2, "b"), cell(null, "x"), cell(1, "a2"), cell(1, "a1"), cell(4, "d"), cell(2, "c")]);
  assert.deepEqual(
    groups.map((g) => [g.title, g.cells.map((c) => c.name)]),
    [
      ["1단계", ["a2", "a1"]],
      ["2단계", ["b", "c"]],
      ["4단계", ["d"]],
      ["단계 정보 없음", ["x"]],
    ],
  );
  assert.deepEqual(tripodTiers([]), []);
});
