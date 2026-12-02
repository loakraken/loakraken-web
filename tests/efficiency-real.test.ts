import assert from "node:assert/strict";
import test from "node:test";
import { BOSS_LEVELS_PER_PERCENT, CHARACTER_UNREADABLE_TEXT, arkGridRealView, bossLevel, braceletRealView, type ArkGridRealView } from "../lib/character/efficiency-real";

type ReadyLine = Extract<ArkGridRealView, { state: "ready" }>["lines"][number];

const arkOk = {
  status: "OK" as const,
  reasonCode: null,
  reason: null,
  percent: 4.67,
  optionsPercent: 3.21,
  pointsPercent: 1.41,
  options: [
    { name: "공격력", level: 28, inGamePercent: 1.02, percent: 0.99 },
    { name: "보스 피해", level: 4, inGamePercent: null, percent: null },
  ],
  series: [
    { series: "질서", percent: 2.66, optionsPercent: 1.8, pointsPercent: 0.85, options: [] },
    { series: "혼돈", percent: null, optionsPercent: null, pointsPercent: null, options: [] },
  ],
  ruleVersion: "ark-grid-real-v1",
};
const arkUnsupported = (reasonCode: string) => ({
  ...arkOk,
  status: "UNSUPPORTED" as const,
  reasonCode,
  percent: null,
  optionsPercent: null,
  pointsPercent: null,
  options: [],
  series: [],
});

test("아크 그리드 실 효율: total, parts, series with a value, option lines", () => {
  assert.deepEqual(arkGridRealView(arkOk, true), {
    state: "ready",
    total: "+4.67%",
    parts: "젬 옵션 +3.21% · 코어 포인트 +1.41%",
    // 보스 피해 환산 Lv (X2): the total × 12.
    bossLevel: "56.04",
    series: [{ label: "질서", percent: "+2.66%" }],
    lines: [
      { name: "공격력", level: 28, percent: "+0.99%", bossLevel: "11.88" },
      { name: "보스 피해", level: 4, percent: null, bossLevel: null },
    ],
    points: { percent: "+1.41%", bossLevel: "16.92" },
  });
});

// Row 6 (계산 검증 11-30 18:25, five dealers from the api's real output for the saved raws): each option line alone,
// percent × 12; the core points their own line; a 0 % option (outside this character's model) is '—', not '0 Lv';
// the total stays the live number, never the sum of the lines.
test("보스 피해 환산 Lv per option: the 계산 검증 samples, core points apart, 0 % lines outside", () => {
  const real = (percent: number, optionsPercent: number, pointsPercent: number, options: [string, number][]) => ({
    ...arkOk,
    percent,
    optionsPercent,
    pointsPercent,
    options: options.map(([name, p]) => ({ name, level: 1, inGamePercent: null, percent: p })),
    series: [],
  });
  const cases: [string, ReturnType<typeof real>, Record<string, string | "—">, string, string][] = [
    ["딜러 1", real(4.31, 4.31, 0, [["추가 피해", 2.97], ["아군 피해 강화", 0], ["낙인력", 0], ["공격력", 0.96], ["보스 피해", 0.33]]),
      { "추가 피해": "35.64", "아군 피해 강화": "—", 낙인력: "—", 공격력: "11.52", "보스 피해": "3.96" }, "0.00", "51.72"],
    ["딜러 2", real(9.39, 6.69, 2.52, [["공격력", 1.14], ["추가 피해", 3.25], ["낙인력", 0], ["아군 피해 강화", 0], ["보스 피해", 2.16], ["아군 공격 강화", 0]]),
      { 공격력: "13.68", "추가 피해": "39.00", 낙인력: "—", "아군 피해 강화": "—", "보스 피해": "25.92", "아군 공격 강화": "—" }, "30.24", "112.68"],
    ["딜러 3", real(10.24, 8.19, 1.89, [["아군 공격 강화", 0], ["보스 피해", 2.49], ["추가 피해", 3.68], ["공격력", 1.8], ["낙인력", 0], ["아군 피해 강화", 0]]),
      { "보스 피해": "29.88", "추가 피해": "44.16", 공격력: "21.60" }, "22.68", "122.88"],
    ["딜러 4", real(8.53, 6.98, 1.44, [["공격력", 1.9], ["추가 피해", 3.09], ["낙인력", 0], ["보스 피해", 1.83]]),
      { 공격력: "22.80", "추가 피해": "37.08", 낙인력: "—", "보스 피해": "21.96" }, "17.28", "102.36"],
    ["딜러 5", real(11.83, 9.24, 2.37, [["공격력", 1.52], ["추가 피해", 3.71], ["보스 피해", 3.75], ["아군 공격 강화", 0]]),
      { 공격력: "18.24", "추가 피해": "44.52", "보스 피해": "45.00", "아군 공격 강화": "—" }, "28.44", "141.96"],
  ];
  for (const [who, input, lines, points, total] of cases) {
    const view = arkGridRealView(input, true);
    assert.equal(view.state, "ready", who);
    if (view.state !== "ready") continue;
    assert.equal(view.bossLevel, total, `${who} total`);
    assert.equal(view.points?.bossLevel, points, `${who} 코어 포인트`);
    for (const [name, lv] of Object.entries(lines)) {
      const line: ReadyLine = view.lines.find((l) => l.name === name)!;
      if (lv === "—") assert.deepEqual([line.outside, line.bossLevel, line.percent], [true, null, null], `${who} ${name}`);
      else assert.equal(line.bossLevel, lv, `${who} ${name}`);
    }
    // The lines are each option alone: their sum is not the total (the api multiplies, and adds the core points).
    // (Checked below, after the dealer values.)
    const sum = view.lines.reduce((s, l) => s + (l.bossLevel ? Number(l.bossLevel) : 0), 0);
    assert.ok(sum < Number(total), `${who}: Σ lines ${sum} < total ${total}`);
  }
});

// A supporter's percent is the change in their own supporter score, not damage: no 보스 피해 환산 Lv anywhere, total
// included; the percents stay, and a 0 % (damage) option is '—' as for a dealer (계산 검증 11-30 18:43; a real-raw
// supporter's shape).
test("보스 피해 환산 Lv: a supporter gets the percents only, no Lv anywhere", () => {
  const view = arkGridRealView(
    {
      ...arkOk,
      percent: 2.78,
      optionsPercent: 2.37,
      pointsPercent: 0.39,
      options: [
        { name: "추가 피해", level: 1, inGamePercent: null, percent: 0 },
        { name: "낙인력", level: 1, inGamePercent: null, percent: 0.7 },
        { name: "아군 피해 강화", level: 1, inGamePercent: null, percent: 0.38 },
        { name: "아군 공격 강화", level: 1, inGamePercent: null, percent: 1.27 },
      ],
      series: [],
    },
    true,
    true,
  );
  assert.equal(view.state, "ready");
  if (view.state !== "ready") return;
  assert.equal(view.total, "+2.78%");
  assert.equal(view.bossLevel, null);
  assert.deepEqual(view.points, { percent: "+0.39%", bossLevel: null });
  assert.deepEqual(
    view.lines.map((l) => [l.name, l.percent, l.bossLevel, l.outside ?? false]),
    [
      ["추가 피해", null, null, true],
      ["낙인력", "+0.70%", null, false],
      ["아군 피해 강화", "+0.38%", null, false],
      ["아군 공격 강화", "+1.27%", null, false],
    ],
  );
  // The same character read as a dealer would get Lv (the role decides, nothing else).
  const asDealer = arkGridRealView({ ...arkOk, percent: 2.78 }, true);
  assert.equal(asDealer.state === "ready" && asDealer.bossLevel, "33.36");
});

test("아크 그리드 실 효율: no grid is 0% (P3), a grid not worked out is '준비 중', not sent is hidden", () => {
  // PM-프론트 P3: a character with no ark grid reads "0% · 아크 그리드 없음".
  assert.deepEqual(arkGridRealView(arkUnsupported("UNAVAILABLE"), false), { state: "none" });
  for (const code of ["INPUT_PENDING", "ROLE_UNKNOWN", "UNAVAILABLE", "A_CODE_FROM_LATER"])
    assert.deepEqual(arkGridRealView(arkUnsupported(code), true), { state: "pending" }, code);
  assert.deepEqual(arkGridRealView({ ...arkOk, percent: Number.NaN }, true), { state: "pending" });
  assert.deepEqual(arkGridRealView(null, true), { state: "hidden" });
});

// QA v0.3.17 P2-2 on the card (CHARACTER_DATA_UNREADABLE, api #1183): one fixed line naming no part, whatever the api's
// reason says (PM 총괄 11-30); never '준비 중'. No grid stays 0%; UNAVAILABLE (no cores, no weapon or ark passive, a
// failed computation) stays '준비 중'; the bracelet's own unusable options stay status UNAVAILABLE ('읽지 못한 팔찌 옵션…').
test("팔찌 실 효율: CHARACTER_DATA_UNREADABLE은 api 문장과 상관없이 unreadable, UNAVAILABLE 상태는 그대로 unavailable", () => {
  const unread = { status: "UNSUPPORTED" as const, reasonCode: "CHARACTER_DATA_UNREADABLE", reason: "무기와 팔 보호구 정보를 읽지 못해 계산하지 않았어요.", role: "DEALER" as const, percent: null, devilDamagePercent: null, ruleVersion: "bracelet-real-v1" };
  for (const reason of [unread.reason, null, ""]) assert.deepEqual(braceletRealView({ ...unread, reason }), { state: "unreadable" }, String(reason));
  assert.deepEqual(braceletRealView({ ...unread, status: "UNAVAILABLE" as never, reasonCode: "UNAVAILABLE" }), { state: "unavailable" });
  assert.deepEqual(braceletRealView({ ...unread, reasonCode: "INPUT_PENDING" }), { state: "pending" });
  assert.equal(CHARACTER_UNREADABLE_TEXT, "캐릭터 정보를 읽지 못해 계산하지 않았어요");
});

test("아크 그리드 실 효율: CHARACTER_DATA_UNREADABLE은 api 문장과 상관없이 unreadable, 그리드 없음은 그대로, UNAVAILABLE은 준비 중", () => {
  const gems = { ...arkUnsupported("CHARACTER_DATA_UNREADABLE"), reason: "젬 효과 수치를 읽지 못해 계산하지 않았어요." };
  for (const reason of [gems.reason, null]) assert.deepEqual(arkGridRealView({ ...gems, reason }, true), { state: "unreadable" }, String(reason));
  assert.deepEqual(arkGridRealView(gems, false), { state: "none" });
  assert.deepEqual(arkGridRealView(arkUnsupported("UNAVAILABLE"), true), { state: "pending" });
});

const braceletOk = {
  status: "OK" as const,
  reasonCode: null,
  reason: null,
  role: "DEALER" as const,
  percent: 11.3,
  devilDamagePercent: 14.08,
  ruleVersion: "bracelet-real-v1",
};

test("팔찌 실 효율: two decimals, the 악마 피해 value for a dealer, grades only for a supporter", () => {
  assert.deepEqual(braceletRealView(braceletOk), { state: "ready", percent: "+11.30%", devil: "+14.08%" });
  assert.deepEqual(braceletRealView({ ...braceletOk, devilDamagePercent: null }), { state: "ready", percent: "+11.30%", devil: null });
  // The supporter's value comes whole; the screen shows grades only (PM-프론트).
  assert.deepEqual(braceletRealView({ ...braceletOk, role: "SUPPORT", percent: 13.47857142857143, devilDamagePercent: null }), { state: "grades" });
  assert.deepEqual(braceletRealView({ ...braceletOk, status: "UNSUPPORTED", reasonCode: "INPUT_PENDING", role: null, percent: null, devilDamagePercent: null }), { state: "pending" });
  assert.deepEqual(braceletRealView(null), { state: "hidden" });
  // api #706: an option the engine cannot read — why, not 'coming soon'.
  assert.deepEqual(
    // Not in the contract until api #706 ships, hence the cast.
    braceletRealView({ ...braceletOk, status: "UNAVAILABLE" as unknown as "OK", reasonCode: "UNKNOWN_OPTION", reason: "알 수 없는 옵션", percent: null, devilDamagePercent: null }),
    { state: "unavailable" },
  );
});

test("보스 피해 환산 Lv (X2): the total × 12, two decimals, no float noise", () => {
  assert.equal(bossLevel(5.02), "60.24");
  assert.equal(bossLevel(4.67), "56.04");
  assert.equal(bossLevel(0.01), "0.12");
  assert.equal(bossLevel(12.5), "150.00");
  assert.equal(BOSS_LEVELS_PER_PERCENT, 12);
});

// 2부 guard (api #1127): GAME_UPDATE_UNSUPPORTED is read as an open string through isGameUpdate. Held is its own
// state ('업데이트로 계산 안 함', never '준비 중' nor 0%); any other code keeps today's '준비 중'.
test("2부 막기: 팔찌 · 아크 그리드 효율이 막히면 held, 다른 코드는 그대로 준비 중, 그리드 없음은 그대로", () => {
  assert.deepEqual(arkGridRealView(arkUnsupported("GAME_UPDATE_UNSUPPORTED"), true), { state: "held" });
  // No grid stays '0% · 아크 그리드 없음' whatever the code (PM-프론트).
  assert.deepEqual(arkGridRealView(arkUnsupported("GAME_UPDATE_UNSUPPORTED"), false), { state: "none" });
  for (const code of ["GAME_UPDATE_UNSUPPORTED_V2", "game_update_unsupported", "A_CODE_FROM_LATER"])
    assert.deepEqual(arkGridRealView(arkUnsupported(code), true), { state: "pending" }, code);
  // An OK value is trusted whatever else came with it.
  assert.equal(arkGridRealView({ ...arkOk, reasonCode: "GAME_UPDATE_UNSUPPORTED" }, true).state, "ready");

  const held = { ...braceletOk, status: "UNSUPPORTED" as const, role: null, percent: null, devilDamagePercent: null };
  assert.deepEqual(braceletRealView({ ...held, reasonCode: "GAME_UPDATE_UNSUPPORTED" }), { state: "held" });
  assert.deepEqual(braceletRealView({ ...held, reasonCode: "A_CODE_FROM_LATER" }), { state: "pending" });
  // A supporter shows the grades only, as before.
  assert.deepEqual(braceletRealView({ ...held, role: "SUPPORT", reasonCode: "GAME_UPDATE_UNSUPPORTED" }), { state: "grades" });
  assert.equal(braceletRealView({ ...braceletOk, reasonCode: "GAME_UPDATE_UNSUPPORTED" }).state, "ready");
  // Held only for UNSUPPORTED + the code: another status with it keeps its own state (as the 크라켄 helper).
  const other = (status: string) => status as unknown as "OK";
  assert.deepEqual(braceletRealView({ ...held, status: other("UNAVAILABLE"), reasonCode: "GAME_UPDATE_UNSUPPORTED" }), { state: "unavailable" });
  assert.deepEqual(braceletRealView({ ...held, status: other("A_STATUS_FROM_LATER"), reasonCode: "GAME_UPDATE_UNSUPPORTED" }), { state: "pending" });
  assert.deepEqual(
    arkGridRealView({ ...arkUnsupported("GAME_UPDATE_UNSUPPORTED"), status: other("A_STATUS_FROM_LATER") }, true),
    { state: "pending" },
  );
});
// PM-프론트 P2 on #2251 (PM 총괄 12-02): no bracelet item — the guard and unreadable data first (missing data never
// reads as 0%), then only the api's no-bracelet answer (not OK, UNAVAILABLE) is 'none': a dealer's '0% · 팔찌 없음', a
// supporter's without the %. An OK value or a pending read shows as it would with the item.
test("팔찌 없음: 못 읽음 · 업데이트 보류가 먼저, api의 팔찌 없음 답만 none(서포터는 % 없이), OK 값은 그대로", () => {
  const noBracelet = { status: "UNSUPPORTED" as const, reasonCode: "UNAVAILABLE", reason: "팔찌 옵션이 없어 계산하지 않았어요.", role: "DEALER" as const, percent: null, devilDamagePercent: null, ruleVersion: "bracelet-real-v1" };
  assert.deepEqual(braceletRealView(noBracelet, false), { state: "none", supporter: false });
  assert.deepEqual(braceletRealView({ ...noBracelet, role: "SUPPORT" }, false), { state: "none", supporter: true });
  // A partly read character whose bracelet was lost in the reading: the unreadable line, not 0%.
  assert.deepEqual(braceletRealView({ ...noBracelet, reasonCode: "CHARACTER_DATA_UNREADABLE" }, false), { state: "unreadable" });
  assert.deepEqual(braceletRealView({ ...noBracelet, reasonCode: "GAME_UPDATE_UNSUPPORTED", role: null }, false), { state: "held" });
  // The api worked it out (an OK value): shown, never overridden by the missing item.
  assert.deepEqual(braceletRealView(braceletOk, false), { state: "ready", percent: "+11.30%", devil: "+14.08%" });
  // Not the no-bracelet answer (an older read, the role not settled): '준비 중', no 0%.
  assert.deepEqual(braceletRealView({ ...noBracelet, reasonCode: "INPUT_PENDING", role: null }, false), { state: "pending" });
  assert.deepEqual(braceletRealView({ ...noBracelet, reasonCode: "ROLE_UNKNOWN", role: null }, false), { state: "pending" });
  // Worn: the same answer is the existing reading (an unusable option list), never 'none'.
  assert.notEqual(braceletRealView(noBracelet, true).state, "none");
  assert.deepEqual(braceletRealView(null, false), { state: "hidden" });
});
