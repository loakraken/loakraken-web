import assert from "node:assert/strict";
import test from "node:test";
import { BOSS_LEVELS_PER_PERCENT, CHARACTER_UNREADABLE_TEXT, arkGridRealView, bossLevel, braceletRealView } from "../lib/character/efficiency-real";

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
      { name: "공격력", level: 28, percent: "+0.99%" },
      { name: "보스 피해", level: 4, percent: null },
    ],
  });
});

test("아크 그리드 실 효율: no grid is 0% (P3), a grid not worked out is '준비 중', not sent is hidden", () => {
  // PM-프론트 P3: a character with no ark grid reads "0% · 아크 그리드 없음".
  assert.deepEqual(arkGridRealView(arkUnsupported("UNAVAILABLE"), false), { state: "none" });
  for (const code of ["INPUT_PENDING", "ROLE_UNKNOWN", "UNAVAILABLE", "A_CODE_FROM_LATER"])
    assert.deepEqual(arkGridRealView(arkUnsupported(code), true), { state: "pending" }, code);
  assert.deepEqual(arkGridRealView({ ...arkOk, percent: Number.NaN }, true), { state: "pending" });
  assert.deepEqual(arkGridRealView(null, true), { state: "hidden" });
});

// QA v0.3.17 P2-2 on the card: the api could not read the gems' effects (CHARACTER_DATA_UNREADABLE, 백엔드 11-30):
// '읽지 못한 젬 정보가 있어 계산하지 않았어요', never '준비 중'; no grid stays 0%; UNAVAILABLE (no cores, no weapon or
// ark passive, a failed computation) stays '준비 중'.
// api #1183: the bracelet's real efficiency carries the same code when another part could not be read; its own
// options the formula cannot use stay status UNAVAILABLE ('읽지 못한 팔찌 옵션…').
test("팔찌 실 효율: CHARACTER_DATA_UNREADABLE은 unreadable, UNAVAILABLE 상태는 그대로 unavailable", () => {
  const unread = { status: "UNSUPPORTED" as const, reasonCode: "CHARACTER_DATA_UNREADABLE", reason: "무기와 팔 보호구 정보를 읽지 못해 계산하지 않았습니다.", role: "DEALER" as const, percent: null, devilDamagePercent: null, ruleVersion: "bracelet-real-v1" };
  assert.deepEqual(braceletRealView(unread), { state: "unreadable" });
  assert.deepEqual(braceletRealView({ ...unread, status: "UNAVAILABLE" as never, reasonCode: "UNAVAILABLE" }), { state: "unavailable" });
  assert.deepEqual(braceletRealView({ ...unread, reasonCode: "INPUT_PENDING" }), { state: "pending" });
  assert.equal(CHARACTER_UNREADABLE_TEXT, "캐릭터 정보를 읽지 못해 계산하지 않았어요");
});

test("아크 그리드 실 효율: 읽지 못한 캐릭터 정보는 unreadable, 그리드 없음은 그대로, UNAVAILABLE은 준비 중", () => {
  assert.deepEqual(arkGridRealView(arkUnsupported("CHARACTER_DATA_UNREADABLE"), true), { state: "unreadable" });
  assert.deepEqual(arkGridRealView(arkUnsupported("CHARACTER_DATA_UNREADABLE"), false), { state: "none" });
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