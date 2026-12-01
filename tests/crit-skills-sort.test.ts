// 스킬별 치명타 리포트 정렬(K20, PM 총괄 12-02): api 값 그대로, 같으면 api 순서, 값이 없으면 끝, 방향이 없으면 api 순서.
import assert from "node:assert/strict";
import test from "node:test";
import { sortSkills } from "../lib/crit-speed/sort";

const rows = [
  { name: "a", v: 12.5 },
  { name: "b", v: 6 },
  { name: "c", v: null },
  { name: "d", v: 216 },
  { name: "e", v: 6 },
];
const names = (dir: "asc" | "desc" | null) => sortSkills(rows, (r) => r.v, dir).map((r) => r.name);

test("ascending and descending by the api's value; ties keep the api order; a missing value goes last either way", () => {
  assert.deepEqual(names("asc"), ["b", "e", "a", "d", "c"]);
  assert.deepEqual(names("desc"), ["d", "a", "b", "e", "c"]);
});

test("no direction keeps the api order and never mutates the input", () => {
  assert.deepEqual(names(null), ["a", "b", "c", "d", "e"]);
  sortSkills(rows, (r) => r.v, "asc");
  assert.deepEqual(rows.map((r) => r.name), ["a", "b", "c", "d", "e"]);
});

test("all missing: the api order", () => {
  const none = [{ n: 1 }, { n: 2 }, { n: 3 }];
  assert.deepEqual(sortSkills(none, () => null, "desc").map((r) => r.n), [1, 2, 3]);
});
