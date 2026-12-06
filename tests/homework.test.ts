import assert from "node:assert/strict";
import test from "node:test";
import {
  GOLD_CHARACTERS,
  MEMO_MAX,
  addCharacters,
  characterCheckState,
  moveCharacter,
  moveRaid,
  orderByNames,
  raidProgress,
  removeCharacter,
  tableRaids,
  toggleMain,
  nextCleared,
  raidCheckState,
  setCharacterCleared,
  setRaidCleared,
  STORAGE_KEY,
  autoRaids,
  eligibleModes,
  characterGold,
  emptyState,
  modeOf,
  unsettledModes,
  nextReset,
  parseState,
  rollWeek,
  rosterSummary,
  serializeState,
  weekStart,
} from "../lib/tools/homework";
import { RAID_DATA } from "../lib/tools/raid-rewards";

const kst = (iso: string) => Date.parse(`${iso}+09:00`);

test("the homework week starts on Wednesday 06:00 KST", () => {
  // 2026-10-07 is a Wednesday.
  assert.equal(weekStart(kst("2026-10-07T06:00:00")), kst("2026-10-07T06:00:00"));
  assert.equal(weekStart(kst("2026-10-07T05:59:59")), kst("2026-09-30T06:00:00"));
  assert.equal(weekStart(kst("2026-10-09T15:00:00")), kst("2026-10-07T06:00:00"));
  assert.equal(weekStart(kst("2026-10-14T05:00:00")), kst("2026-10-07T06:00:00"));
  assert.equal(nextReset(kst("2026-10-09T15:00:00")), kst("2026-10-14T06:00:00"));
});

test("auto raids pick the three best known modes for the level", () => {
  const at1730 = autoRaids(1730).map((r) => `${r.raidId}/${r.difficulty}`);
  // 종막 하드 48,000 > 세르카 하드 44,000 (빈 정보 전수표 E4, 10-12) > 지평의 성당
  // 2단계 40,000.
  assert.deepEqual(at1730, ["kazeros-final/HARD", "serka/HARD", "horizon-cathedral/STAGE_2"]);
  // Unsettled gold is never auto-picked, singles and extremes neither.
  assert.ok(
    autoRaids(1780).every(
      (r) => modeOf(r)?.status !== "UNVERIFIED" && r.difficulty !== "SINGLE",
    ),
  );
  assert.ok(autoRaids(1780).every((r) => !r.raidId.endsWith("extreme")));
  assert.deepEqual(autoRaids(1400), [], "too low for any gold raid with a settled value");
});

test("only six characters get gold, highest level first", () => {
  const roster = Array.from({ length: 8 }, (_, i) => ({
    name: `캐릭${i}`,
    server: "루페온",
    className: "블레이드",
    itemLevel: 1700 + i,
  }));
  const state = addCharacters(emptyState(0), roster);
  assert.equal(state.characters.filter((c) => c.gold).length, GOLD_CHARACTERS);
  assert.equal(state.characters[0].name, "캐릭7");
  assert.equal(state.characters.at(-1)!.gold, false);
  assert.equal(addCharacters(state, roster).characters.length, 8, "no duplicates");
});

test("gold counts cleared gates, subtracts bought bonus rewards", () => {
  const [character] = addCharacters(emptyState(0), [
    { name: "기준캐릭터A", server: "루페온", className: "블레이드", itemLevel: 1730 },
  ]).characters;
  // 종막 하드: 16,000 + 32,000, bonus 5,120 + 10,240.
  const finalHard = character.raids[0];
  finalHard.cleared = [true, false];
  finalHard.more = [true, false];
  const gold = characterGold(character);
  assert.equal(gold.earned, 16000 - 5120);
  assert.equal(gold.possible, 48000 - 5120 + 44000 + 40000);
  assert.equal(gold.possibleBound, 40000, "지평의 성당 is all bound");
  assert.equal(gold.moreSpent, 5120);
  // A non-gold character earns nothing but still pays for its bonus rewards.
  const nonGold = characterGold({ ...character, gold: false });
  assert.equal(nonGold.possible, -5120);
  assert.equal(nonGold.earned, -5120);
  assert.equal(nonGold.moreSpent, 5120);
  // Ticking a bonus on a gate that is not cleared yet only lowers the plan.
  finalHard.cleared = [false, false];
  const planned = characterGold({ ...character, gold: false });
  assert.equal(planned.possible, -5120);
  assert.equal(planned.earned, 0);
  assert.equal(planned.moreSpent, 0);
});

test("bonus rewards are paid from bound gold first (notice 13148)", () => {
  const [character] = addCharacters(emptyState(0), [
    { name: "사막", server: "루페온", className: "바드", itemLevel: 1700 },
  ]).characters;
  // 4막 노말 1관문: 10,000 (5,000 bound) + bonus 3,200 → bound 1,800, tradable 5,000.
  character.raids = [{ raidId: "kazeros-act4", difficulty: "NORMAL", cleared: [true, false], more: [true, false] }];
  const gold = characterGold(character);
  assert.equal(gold.earned, 6800);
  assert.equal(gold.earnedBound, 1800);
  assert.equal(gold.earned - gold.earnedBound, 5000);
  // A bonus larger than the bound part takes the rest from tradable gold.
  character.raids = [{ raidId: "kazeros-act4", difficulty: "NORMAL", cleared: [false, true], more: [false, true] }];
  const g2 = characterGold(character);
  assert.equal(g2.earnedBound, 8500 - 5440);
  assert.equal(g2.earned - g2.earnedBound, 8500);
});

test("unknown gold is counted separately, never as zero gold earned", () => {
  const [character] = addCharacters(emptyState(0), [
    { name: "벨가", server: "루페온", className: "바드", itemLevel: 1780 },
  ]).characters;
  // A mode with no value yet (every mode has one today, so one is emptied
  // here): its gates count as unknown, not 0G.
  const valtan = modeOf({ raidId: "valtan", difficulty: "NORMAL" })!;
  const kept = valtan.gates;
  valtan.gates = kept.map((g) => ({ ...g, gold: null, boundGold: null }));
  try {
    character.raids = [{ raidId: "valtan", difficulty: "NORMAL", cleared: [true, true], more: [false, false] }];
    const gold = characterGold(character);
    assert.equal(gold.earned, 0);
    assert.equal(gold.unknownGates, 2);
  } finally {
    valtan.gates = kept;
  }
});

test("single modes never enter the homework, so their item-level cap never applies", () => {
  // 공식 가이드 "싱글 모드"(2026-09-23): 싱글은 적정 레벨을 넘으면 골드가 제한된다.
  // The homework only offers normal/hard/… modes, so a single never counts.
  for (const level of [1600, 1640, 1700, 1780])
    assert.ok(eligibleModes(level).every(({ mode }) => mode.difficulty !== "SINGLE"), String(level));
  assert.ok(autoRaids(1720).every((plan) => plan.difficulty !== "SINGLE"));
});

test("old legion raids pay their measured gates (M7)", () => {
  const [character] = addCharacters(emptyState(0), [
    { name: "아브", server: "루페온", className: "바드", itemLevel: 1560 },
  ]).characters;
  character.raids = [{ raidId: "abrelshud", difficulty: "HARD", cleared: [true, true, false, false], more: [false, false, false, false] }];
  const gold = characterGold(character);
  assert.equal(gold.possible, 5600);
  assert.equal(gold.earned, 2400);
  assert.equal(gold.earnedBound, 2400);
  assert.equal(gold.unknownGates, 0);
});

test("a new week clears progress but keeps the setup", () => {
  const state = addCharacters(emptyState(kst("2026-10-09T12:00:00")), [
    { name: "기준캐릭터A", server: "루페온", className: "블레이드", itemLevel: 1730 },
  ]);
  state.characters[0].raids[0].cleared = [true, true];
  assert.equal(rollWeek(state, kst("2026-10-13T12:00:00")), state, "same week untouched");
  const next = rollWeek(state, kst("2026-10-14T06:00:00"));
  assert.deepEqual(next.characters[0].raids[0].cleared, [false, false]);
  assert.equal(next.characters[0].raids.length, 3);
  assert.equal(rosterSummary(next).gatesDone, 0);
});

test("stored state is parsed defensively", () => {
  const now = kst("2026-10-09T12:00:00");
  assert.equal(parseState(null, now).characters.length, 0);
  assert.equal(parseState("{bad json", now).characters.length, 0);
  assert.equal(parseState(JSON.stringify({ version: 2 }), now).characters.length, 0);
  const stored = JSON.stringify({
    version: 1,
    week: weekStart(now),
    characters: [
      { name: "A", server: "", className: "", itemLevel: 1730, gold: true, raids: [
        { raidId: "kazeros-final", difficulty: "HARD", cleared: [true, false], more: [false, false] },
        { raidId: "removed-raid", difficulty: "HARD", cleared: [true], more: [false] },
        { raidId: "kazeros-final", difficulty: "NORMAL", cleared: [true], more: [false] },
      ] },
      { nope: true },
    ],
  });
  const state = parseState(stored, now);
  assert.equal(state.characters.length, 1);
  assert.equal(state.characters[0].raids.length, 1, "unknown raid and wrong gate count dropped");
});

test("기준캐릭터A roster weekly total (web #270, 계산 검증)", () => {
  // 계산 검증 02:45: 401,100G for the top six characters.
  const roster = [
    ["기준캐릭터A", 1770],
    ["원정대캐릭터B", 1723.33],
    ["원정대캐릭터C", 1704.33],
    ["원정대캐릭터D", 1585],
    ["원정대캐릭터E", 1585],
    ["원정대캐릭터F", 1556.67],
  ].map(([name, itemLevel]) => ({ name: String(name), server: "루페온", className: "", itemLevel: Number(itemLevel) }));
  const state = addCharacters(emptyState(0), roster);
  const totals = state.characters.map((c) => characterGold(c).possible);
  assert.deepEqual(totals, [166000, 110000, 84000, 14600, 14600, 11900]);
  assert.equal(rosterSummary(state).possible, 401100);
  // Every pick is settled; nothing unsettled could replace one.
  assert.deepEqual(unsettledModes(state.characters), []);
  // 1,612: 카멘·상아탑 노말 are settled since 10-12 (공식 13148), so nothing
  // unsettled could replace a pick there either.
  const [low] = addCharacters(emptyState(0), [{ name: "카멘", server: "", className: "", itemLevel: 1612 }]).characters;
  assert.deepEqual(unsettledModes([low]), []);
});

test("equal gold picks the newer raid (#277 P2)", () => {
  // 원정대캐릭터B 1,723.33: 종막 노말 and 세르카 노말 both pay 32,000 at entry 1,710.
  const picks = autoRaids(1723.33).map((r) => `${r.raidId}/${r.difficulty}`);
  assert.deepEqual(picks, ["horizon-cathedral/STAGE_2", "kazeros-act4/HARD", "serka/NORMAL"]);
});

test("moving a raid reorders the stored list, and gold follows the order (사용자 14:44)", () => {
  const now = Date.parse("2026-10-11T03:00:00Z");
  const state = addCharacters(emptyState(now), [
    { name: "순서", server: "루페온", className: "블래스터", itemLevel: 1730 },
  ]);
  const before = state.characters[0];
  assert.ok(before.raids.length >= 3);
  const extra = { ...before, raids: [...before.raids, { ...before.raids[0], raidId: "behemoth", difficulty: "NORMAL" as const }] };
  // Last raid to the top: it is now among the first three and pays gold; the
  // previous third does not.
  const moved = moveRaid(extra, extra.raids.length - 1, 0);
  assert.equal(moved.raids[0].raidId, "behemoth");
  assert.deepEqual(moved.raids.slice(1).map((r) => r.raidId), extra.raids.slice(0, -1).map((r) => r.raidId));
  // Out of range or no-op: unchanged (same object).
  assert.equal(moveRaid(extra, 0, 0), extra);
  assert.equal(moveRaid(extra, -1, 2), extra);
  assert.equal(moveRaid(extra, 0, 99), extra);
  // Stored as is: the order survives a save and load (no new field, version 1).
  const saved = JSON.stringify({ ...state, characters: [moved] });
  const loaded = parseState(saved, now);
  assert.deepEqual(loaded.characters[0].raids.map((r) => r.raidId), moved.raids.map((r) => r.raidId));
  assert.equal(STORAGE_KEY, "loakraken-homework");
});

test("전체 체크: raid and character tri-state, and bulk ticks keep bonus choices", () => {
  const now = Date.parse("2026-10-11T03:00:00Z");
  const c = addCharacters(emptyState(now), [{ name: "체크", server: "루페온", className: "블래스터", itemLevel: 1730 }]).characters[0];
  const raid = { ...c.raids[0], more: c.raids[0].more.map((_, i) => i === 0) };
  assert.equal(raidCheckState(raid), "none");
  const partly = { ...raid, cleared: raid.cleared.map((_, i) => i === 0) };
  assert.equal(raidCheckState(partly), raid.cleared.length > 1 ? "some" : "all");
  const all = setRaidCleared(partly, nextCleared(raidCheckState(partly)));
  assert.equal(raidCheckState(all), "all");
  assert.deepEqual(all.more, raid.more, "bonus choices stay");
  assert.equal(raidCheckState(setRaidCleared(all, nextCleared("all"))), "none");

  const mixed = { ...c, raids: [all, ...c.raids.slice(1)] };
  assert.equal(characterCheckState(mixed), "some");
  assert.equal(characterCheckState(setCharacterCleared(mixed, true)), "all");
  assert.equal(characterCheckState(setCharacterCleared(mixed, false)), "none");
  assert.equal(characterCheckState({ ...c, raids: [] }), "none");
});

/* N31: character order, 표 보기 / 카드 보기, account memo ------------------- */

const n31Now = Date.parse("2026-12-05T03:00:00Z");
const n31Roster = () =>
  addCharacters(emptyState(n31Now), [
    { name: "첫째", server: "루페온", className: "블래스터", itemLevel: 1730 },
    { name: "둘째", server: "루페온", className: "바드", itemLevel: 1700 },
    { name: "셋째", server: "루페온", className: "소서리스", itemLevel: 1640 },
  ]);

test("N31: homework saved before the new fields loads unchanged (no new keys, same text back)", () => {
  // Saved as the tool wrote it before N31: version, week, characters only, with
  // a tick and a bonus choice in it.
  const roster = n31Roster();
  const ticked = {
    ...roster,
    characters: roster.characters.map((c, i) =>
      i === 0 ? { ...c, raids: [setRaidCleared(c.raids[0], true), ...c.raids.slice(1)] } : c,
    ),
  };
  const old = JSON.stringify({ version: 1, week: ticked.week, characters: ticked.characters });
  const loaded = parseState(old, n31Now);
  assert.deepEqual(Object.keys(loaded), ["version", "week", "characters"]);
  assert.equal(JSON.stringify(loaded), old, "saved back byte for byte");
  assert.equal(loaded.view, undefined, "no view: the screen reads it as cards");
  assert.equal(loaded.memo, undefined);
  // An older week still resets the ticks and nothing else, as before.
  const lastWeek = parseState(JSON.stringify({ version: 1, week: ticked.week - 7 * 86400_000, characters: ticked.characters }), n31Now);
  assert.deepEqual(Object.keys(lastWeek), ["version", "week", "characters"]);
  assert.equal(raidCheckState(lastWeek.characters[0].raids[0]), "none");
});

test("N31: view and memo are kept when well-formed, dropped or cut when not", () => {
  const roster = n31Roster();
  const save = (extra: Record<string, unknown>) => JSON.stringify({ ...roster, ...extra });
  const table = parseState(save({ view: "table", memo: "하드 먼저" }), n31Now);
  assert.equal(table.view, "table");
  assert.equal(table.memo, "하드 먼저");
  assert.equal(parseState(save({ view: "cards" }), n31Now).view, "cards");
  // Unknown values read as if never saved.
  const odd = parseState(save({ view: "grid", memo: 42 }), n31Now);
  assert.equal("view" in odd, false);
  assert.equal("memo" in odd, false);
  assert.equal(parseState(save({ memo: "가".repeat(MEMO_MAX + 50) }), n31Now).memo?.length, MEMO_MAX);
  // A new week clears the ticks but keeps the view and the memo.
  const next = rollWeek(table, n31Now + 7 * 86400_000);
  assert.equal(next.view, "table");
  assert.equal(next.memo, "하드 먼저");
});

test("N31: a save read back and saved again is the same text, whatever order the screen set the fields in", () => {
  // Memo typed first, 표 보기 after: the screen's state has memo before view.
  const roster = n31Roster();
  const typed = { ...{ ...roster, memo: "하드 먼저" }, view: "table" as const };
  assert.deepEqual(Object.keys(typed).slice(-2), ["memo", "view"], "the order this test is about");
  const text = serializeState(typed);
  // Another tab reads it and saves it back: no different text, so no storage event back.
  assert.equal(serializeState(parseState(text, n31Now)), text);
  assert.deepEqual(parseState(text, n31Now), { ...roster, view: "table", memo: "하드 먼저" });
  // Saved before N31: the same text as before.
  const old = JSON.stringify({ version: 1, week: roster.week, characters: roster.characters });
  assert.equal(serializeState(parseState(old, n31Now)), old);
  assert.equal(serializeState(roster), old);
});

test("N31: moving a character reorders the stored roster and survives a save", () => {
  const state = n31Roster();
  const names = (s: { characters: { name: string }[] }) => s.characters.map((c) => c.name);
  const moved = moveCharacter(state, 0, 2);
  assert.deepEqual(names(moved), ["둘째", "셋째", "첫째"]);
  // Gold stays with the character, not the position.
  assert.deepEqual(moved.characters.map((c) => c.gold), [true, true, true]);
  assert.equal(moveCharacter(state, 1, 1), state);
  assert.equal(moveCharacter(state, -1, 0), state);
  assert.equal(moveCharacter(state, 0, 3), state);
  assert.deepEqual(names(parseState(JSON.stringify(moved), n31Now)), ["둘째", "셋째", "첫째"]);
});

test("N31: a reorder list's names are taken only when they still match the roster (codex #2377)", () => {
  const { characters } = n31Roster();
  const names = (list: { name: string }[] | null) => list?.map((c) => c.name) ?? null;
  assert.deepEqual(names(orderByNames(characters, ["셋째", "첫째", "둘째"])), ["셋째", "첫째", "둘째"]);
  // A character removed (or added) while the list was held, an unknown name, a name twice: refused.
  assert.equal(orderByNames(characters.slice(0, 2), ["셋째", "첫째", "둘째"]), null);
  assert.equal(orderByNames(characters, ["첫째", "둘째"]), null);
  assert.equal(orderByNames(characters, ["첫째", "둘째", "넷째"]), null);
  assert.equal(orderByNames(characters, ["첫째", "첫째", "둘째"]), null);
});

test("N31: 표 보기 columns are the planned raids, once each, in the raid data's order", () => {
  const state = n31Roster();
  const columns = tableRaids(state.characters).map((r) => r.id);
  const planned = new Set(state.characters.flatMap((c) => c.raids.map((p) => p.raidId)));
  assert.deepEqual(columns, RAID_DATA.raids.map((r) => r.id).filter((id) => planned.has(id)));
  assert.equal(new Set(columns).size, columns.length);
  // A raid nobody plans has no column; none planned, no columns.
  const dropped = state.characters.map((c) => ({ ...c, raids: c.raids.filter((p) => p.raidId !== columns[0]) }));
  assert.equal(tableRaids(dropped).some((r) => r.id === columns[0]), false);
  assert.deepEqual(tableRaids([]), []);
});

/* N28: 대표 캐릭터, 레이드별 완료 / 대상 ---------------------------------- */

test("N28: a save without 대표 loads and saves back unchanged; 대표 is kept only while that character is in the roster", () => {
  const roster = n31Roster();
  const old = serializeState(roster);
  const loaded = parseState(old, n31Now);
  assert.equal("main" in loaded, false);
  assert.equal(serializeState(loaded), old, "no new key, same text");

  const save = (main: unknown) => JSON.stringify({ ...roster, memo: "메모", main });
  const kept = parseState(save("둘째"), n31Now);
  assert.equal(kept.main, "둘째");
  // Keys in the reading order, so another tab saving it back writes the same text.
  assert.equal(serializeState(parseState(serializeState(kept), n31Now)), serializeState(kept));
  assert.deepEqual(Object.keys(JSON.parse(serializeState(kept))), ["version", "week", "characters", "memo", "main"]);
  for (const odd of ["없는캐릭", 7, null, ""]) assert.equal("main" in parseState(save(odd), n31Now), false, String(odd));
  // A new week clears ticks, not the 대표.
  assert.equal(rollWeek(kept, n31Now + 7 * 86400_000).main, "둘째");
});

test("N28: 대표 is one character at a time: pressing another moves it, pressing it again clears it", () => {
  const roster = n31Roster();
  const first = toggleMain(roster, "첫째");
  assert.equal(first.main, "첫째");
  assert.equal(toggleMain(first, "셋째").main, "셋째");
  const cleared = toggleMain(first, "첫째");
  assert.equal("main" in cleared, false, "the key is gone, not left undefined");
  assert.equal(serializeState(cleared), serializeState(roster));
  assert.equal(toggleMain(first, "없는캐릭"), first, "a name not in the roster changes nothing");
});

test("N28: removing the 대표 character clears it; removing another keeps it", () => {
  const roster = toggleMain(n31Roster(), "둘째");
  const withoutSecond = removeCharacter(roster, 1);
  assert.deepEqual(withoutSecond.characters.map((c) => c.name), ["첫째", "셋째"]);
  assert.equal("main" in withoutSecond, false);
  const withoutFirst = removeCharacter(roster, 0);
  assert.equal(withoutFirst.main, "둘째");
  assert.deepEqual(withoutFirst.characters.map((c) => c.name), ["둘째", "셋째"]);
  assert.equal(removeCharacter(roster, 9), roster, "out of range: unchanged");
});

test("N28: 레이드별 완료 / 대상 counts characters per raid and difficulty, in the raid data's order", () => {
  const raid = RAID_DATA.raids.find((r) => r.modes.length >= 2)!;
  const other = RAID_DATA.raids.find((r) => r.id !== raid.id)!;
  const [a, b] = raid.modes;
  const plan = (r: typeof raid, mode: (typeof raid.modes)[number], cleared: (i: number) => boolean) => ({
    raidId: r.id,
    difficulty: mode.difficulty,
    cleared: mode.gates.map((_, i) => cleared(i)),
    more: mode.gates.map(() => false),
  });
  const all = () => true;
  const none = () => false;
  const firstGate = (i: number) => i === 0;
  const characters = [
    { raids: [plan(raid, a, all), plan(other, other.modes[0], none)] },
    { raids: [plan(raid, a, none)] },
    { raids: [plan(raid, b, all)] },
    { raids: [plan(raid, a, a.gates.length > 1 ? firstGate : none)] }, // some gates: not done
    { raids: [] },
  ];
  const rows = raidProgress(characters).map((r) => `${r.raid.id}/${r.difficulty} ${r.done}/${r.planned}`);
  const expected = [
    { at: [RAID_DATA.raids.indexOf(raid), 0], row: `${raid.id}/${a.difficulty} 1/3` },
    { at: [RAID_DATA.raids.indexOf(raid), 1], row: `${raid.id}/${b.difficulty} 1/1` },
    { at: [RAID_DATA.raids.indexOf(other), 0], row: `${other.id}/${other.modes[0].difficulty} 0/1` },
  ]
    .sort((x, y) => x.at[0] - y.at[0] || x.at[1] - y.at[1])
    .map((x) => x.row);
  assert.deepEqual(rows, expected);
  assert.deepEqual(raidProgress([]), []);

  // The same check state as the Summary's 레이드 count.
  const roster = n31Roster();
  const ticked = {
    ...roster,
    characters: roster.characters.map((c, i) => (i === 0 ? setCharacterCleared(c, true) : c)),
  };
  const progress = raidProgress(ticked.characters);
  const summary = rosterSummary(ticked);
  assert.equal(progress.reduce((n, r) => n + r.done, 0), summary.raidsDone);
  assert.equal(progress.reduce((n, r) => n + r.planned, 0), summary.raids);
});
