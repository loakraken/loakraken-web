import assert from "node:assert/strict";
import test from "node:test";
import {
  arkGridHeight,
  arkPassiveHeight,
  cardsHeight,
  engravingsHeight,
  gemsHeight,
  rankHeight,
  skillsHeight,
  statsHeight,
  viewsHeight,
  deferVars,
  DEFER_STEPS,
  type DeferHeight,
} from "../lib/character/defer-estimates";

/**
 * A height's px at a screen width (its calc() and vw worked out), as the browser would: the step that applies at that
 * width (the last one at or under it, read from the CSS variables the panel gets), or the height below the first.
 */
function at(height: DeferHeight | string, width = 360): number {
  const css = typeof height === "string" ? height : pick(height, width);
  const expr = css
    .replace(/calc/g, "")
    .replace(/(-?\d+(?:\.\d+)?)vw/g, (_, n: string) => `(${n} * ${width} / 100)`)
    .replace(/px/g, "");
  assert.match(expr, /^[\d\s.+\-*/()]+$/, `a length the test can read: ${css}`);
  return Math.round(Function(`return ${expr}`)() * 10) / 10;
}

/** Both metrics with every scope boxed (the mock 상세). */
const FULL_RANK = { metrics: [{ shown: 4, waiting: false }, { shown: 4, waiting: false }], legend: true } as const;

const near = (actual: number, drawn: number, what: string) =>
  assert.ok(Math.abs(actual - drawn) <= 1, `${what}: estimate ${actual}, drawn ${drawn}`);

// The drawn heights below: the panels on the mock characters at 360 (and 390 where it differs), e2e (#2439).
test("상세 (every part filled): each panel within 1px of its drawn height at 360", () => {
  near(at(gemsHeight([4, 7])), 518.1, "보석");
  near(at(arkGridHeight({ present: true, head: "ready-series", effects: 5, slots: 6, detail: true })), 727.1, "아크 그리드");
  near(at(cardsHeight({ count: 1, effects: true, record: { state: "data", observed: 3, cards: 12, sets: 2 } })), 989.6, "카드");
  near(at(rankHeight(FULL_RANK)), 817.7, "순위");
  near(at(statsHeight({ cells: 0, detail: false })), 102.9, "특성");
  near(at(engravingsHeight({ head: true, count: 1, bonus: false })), 152.3, "각인");
  near(at(arkPassiveHeight({ present: true, nodes: [0, 0, 0] })), 153.8, "아크 패시브");
  near(at(viewsHeight("data")), 347.5, "조회수");
  near(at(skillsHeight([{ tripods: true, breakLine: false }, { tripods: true, breakLine: false }, { tripods: false, breakLine: false }])), 345.5, "스킬");
});

test("rank failure and rate-limit wait (#2451): as drawn at 360, the wait keeps two lines", () => {
  // Drawn (e2e probe on develop, 320..699): the failure line and the rank retry button 126.0; the wait sentence on two
  // lines 144.6 (it is one line from ~400px, where .waitLines keeps the second).
  near(at(rankHeight("failed")), 126, "순위 실패");
  near(at(rankHeight("limited")), 144.6, "순위 한도 대기");
  near(at(rankHeight("limited")) - at(rankHeight("failed")), 18.6, "한 줄");
});

test("희소 (no ark grid, one gem and one card, not ranked, no card record): within 1px at 360", () => {
  near(at(gemsHeight([1, 0])), 174.6, "보석");
  near(at(arkGridHeight({ present: false, head: "line", effects: 0, slots: 0, detail: false })), 175.5, "아크 그리드");
  near(at(cardsHeight({ count: 1, effects: true, record: { state: "data", observed: 0, cards: 0, sets: 0 } })), 919.9, "카드");
  near(at(rankHeight("not-observed")), 101.5, "순위");
  near(at(skillsHeight([{ tripods: true, breakLine: false }])), 181.2, "스킬");
});

// The mock 대세블레이드 has no cards; 상세서포터 lists two 깨달음 nodes (their mock icons are missing: 18.6 a row
// where the 28px icon sets it, 226.9 drawn).
test("no cards, ark passive nodes", () => {
  near(at(cardsHeight({ count: 0, effects: false, record: { state: "data", observed: 3, cards: 12, sets: 2 } })), 789.4, "카드 (none)");
  near(at(arkPassiveHeight({ present: true, nodes: [0, 2] })) - 2 * (28 - 18.6), 226.9, "아크 패시브 (2 nodes)");
});

// Review (#2439): scopes short of the sample minimum share one waiting line instead of a box each. The mock 집계중
// has two boxed scopes and a waiting line in each metric: 610.8 drawn at 360 and 390, 207px under the full shape.
test("rank with scopes still collecting: their boxes give way to one line", () => {
  const collecting = { metrics: [{ shown: 2, waiting: true }, { shown: 2, waiting: true }], legend: true } as const;
  near(at(rankHeight(collecting)), 610.8, "순위 (집계 중 칸)");
  assert.ok(at(rankHeight(collecting)) < at(rankHeight("pending")) - 200);
  // All four collecting: the titles and their waiting lines only.
  const none = { metrics: [{ shown: 0, waiting: true }, { shown: 0, waiting: true }], legend: true } as const;
  assert.ok(at(rankHeight(none)) < at(rankHeight(collecting)));
  // One scope a metric: one box, one row.
  assert.equal(
    at(rankHeight({ metrics: [{ shown: 1, waiting: true }, { shown: 1, waiting: true }], legend: true })),
    at(rankHeight(collecting)),
  );
});

test("wider phones: more gems a row, larger card art and heatmap", () => {
  const gems = gemsHeight([4, 7]);
  near(at(gems, 390), 360.9, "보석 at 390 (4 a row)");
  assert.ok(at(gems, 640) <= at(gems, 390), "never taller with more columns");
  const cards = cardsHeight({ count: 1, effects: true, record: { state: "data", observed: 3, cards: 12, sets: 2 } });
  // 390: the card art only (the record's text keeps its lines on phones). 320: the art, and the record's last note and
  // refill note keep a third line below 360 (+17.2, +16.5).
  near(at(cards, 390) - at(cards, 360), 208.9 - 194.3, "카드 art 360 → 390");
  near(at(cards, 320) - at(cards, 360), 174.8 - 194.3 + 17.2 + 16.5, "카드 360 → 320");
  near(at(viewsHeight("data"), 320), 331, "조회수 at 320");
  near(at(viewsHeight("data"), 390), 359.8, "조회수 at 390");
  // The skills title keeps its second line below 384 only (#2466 ruling): 383 as 360, one line from 384 (46 → 22.9).
  const skills = skillsHeight([{ tripods: true, breakLine: false }, { tripods: true, breakLine: false }, { tripods: false, breakLine: false }]);
  assert.equal(at(pick(skills, 383), 383), at(pick(skills, 360), 360), "스킬 at 383");
  near(stepOff(skills, 383, 384), -(46 - 22.9), "스킬 제목 줄 384");
  near(stepOff(skillsHeight([]), 383, 384), -(46 - 22.9), "빈 스킬 제목 줄 384");
});

// #2466, measured on develop with the site font (the parts of each panel at 360..699): the layout changes at 481, 521
// and 521; everything else that changed with width was text wrapping, which now keeps its lines on phones.
test("the layout steps: card record slots and rank boxes at 481, record count at 521, short skill cards two a row at 592", () => {
  const record = { state: "data", observed: 3, cards: 12, sets: 2 } as const;
  const cards = cardsHeight({ count: 1, effects: true, record });
  near(stepOff(cards, 480, 481), -111, "카드: 원소 칸 2열 → 3열 (327 → 216)");
  near(stepOff(cards, 520, 521), -23.2, "카드: 기록 수가 제목 줄로 (55.2 → 32)");
  near(stepOff(cards, 551, 552), 0, "카드: 552에서는 그대로");
  // The failure line and the wait sentence sit under the same head.
  near(stepOff(cardsHeight({ count: 1, effects: true, record: { state: "failed" } }), 520, 521), -23.2, "카드 기록 실패: 머리줄");
  // Rank: two rows of boxes in each of the two metrics, 6.8 taller each from 481 (10px padding, 17px rank).
  near(stepOff(rankHeight(FULL_RANK), 480, 481), 4 * 6.8, "순위 칸 481");
  near(stepOff(rankHeight({ metrics: [{ shown: 3, waiting: true }], legend: true }), 480, 481), 6.8, "순위 한 줄 481");
  // Skills: three cards (two with tripods), one a row up to 591, two a row from 592: one 75.2 row and one 12 gap less.
  near(stepOff(skillsHeight([{ tripods: true, breakLine: false }, { tripods: true, breakLine: false }, { tripods: false, breakLine: false }]), 591, 592), -(75.2 + 12), "스킬 592");
  // A card's 부위 파괴 · 카운터 line (skillBreakLine) is a line of its own on phones: 17.1 more, on its row only.
  const lines = (breakLine: boolean) => skillsHeight([{ tripods: true, breakLine }, { tripods: false, breakLine: false }]);
  near(at(lines(true)) - at(lines(false)), 17.1, "스킬 부위 파괴 줄 (한 줄에 하나)");
  near(at(lines(true), 600) - at(lines(false), 600), 17.1, "스킬 부위 파괴 줄 (한 줄에 둘)");
  // The ark grid's steps: 360 (its title's second line below it), 430 and 636 (its ready head's rows, #2470).
  assert.deepEqual(Object.keys(arkGridHeight({ present: true, head: "ready-series", effects: 5, slots: 6, detail: true }).steps ?? {}), ["360", "430", "636"]);
});

// #2470: the ready head keeps three rows below 430, two from 430 to 635, one from 636 (sized for its longest text, which
// needs two rows from 412 and one from 614 on Windows). Measured with the efficiency line's min-height off, 320..699.
test("ark grid: the ready head's rows by width (three below 430, two to 635, one from 636)", () => {
  const grid = { present: true, effects: 5, slots: 6, detail: true } as const;
  for (const head of ["ready", "ready-series"] as const) {
    const height = arkGridHeight({ ...grid, head });
    near(stepOff(height, 429, 430), -(76.3 - 55.2), `${head} 429 → 430`);
    near(stepOff(height, 635, 636), -(55.2 - 32.6), `${head} 635 → 636`);
    assert.equal(at(pick(height, 412), 412), at(pick(height, 429), 429), `${head}: 412 as 429 (three rows)`);
    assert.equal(at(pick(height, 614), 614), at(pick(height, 635), 635), `${head}: 614 as 635 (two rows)`);
  }
  // A one-line head (not ready) does not change with the width.
  assert.deepEqual(Object.keys(arkGridHeight({ ...grid, head: "line" }).steps ?? {}), ["360"]);
  assert.deepEqual(arkGridHeight({ present: false, head: "line", effects: 0, slots: 0, detail: false }).steps, undefined);
});

/** The given height's change from one width to the next, the card art (vw) taken at the same width on both sides. */
function stepOff(height: DeferHeight, from: number, to: number) {
  return Math.round((at(pick(height, to), to) - at(pick(height, from), to)) * 10) / 10;
}
/** The CSS length that applies at a width (as the browser picks it from the panel's variables). */
function pick(height: DeferHeight, width: number): string {
  const vars = deferVars(height);
  const step = [...DEFER_STEPS].reverse().find((s) => s <= width);
  return (step && vars[`--defer-h${step}`]) || vars["--defer-h"];
}

// #2466, small phones (CI Ubuntu and Windows alike, develop): at 320 the four rank boxes keep three scope lines and the
// next-tier line three (175.5 a box), at 359 only the next-tier line (159.8); the ark grid's points go under its title.
test("small phones (below 360): the rank boxes' rows, the ark grid title, the card record's notes", () => {
  near(at(rankHeight(FULL_RANK), 320), 944.6, "순위 320");
  near(at(rankHeight(FULL_RANK), 359), 817.7 + 63.7, "순위 359");
  near(at(rankHeight(FULL_RANK), 353) - at(rankHeight(FULL_RANK), 352), -4 * (175.5 - 159.8), "순위 352 → 353");
  near(at(arkGridHeight({ present: true, head: "ready-series", effects: 5, slots: 6, detail: true }), 320), 750.3, "아크 그리드 320");
  // No grid: no points beside the title (희소 at 320: 175.5).
  near(at(arkGridHeight({ present: false, head: "line", effects: 0, slots: 0, detail: false }), 320), 175.5, "아크 그리드 (없음) 320");
  // Ubuntu drew 1003.9 at 320 (both notes on three lines); the third line is kept on every system now.
  near(at(cardsHeight({ count: 1, effects: true, record: { state: "data", observed: 3, cards: 12, sets: 2 } }), 320), 1003.9, "카드 320");
});

test("deferVars: each step whose height is not --defer-h's carries it (a step's CSS falls back to --defer-h)", () => {
  assert.deepEqual(deferVars({ at: "10px" }), { "--defer-h": "10px" });
  assert.deepEqual(deferVars({ at: "10px", steps: { 481: "8px" } }), {
    "--defer-h": "10px",
    "--defer-h481": "8px",
    "--defer-h521": "8px",
    "--defer-h552": "8px",
    "--defer-h592": "8px",
    "--defer-h636": "8px",
  });
  // A step left out keeps the height before it; one back to the first height needs no variable (the fallback).
  const vars = deferVars({ at: "10px", steps: { 384: "9px", 521: "10px" } });
  assert.equal(vars["--defer-h468"], "9px");
  assert.equal(vars["--defer-h481"], "9px");
  assert.equal(vars["--defer-h521"], undefined);
  assert.equal(vars["--defer-h636"], undefined);
});

test("the CSS has a rule for every step, falling back to --defer-h", async () => {
  const { readFileSync } = await import("node:fs");
  const css = readFileSync(new URL("../components/character/detail.module.css", import.meta.url), "utf8");
  for (const step of DEFER_STEPS)
    assert.match(
      css,
      new RegExp(`@media \\(min-width: ${step}px\\) and \\(max-width: 699px\\) \\{\\s*\\.panel\\[data-defer\\] \\{\\s*--defer-now: var\\(--defer-h${step}, var\\(--defer-h\\)\\);`),
      `${step}`,
    );
  // No rule for a step the estimates do not give.
  assert.equal([...css.matchAll(/--defer-h(\d+),/g)].length, DEFER_STEPS.length);
});

test("the height follows the data: more of a thing, a taller panel; a missing part, a shorter one", () => {
  assert.ok(at(gemsHeight([11, 0])) > at(gemsHeight([3, 0])));
  assert.ok(at(gemsHeight([])) < at(gemsHeight([1, 0])));
  assert.ok(
    at(arkGridHeight({ present: true, head: "ready", effects: 5, slots: 6, detail: true })) >
      at(arkGridHeight({ present: false, head: "line", effects: 0, slots: 0, detail: false })),
  );
  const record = { state: "data", observed: 2, cards: 4, sets: 1 } as const;
  assert.ok(at(cardsHeight({ count: 7, effects: true, record })) > at(cardsHeight({ count: 3, effects: true, record })));
  assert.ok(rankHeight(FULL_RANK).at === rankHeight("pending").at, "the rank placeholder keeps the ranked boxes");
  assert.ok(at(rankHeight("not-observed")) < at(rankHeight("excluded")));
  assert.ok(at(engravingsHeight({ head: true, count: 5, bonus: true })) > at(engravingsHeight({ head: true, count: 1, bonus: false })));
  assert.ok(at(arkPassiveHeight({ present: true, nodes: [0, 2, 0] })) > at(arkPassiveHeight({ present: true, nodes: [] })));
  assert.ok(at(viewsHeight("pending")) < at(viewsHeight("data")));
  assert.ok(at(skillsHeight(undefined)) < at(skillsHeight([{ tripods: true, breakLine: false }])));
});

test("card record states: the placeholder keeps the filled shape, paused is one line", () => {
  const with_ = (record: Parameters<typeof cardsHeight>[0]["record"]) => at(cardsHeight({ count: 3, effects: true, record }));
  assert.equal(with_({ state: "pending" }), with_({ state: "data", observed: 1, cards: 1, sets: 1 }));
  assert.ok(with_({ state: "paused" }) < with_({ state: "failed" }));
  assert.ok(with_({ state: "failed" }) < with_({ state: "pending" }));
});

// Drawn at 360 on the mock 기록한도 (one card, its set line): the record's failure line or its two-line wait sentence
// (e2e/regression/rate-limit-wait-sentence.spec.mjs, #2456).
test("card record failed and rate-limited: within 1px of the drawn panel at 360", () => {
  const with_ = (record: Parameters<typeof cardsHeight>[0]["record"]) => at(cardsHeight({ count: 1, effects: true, record }));
  near(with_({ state: "failed" }), 560.9, "카드 기록 실패");
  near(with_({ state: "limited" }), 579.5, "카드 기록 요청 한도");
});
