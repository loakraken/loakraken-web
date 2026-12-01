// 스펙업 목록의 대상 묶기(F1 12-02, PM 총괄): 코어는 slotIndex로만 구분되는데(api #1259: slot · index · name이 null) 묶음
// 열쇠에 slotIndex가 없어 코어 4개의 줄이 한 대상으로 묶였다. 열쇠에 slotIndex · tree를 더해도 코어가 아닌 줄은 전과 똑같이
// 묶여야 한다: 저장된 실제 응답 전부(여러 종류, 여러 단계 대상)에서 예전 열쇠의 묶음과 같은지 본다.
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { groupStages } from "../lib/spec-up/model";

type Row = Parameters<typeof groupStages>[0][number];
const DIR = fileURLToPath(new URL("./spec-up-fixtures", import.meta.url));
const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : name.endsWith(".json") ? [path] : [];
  });
const listsOf = (path: string): Row[][] => {
  const json = JSON.parse(readFileSync(path, "utf8"));
  const lists: Row[][] = [];
  const walk = (v: unknown) => {
    if (!v || typeof v !== "object") return;
    if (Array.isArray(v)) return v.forEach(walk);
    const o = v as Record<string, unknown>;
    if (Array.isArray(o.candidates)) lists.push(o.candidates as Row[]);
    Object.values(o).forEach(walk);
  };
  walk(json);
  return lists;
};

/** The key before this fix, verbatim. */
function groupByOldKey(list: Row[]) {
  const groups = new Map<string, { head: Row; more: Row[] }>();
  for (const c of list) {
    const ch = c.change;
    const key = ch ? `${ch.kind}:${ch.slot ?? ""}:${ch.index ?? ""}:${ch.name ?? ""}` : `id:${c.id}`;
    const group = groups.get(key);
    if (group) group.more.push(c);
    else groups.set(key, { head: c, more: [] });
  }
  return [...groups.values()];
}
const ids = (groups: { head: Row; more: Row[] }[]) => groups.map((g) => [g.head.id, ...g.more.map((c) => c.id)]);

test("every saved real answer: rows other than cores group exactly as before (same targets, same stages, same order)", () => {
  let lists = 0;
  let multiStage = 0;
  const kinds = new Set<string>();
  for (const path of files(DIR))
    for (const all of listsOf(path)) {
      const list = all.filter((c) => c.kind !== "ARK_GRID_CORE");
      if (!list.length) continue;
      lists += 1;
      list.forEach((c) => kinds.add(c.kind));
      const before = groupByOldKey(list);
      multiStage += before.filter((g) => g.more.length > 0).length;
      assert.deepEqual(ids(groupStages(list)), ids(before), path);
    }
  // The check means something (12-02: 17 answers, 10 kinds with 카르마 and 아크 패시브, 76 targets with several stages).
  assert.ok(lists >= 15, `answers read: ${lists}`);
  assert.ok(kinds.size >= 8, `kinds: ${[...kinds].join(", ")}`);
  assert.ok(multiStage >= 50, `multi-stage targets: ${multiStage}`);
});

test("cores: one target a core (its points are its stages), and a gem-swap row (no change, api #1267) stays a row of its own", () => {
  const core = (slotIndex: number, point: number, change = true) =>
    ({
      id: `ARK_GRID_CORE:${slotIndex}:${point}${change ? "" : ":swap"}`,
      kind: "ARK_GRID_CORE",
      change: change ? { kind: "ARK_GRID_CORE", slot: null, index: null, level: null, refine: null, quality: null, name: null, grade: "유물", slotIndex, point } : null,
    }) as unknown as Row;
  const list = [
    core(0, 17), core(1, 17), core(0, 18), core(0, 19, false), core(1, 18), core(1, 19, false), core(2, 17), core(3, 17), core(2, 18), core(3, 18),
  ];
  assert.deepEqual(ids(groupStages(list)), [
    ["ARK_GRID_CORE:0:17", "ARK_GRID_CORE:0:18"],
    ["ARK_GRID_CORE:1:17", "ARK_GRID_CORE:1:18"],
    ["ARK_GRID_CORE:0:19:swap"],
    ["ARK_GRID_CORE:1:19:swap"],
    ["ARK_GRID_CORE:2:17", "ARK_GRID_CORE:2:18"],
    ["ARK_GRID_CORE:3:17", "ARK_GRID_CORE:3:18"],
  ]);
  // Before: every core with a change was one target.
  assert.equal(groupByOldKey(list).filter((g) => g.head.kind === "ARK_GRID_CORE" && g.head.change).length, 1);
});
