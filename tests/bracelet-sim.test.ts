import assert from "node:assert/strict";
import test from "node:test";
import { BRACELET_T4, checkBraceletData } from "../lib/tools/bracelet-t4";
import {
  KIND_CAP,
  MAIN_STAT,
  TICKETS,
  VITALITY,
  choose,
  convert,
  drawCount,
  drawLine,
  effectGroup,
  fixedChoices,
  grant,
  randomFixed,
  seeded,
  start,
  toggleLock,
  type Grade,
  type Kind,
  type Line,
} from "../lib/tools/bracelet-sim";

// T4 팔찌 효과 시뮬레이터 core against the official table (계산 검증 11-30 20:55 test bar): seeded ≥ 10⁶ draws, each
// observed count within ±4σ of the table's, plus the cap, duplicate, fixed, lock and 재변환권 invariants.
const N = 1_000_000;

/** Every key's count within ±4σ of N·p (binomial σ = √(N·p·(1−p))). */
function within4Sigma(counts: Map<string, number>, expected: Record<string, number>, n: number, what: string) {
  for (const [key, p] of Object.entries(expected)) {
    const got = counts.get(key) ?? 0;
    const sigma = Math.sqrt(n * p * (1 - p));
    assert.ok(Math.abs(got - n * p) <= 4 * sigma + 1e-9, `${what} ${key}: ${got} vs ${(n * p).toFixed(1)} ± ${(4 * sigma).toFixed(1)}`);
  }
  for (const key of counts.keys()) assert.ok(key in expected, `${what}: unexpected ${key}`);
}
const tally = (n: number, draw: () => string) => {
  const counts = new Map<string, number>();
  for (let i = 0; i < n; i++) {
    const k = draw();
    counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  return counts;
};

test("bracelet table: the rules the simulator reads (the #740 table, matched row for row to 계산 검증's 11-30 copy)", () => {
  assert.deepEqual(checkBraceletData(BRACELET_T4), []);
  const r = BRACELET_T4.rules;
  assert.deepEqual(r.fixedEffectCount, [{ count: 1, percent: 65 }, { count: 2, percent: 35 }]);
  assert.deepEqual(r.grantedEffectCount.relic, [{ count: 1, percent: 75 }, { count: 2, percent: 25 }]);
  assert.deepEqual(r.grantedEffectCount.ancient, [{ count: 2, percent: 75 }, { count: 3, percent: 25 }]);
  assert.deepEqual(r.kindPercent, { base: 35, combatStat: 35, special: 30 });
  assert.deepEqual(r.maxPerKind, { base: 2, combatStat: 2, special: 5 });
  assert.equal(r.excludedRenormalized, true);
  assert.equal(BRACELET_T4.special.relic.length, 99);
  assert.equal(BRACELET_T4.special.ancient.length, 99);
  assert.equal(BRACELET_T4.source.date, "2025-12-30");
});

test("line counts: fixed 1/2 at 65/35, granted 유물 1/2 and 고대 2/3 at 75/25 (10⁶ draws each, ±4σ)", () => {
  const rng = seeded(1);
  within4Sigma(tally(N, () => String(drawCount("relic", "fixed", rng))), { 1: 0.65, 2: 0.35 }, N, "fixed");
  within4Sigma(tally(N, () => String(drawCount("relic", "grant", rng))), { 1: 0.75, 2: 0.25 }, N, "relic grant");
  within4Sigma(tally(N, () => String(drawCount("ancient", "grant", rng))), { 2: 0.75, 3: 0.25 }, N, "ancient grant");
});

test("first line: kind 35/35/30, then each stat and special effect at its shown chance (10⁶, ±4σ)", () => {
  const rng = seeded(2);
  const lines: Line[] = [];
  for (let i = 0; i < N; i++) lines.push(drawLine("ancient", "grant", [], rng));
  within4Sigma(tally(N, (() => { let i = 0; return () => lines[i++].kind; })()), { basic: 0.35, combat: 0.35, special: 0.3 }, N, "kind");
  const of = (kind: Kind) => lines.filter((l) => l.kind === kind);
  const combat = of("combat");
  within4Sigma(tally(combat.length, (() => { let i = 0; return () => combat[i++].name; })()),
    Object.fromEntries(BRACELET_T4.rules.combatStats.map((k) => [k, 1 / 6])), combat.length, "combat stat");
  const basic = of("basic");
  within4Sigma(tally(basic.length, (() => { let i = 0; return () => basic[i++].name; })()), { [MAIN_STAT]: 0.5, [VITALITY]: 0.5 }, basic.length, "basic stat");
  const special = of("special");
  within4Sigma(tally(special.length, (() => { let i = 0; return () => special[i++].name; })()),
    Object.fromEntries(BRACELET_T4.special.ancient.map((r) => [r.text, (r.grantedPercent ?? 0) / 100])), special.length, "special effect");
  // A stat's band at its official chance (combat and 체력, 고대 ranges).
  within4Sigma(tally(combat.length, (() => { let i = 0; return () => combat[i++].range!.join("-"); })()),
    Object.fromEntries(BRACELET_T4.combatStat.map((b) => [b.ancient.join("-"), b.percent / 100])), combat.length, "combat band");
  const hp = basic.filter((l) => l.name === VITALITY);
  within4Sigma(tally(hp.length, (() => { let i = 0; return () => hp[i++].range!.join("-"); })()),
    Object.fromEntries(BRACELET_T4.vitality.map((b) => [b.ancient.join("-"), b.percent / 100])), hp.length, "체력 band");
});

test("renormalising: a taken stat is excluded, a full kind is excluded (10⁶, ±4σ)", () => {
  const rng = seeded(3);
  const crit: Line = { kind: "combat", group: "치명", name: "치명", range: [61, 66] };
  // 치명 taken: the other five combat stats at 1/5 each; kinds unchanged (combat is not full).
  const lines: Line[] = [];
  for (let i = 0; i < N; i++) lines.push(drawLine("relic", "grant", [crit], rng));
  const combat = lines.filter((l) => l.kind === "combat");
  within4Sigma(tally(combat.length, (() => { let i = 0; return () => combat[i++].name; })()),
    Object.fromEntries(BRACELET_T4.rules.combatStats.filter((k) => k !== "치명").map((k) => [k, 1 / 5])), combat.length, "combat without 치명");
  // Combat full (2 lines): basic 35/65, special 30/65.
  const swift: Line = { kind: "combat", group: "신속", name: "신속", range: [61, 66] };
  within4Sigma(tally(N, () => drawLine("relic", "grant", [crit, swift], rng).kind), { basic: 35 / 65, special: 30 / 65 }, N, "kinds with combat full");
});

test("fixed lines: no grant-only effect, each special effect at its fixed chance (10⁶, ±4σ)", () => {
  const rng = seeded(4);
  const rows = BRACELET_T4.special.relic;
  assert.ok(rows.some((r) => r.fixedPercent === null), "the table has grant-only effects");
  const special: Line[] = [];
  for (let i = 0; i < N; i++) {
    const line = drawLine("relic", "fixed", [], rng);
    if (line.kind === "special") special.push(line);
  }
  within4Sigma(tally(special.length, (() => { let i = 0; return () => special[i++].name; })()),
    Object.fromEntries(rows.filter((r) => r.fixedPercent !== null).map((r) => [r.text, r.fixedPercent! / 100])), special.length, "fixed special");
});

/** Lines of a bracelet keep every rule: caps, no duplicate effect. */
function assertRules(lines: readonly Line[], label: string) {
  for (const kind of ["basic", "combat", "special"] as Kind[])
    assert.ok(lines.filter((l) => l.kind === kind).length <= KIND_CAP[kind], `${label}: ${kind} over its cap`);
  const groups = lines.map((l) => l.group);
  assert.equal(new Set(groups).size, groups.length, `${label}: a duplicate effect`);
}

test("invariants over 20,000 simulated bracelets: caps, no duplicates, fixed and locked lines never change, 재변환권", () => {
  for (let seed = 1; seed <= 20_000; seed++) {
    const rng = seeded(seed);
    const grade: Grade = seed % 2 ? "relic" : "ancient";
    const fixed = randomFixed(grade, rng);
    let s = grant(start(grade, fixed), rng);
    assertRules([...s.fixed, ...s.granted], `seed ${seed} grant`);
    assert.ok(grade === "relic" ? s.granted.length <= 2 : s.granted.length >= 2 && s.granted.length <= 3);
    // Lock the first granted line, convert until tries and tickets run out, taking the new lines each time.
    s = toggleLock(s, 0);
    const lockedLine = s.granted[0];
    let converts = 0;
    while (s.triesLeft > 0 || s.ticketsLeft > 0) {
      const before = s.sillingSpent;
      const byTicket = s.triesLeft === 0;
      s = convert(s, rng);
      assert.equal(s.sillingSpent - before, byTicket ? 0 : 60_000, "a 재변환권 convert costs no 실링");
      assert.deepEqual(s.pending![0], lockedLine, "a locked line stays");
      assertRules([...s.fixed, ...s.pending!], `seed ${seed} convert ${converts}`);
      s = choose(s, true);
      assert.deepEqual(s.fixed, fixed, "fixed lines never change");
      converts++;
    }
    // 4 tries (1 grant + 3 converts) and, for 고대 only, 3 more converts by ticket.
    assert.equal(converts, 3 + TICKETS[grade]);
    assert.equal(s.ticketsSpent, TICKETS[grade]);
    assert.equal(s.sillingSpent, 4 * 60_000);
    assert.throws(() => convert(s, rng), /no tries or tickets left/);
  }
});

test("fixed choices (the screen's pickers): every stat and every special effect with a fixed chance, nothing grant-only", () => {
  for (const grade of ["relic", "ancient"] as Grade[]) {
    const choices = fixedChoices(grade);
    const fixedRows = BRACELET_T4.special[grade].filter((r) => (r.fixedPercent ?? 0) > 0);
    assert.equal(choices.length, 2 + 6 + fixedRows.length);
    assert.deepEqual(choices.filter((l) => l.kind === "special").map((l) => l.name), fixedRows.map((r) => r.text));
    assert.ok(choices.every((l) => l.range === null));
    const keys = choices.map((l) => `${l.kind}:${l.name}`);
    assert.equal(new Set(keys).size, keys.length, "one key per choice");
    // A copy each time: editing one never touches the shared list.
    choices[0].name = "x";
    assert.notEqual(fixedChoices(grade)[0].name, "x");
  }
});

test("keep the old lines after a convert; same seed, same bracelet", () => {
  const a = grant(start("ancient", randomFixed("ancient", seeded(9)), { tries: 4, silling: 1 }), seeded(10), { tries: 4, silling: 1 });
  const b = choose(convert(a, seeded(11)), false);
  assert.deepEqual(b.granted, a.granted, "kept the old lines");
  assert.equal(b.pending, null);
  assert.deepEqual(grant(start("ancient", []), seeded(5)).granted, grant(start("ancient", []), seeded(5)).granted);
  assert.equal(effectGroup("공격 및 이동 속도가 4% 증가한다."), effectGroup("공격 및 이동 속도가 6% 증가한다."));
  assert.notEqual(effectGroup("공격 및 이동 속도가 4% 증가한다."), effectGroup("시드 등급 이하 몬스터에게 주는 피해가 4% 증가한다."));
});
