import assert from "node:assert/strict";
import test from "node:test";
import {
  CHEATSHEET_DATA,
  cheatSheetFor,
  checkCheatSheet,
  gateSheet,
  shortCounter,
  type CheatGate,
  type CheatSheetData,
  type Pattern,
} from "../lib/tools/raid-cheatsheet";
import { CHEATSHEET_VIEW_CODEC } from "../lib/tools/raid-url";
import { blockedPattern, loadBlockedTerms } from "../scripts/blocked-terms.mjs";

// Shape example only: names and numbers are placeholders, not game data.
const sample = (): CheatSheetData => ({
  version: "2026-10-12",
  checkedAt: "2026-10-12",
  sources: {
    "guide-1": { title: "공략 글 1", url: "https://example.com/guide-1", checkedAt: "2026-10-12", kind: "COMMUNITY" },
  },
  raids: [
    {
      raidId: "serka",
      difficulties: [
        {
          difficulty: "NORMAL",
          gates: [
            {
              gate: 1,
              boss: "보스 A",
              hpBars: 300,
              patterns: [
                {
                  id: "pattern-a",
                  phase: "240줄",
                  name: "패턴 A",
                  description: "보스가 바닥에 장판을 깐다.",
                  counterplay: "장판 밖으로 나간다.",
                  hpBars: { from: 240, to: 240 },
                  hpBarsReason: null,
                  sources: ["guide-1"],
                },
                {
                  id: "pattern-b",
                  phase: "통상",
                  name: "패턴 B",
                  description: "보스가 돌진한다.",
                  counterplay: "옆으로 피한다.",
                  hpBars: null,
                  hpBarsReason: "줄 구간 자료 없음",
                  sources: ["guide-1"],
                },
              ],
              missingReason: null,
            },
            { gate: 2, boss: "보스 B", hpBars: null, patterns: [], missingReason: "아직 조사하지 않음" },
          ],
        },
      ],
    },
  ],
});

test("cheat sheet data is internally consistent and matches raid-rewards", () => {
  assert.deepEqual(checkCheatSheet(CHEATSHEET_DATA), []);
});

test("every source in the data file is kept with a check date, and an https url or its internal-record note", () => {
  for (const source of Object.values(CHEATSHEET_DATA.sources)) {
    if (source.url === null) assert.match(source._note ?? "", /내부 기록/);
    else assert.match(source.url, /^https:\/\//);
    assert.match(source.checkedAt, /^\d{4}-\d{2}-\d{2}$/);
  }
});

test("a well-formed sheet passes and lookups find it", () => {
  assert.deepEqual(checkCheatSheet(sample()), []);
  assert.equal(cheatSheetFor("no-such-raid", "NORMAL"), null);
});

test("the checker catches the mistakes it is meant to catch", () => {
  const broken = sample();
  const gate = broken.raids[0].difficulties[0].gates[0];
  gate.patterns[0].sources = ["nowhere"];
  gate.patterns[0].description = "공략 글 기준이며 실제와 다를 수 있음";
  gate.patterns[0].hpBars = { from: 10, to: 20 };
  gate.patterns.push(structuredClone(gate.patterns[1]));
  broken.sources["other-1"] = { title: "블로그", url: "https://example.com/blog", checkedAt: "2026-10-12", kind: "OTHER" };
  gate.patterns[1].sources = ["other-1"];
  broken.raids[0].difficulties[0].gates.push({ ...gate, gate: 9 });
  broken.raids.push({ raidId: "no-such-raid", difficulties: [] });
  const problems = checkCheatSheet(broken);
  for (const expected of [
    "unknown source",
    "names a source or hedges",
    "hp bars from below to",
    "duplicate pattern id",
    "only one OTHER source",
    "gate out of order",
    "gates, raid-rewards has",
    "not in raid-rewards",
  ])
    assert.ok(problems.some((p) => p.includes(expected)), expected);
});

test("an empty gate must say why, and a filled one must not", () => {
  const broken = sample();
  const [filled, empty] = broken.raids[0].difficulties[0].gates;
  empty.missingReason = null;
  filled.missingReason = "필요 없음";
  const problems = checkCheatSheet(broken);
  assert.ok(problems.some((p) => p.includes("no patterns and no missingReason")));
  assert.ok(problems.some((p) => p.includes("missingReason set but patterns present")));
});

test("hp bar ranges cannot exceed the boss total, and difficulties must exist", () => {
  const broken = sample();
  broken.raids[0].difficulties[0].gates[0].patterns[0].hpBars = { from: 400, to: 300 };
  broken.raids[0].difficulties.push({ difficulty: "STAGE_3", gates: [] });
  const problems = checkCheatSheet(broken);
  assert.ok(problems.some((p) => p.includes("above the boss total")));
  assert.ok(problems.some((p) => p.includes("difficulty not in raid-rewards")));
});

test("a pattern without hp bars must say why, and one with bars must not (PM 총괄 10-12)", () => {
  const broken = sample();
  const [withBars, withoutBars] = broken.raids[0].difficulties[0].gates[0].patterns;
  withBars.hpBarsReason = "필요 없음";
  withoutBars.hpBarsReason = null;
  const problems = checkCheatSheet(broken);
  assert.ok(problems.some((p) => p.includes("hpBarsReason set but hp bars present")));
  assert.ok(problems.some((p) => p.includes("no hp bars and no hpBarsReason")));
});

test("bars stay out where sources disagree or are missing (벨가르딘·종막 2관문)", () => {
  // 벨가르딘 2관문: the 통상 · 잡기 patterns come at any line; only the four gimmicks one source places have a line (12-05).
  const belgardin = cheatSheetFor("belgardin", "NIGHTMARE")!.gates[1];
  const common = belgardin.patterns.filter((p) => !p.hpBars);
  assert.equal(common.length, 13);
  assert.ok(common.every((p) => p.hpBarsReason), "belgardin G2 reasons");
  assert.deepEqual(
    belgardin.patterns.filter((p) => p.hpBars).map((p) => [p.id, p.hpBars!.from, p.hpBars!.to, p.sources]),
    [
      ["tentacles-360", 360, 360, ["belgardin-g2-run"]],
      ["elders-320", 320, 320, ["belgardin-g2-run"]],
      ["guard-280", 280, 280, ["belgardin-g2-run"]],
      ["stagger-200", 200, 200, ["belgardin-g2-run"]],
    ],
  );
  // 종막 2관문: only the lines the sources agree on (12-05 fold). A known end alone keeps `from` null, never a guess.
  const final = cheatSheetFor("kazeros-final", "HARD")!.gates[1];
  assert.deepEqual(
    final.patterns.filter((p) => p.hpBars).map((p) => [p.hpBars!.from, p.hpBars!.to]),
    [
      [null, 300],
      [null, 300],
      [null, 300],
      [null, 300],
      [300, null],
      [700, null],
    ],
  );
  const unlinedFinal = final.patterns.filter((p) => !p.hpBars);
  assert.equal(unlinedFinal.length, 6);
  assert.ok(unlinedFinal.every((p) => p.hpBarsReason), "kazeros-final G2 reasons");
  // A single source with the difficulty named: 세르카 나이트메어 1관문.
  const serka = cheatSheetFor("serka", "NIGHTMARE")!.gates[0];
  assert.deepEqual(
    serka.patterns.map((p) => p.hpBars?.from),
    [235, 195, 180, 100, 80],
  );
});

test("screen text names no other site (shared list; skipped when no list is set)", () => {
  const names = blockedPattern(loadBlockedTerms().terms);
  if (!names) return;
  for (const raid of CHEATSHEET_DATA.raids)
    for (const difficulty of raid.difficulties)
      for (const gate of difficulty.gates)
        for (const pattern of gate.patterns)
          for (const text of [
            gate.boss,
            pattern.phase,
            pattern.name,
            pattern.description,
            pattern.counterplay,
            pattern.counterShort ?? "",
          ]) {
            names.lastIndex = 0;
            assert.ok(!names.test(text), `${raid.raidId} ${pattern.id}`);
          }
});
// 한 장 보기 (PM 총괄 12-05).
test("the sheet's counter is counterShort, else the whole counterplay (never cut: the action may come later)", () => {
  assert.equal(shortCounter({ counterplay: " 옆으로 피한다. 늦으면 세 번 옮긴다. " }), "옆으로 피한다. 늦으면 세 번 옮긴다.");
  assert.equal(shortCounter({ counterplay: "길게 쓴 대응. 둘째 문장.", counterShort: " 짧게 " }), "짧게");
  assert.equal(shortCounter({ counterplay: "길게 쓴 대응. 둘째 문장.", counterShort: "  " }), "길게 쓴 대응. 둘째 문장.");
});

test("counterShort is optional, and when set it is short, not empty, and names no source", () => {
  const ok = sample();
  ok.raids[0].difficulties[0].gates[0].patterns[0].counterShort = "장판 밖으로";
  assert.deepEqual(checkCheatSheet(ok), []);
  for (const [text, expected] of [
    ["", "empty counterShort"],
    ["가".repeat(31), "counterShort over 30"],
    ["출처 글대로 피한다", "counterShort names a source"],
  ] as const) {
    const broken = sample();
    broken.raids[0].difficulties[0].gates[0].patterns[0].counterShort = text;
    assert.ok(checkCheatSheet(broken).some((p) => p.includes(expected)), expected);
  }
});

const pattern = (id: string, hpBars: Pattern["hpBars"]): Pattern => ({
  id,
  phase: "통상",
  name: id,
  description: "보스가 움직인다.",
  counterplay: "피한다.",
  hpBars,
  hpBarsReason: hpBars ? null : "줄 구간 자료 없음",
  sources: ["guide-1"],
});
const gateOf = (patterns: Pattern[], hpBars: number | null = null): CheatGate => ({
  gate: 1,
  boss: "보스 A",
  hpBars,
  patterns,
  missingReason: null,
});

test("the ladder groups patterns by line range from the highest down, and keeps the rest apart", () => {
  const sheet = gateSheet(
    gateOf([
      pattern("late", { from: 300, to: 0 }),
      pattern("time", null),
      pattern("first-a", { from: 1000, to: 700 }),
      pattern("once", { from: 900, to: 900 }),
      pattern("first-b", { from: 1000, to: 700 }),
      pattern("open", { from: 1000, to: null }),
      pattern("break", { from: 1000, to: 1000 }),
      pattern("until", { from: null, to: 500 }),
    ]),
  );
  assert.deepEqual(
    sheet.stops.map((stop) => [stop.from, stop.to, stop.patterns.map((p) => p.id)]),
    [
      [1000, 1000, ["break"]],
      [1000, 700, ["first-a", "first-b"]],
      [1000, null, ["open"]],
      [900, 900, ["once"]],
      [null, 500, ["until"]],
      [300, 0, ["late"]],
    ],
  );
  // No line at all: kept apart, never placed at a guessed line. Only an end ('500줄까지'): at that line, no start claimed.
  assert.deepEqual(
    sheet.unlined.map((p) => p.id),
    ["time"],
  );
});

test("a gate whose patterns have no line gets no ladder, only the list", () => {
  const sheet = gateSheet(gateOf([pattern("a", null), pattern("b", null)]));
  assert.deepEqual(sheet.stops, []);
  assert.deepEqual(
    sheet.unlined.map((p) => p.id),
    ["a", "b"],
  );
});

test("on one line the '-까지' comes first, and rungs known only by their end keep the line order (PM 총괄 12-05)", () => {
  const sheet = gateSheet(
    gateOf([
      pattern("open-500", { from: 500, to: null }),
      pattern("until-300", { from: null, to: 300 }),
      pattern("range-500", { from: 500, to: 300 }),
      pattern("until-500", { from: null, to: 500 }),
      pattern("once-500", { from: 500, to: 500 }),
      pattern("until-700", { from: null, to: 700 }),
    ]),
  );
  assert.deepEqual(
    sheet.stops.map((stop) => stop.patterns.map((p) => p.id)),
    [["until-700"], ["until-500"], ["once-500"], ["range-500"], ["open-500"], ["until-300"]],
  );
});

test("every pattern of the real data is on the ladder or in the 줄 정보 없음 list, once", () => {
  for (const raid of CHEATSHEET_DATA.raids)
    for (const difficulty of raid.difficulties)
      for (const gate of difficulty.gates) {
        const { stops, unlined } = gateSheet(gate);
        const placed = [...stops.flatMap((stop) => stop.patterns), ...unlined].map((p) => p.id);
        assert.deepEqual([...placed].sort(), gate.patterns.map((p) => p.id).sort(), `${raid.raidId} G${gate.gate}`);
        for (const p of gate.patterns.filter((p) => !p.hpBars))
          assert.ok(unlined.includes(p), `${raid.raidId} G${gate.gate} ${p.id} kept off the ladder`);
        const starts = stops.map((stop) => stop.from ?? stop.to ?? 0);
        assert.deepEqual(starts, [...starts].sort((a, b) => b - a), `${raid.raidId} G${gate.gate} order`);
      }
});

// The 한 장 보기's empty-ladder screen ('이 관문은 패턴이 나오는 줄 정보가 아직 없어요.') shows for a gate with patterns
// but no line at all. No real gate is like that since the 벨가르딘 2관문 gimmicks (12-05), so no e2e reaches it.
test("every real gate with patterns has at least one on the ladder (else the empty-ladder screen needs its e2e back)", () => {
  for (const raid of CHEATSHEET_DATA.raids)
    for (const difficulty of raid.difficulties)
      for (const gate of difficulty.gates) {
        if (gate.patterns.length === 0) continue;
        assert.ok(
          gateSheet(gate).stops.length > 0,
          `${raid.raidId} ${difficulty.difficulty} G${gate.gate} has no lined pattern: the 한 장 보기 empty-ladder screen is reachable again with real data; give it an e2e again`,
        );
      }
});

test("the view is 목록 unless the address says sheet", () => {
  assert.equal(CHEATSHEET_VIEW_CODEC.parse("sheet"), "sheet");
  assert.equal(CHEATSHEET_VIEW_CODEC.parse("list"), "list");
  assert.equal(CHEATSHEET_VIEW_CODEC.parse("map"), null);
  assert.equal(CHEATSHEET_VIEW_CODEC.parse(""), null);
});
