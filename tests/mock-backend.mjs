// Local synthetic backend only. This process never accesses Lost Ark.
import { createServer } from "node:http";
import { existsSync, readFileSync } from "node:fs";
import { randomBytes, randomUUID } from "node:crypto";
const failures = new Map();
const receiptCalls = new Map();
/** 영수증대원정대: how far the 20-member fill got and when the next request is allowed. */
const receiptFill = new Map();

const read = (name) =>
  JSON.parse(
    readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8"),
  );
const counts = {};
// 스킬 탭 요약 무력화 수 (#2111 P3): 12 active skills (level 10), for a two-digit count and an older tooltip cache.
const STAGGER_MANY = "무력화많음";
const STAGGER_OLD = "툴팁옛모양";
const staggerSkills = () =>
  Array.from({ length: 12 }, (_, i) => ({
    name: `무력화 스킬 ${i + 1}`,
    icon: "skill.png",
    level: 10,
    type: "일반",
    partBreakLevel: null,
    counter: null,
    tripods: [],
    rune: null,
    gemEffects: [],
    attackType: null,
  }));
// Client addresses that already had their one busy goal answer (api #922, spec-up-goal-retry spec).
const goalBusyOnce = new Map();
const rankAsks = new Map();
/** BYOK: last four characters of the X-LK-User-Key each character read carried. */
const userKeys = {};

// Synthetic accessory, bracelet and stone for the simulator screen (web #365
// follow-up): polish/bracelet lines with tooltip grades and stone engravings.
/** The spec-up sample's own gains, so "적용해 보기" shows the same number as its row. */
const specUpDelta = (change) =>
  change.kind === "GEM_LEVEL" && change.slot === 1
    ? { 9: 24, 10: 48.07 }[change.level] ?? null
    : change.kind === "EQUIPMENT_QUALITY" && change.index === 0 && change.quality === 100
      ? 90.33
      : null;

/**
 * The api's sentence for a 상급 재련 step cost (api #1081 SpecUpCost ADVANCED_REFINE_EXPECTED, develop), with its last
 * clause as asked of 백엔드 (11-22: the screen's A13 rule bans the word the api's version uses); the web's test reads its
 * fixed start only.
 */
const ADVANCED_REFINE_BASIS =
  "10단계 구간마다 일반·무료·선조 턴의 기대 횟수에 턴마다 재료 1개 즉시 구매 최저가와 골드를 곱해 더한 상급 재련 기대 비용이에요(턴 종류마다 숨결·책 사용을 골라 기대 비용이 가장 작은 조합, 시세가 없는 숨결·책은 쓰지 않음). 지금 단계의 상급 경험치·선조 구슬은 0으로 가정했어요. 실링, 장비 성장(경험치) 비용과 10·20·30단계를 넘는 담금질 재료(귀속)는 넣지 않았어요. 일부 값(10~40단계 1회 재료, 나베르 뒤 선조 확률)은 아직 한 곳에서만 확인한 값이에요.";

/** The synthetic glove: an armour quality change the backend scores as ±0. */
const armourQuality = (search, change) =>
  change.kind === "EQUIPMENT_QUALITY" && search.loadout.equipment[change.index]?.type === "장갑";

function withSimulatorGear(data) {
  const base = data.loadout.equipment.find((item) => item.detail);
  // Advanced refining on the armour piece (search advancedRefineLevel, backend #234).
  base.detail = { ...base.detail, advancedRefineLevel: 10 };
  // Matches the backend spec-up sample (#318): a weapon at quality 90 and a
  // second gem at level 8 in slot 1, so every sample candidate applies.
  const weapon = data.loadout.equipment.find((item) => item.type === "무기");
  if (weapon)
    weapon.detail = {
      ...base.detail,
      advancedRefineLevel: null,
      effects: [],
      stoneEngravings: [],
      polishEffects: [],
      braceletEffects: [],
      ...(weapon.detail ?? {}),
      refineLevel: 20,
      quality: 90,
    };
  const gems = data.loadout.gems?.items;
  if (gems?.length === 1) gems.push({ ...gems[0], slot: 1, level: 8, name: "테스트 보석 2" });
  const make = (type, name, detail) => ({
    ...base,
    type,
    name,
    detail: { ...base.detail, refineLevel: null, advancedRefineLevel: null, quality: null, effects: [], stoneEngravings: [], polishEffects: [], braceletEffects: [], ...detail },
  });
  data.loadout.equipment.push(
    {
      ...make("목걸이", "테스트 목걸이", {
        quality: 90,
        // Shown in the item tooltip only, never as a badge on the row (user 10-26).
        arkPassivePoint: { name: "깨달음", value: 13 },
        polishEffects: [
          { name: "추가 피해", value: "+1.60%", grade: "MID" },
          { name: "적에게 주는 피해", value: "+0.55%", grade: "LOW" },
        ],
      }),
      // An official-CDN icon (the e2e network answers it with a 1x1 PNG), so the item
      // tooltip draws its grade-coloured icon box (#1303 follow-up).
      icon: "https://cdn-lostark.game.onstove.com/efui_iconatlas/acc/acc_215.png",
    },
    make("팔찌", "테스트 팔찌", {
      braceletEffects: [
        { text: "특화 +100", grade: null },
        { text: "치명타 피해 +6.80%", grade: "MID" },
      ],
    }),
    // 방어구 품질은 생명 활성력만 올려 딜러 전투력이 그대로(계산 검증 10-12): ±0과 이유.
    make("장갑", "테스트 장갑", { refineLevel: 18, quality: 95 }),
    // 전율 armour: no advanced refining at all (backend refine model, PM-프론트 P1).
    make("상의", "+20 전율의 상의", { refineLevel: 20, quality: 95, advancedRefineLevel: 0 }),
    // 팔 보호구(backend #342): type "완갑", step = refineLevel, grade on the item.
    { ...make("완갑", "+13 전율 완갑", { refineLevel: 13 }), grade: "유물" },
    // 보주: under the stone in the accessory column (user 10-31), never in the
    // 내실 special list (user 10-26), with its 달성 최대 낙원력 (backend #776).
    make("보주", "테스트 보주", { paradisePower: 35647915 }),
    make("어빌리티 스톤", "테스트 스톤", {
      stoneEngravings: [
        { name: "원한", level: 1 },
        { name: "공격력 감소", level: 0 },
      ],
    }),
    // 나침반·부적: 내실 special equipment only, never in the equipment tab (user 11-01).
    make("나침반", "테스트 나침반", {}),
    make("부적", "테스트 부적", {}),
  );
  return data;
}
/**
 * '실표본n' (v0.3.15 real path answers): the gear their steps name, in the official order the steps index (0 weapon,
 * 1 투구, 2 상의, 3 하의, 4 장갑, 5 어깨) plus the arm guard, so the simulator gate sees each refine step's piece
 * (PM-프론트 #1845: with only 0 and 1 the armour steps stayed out for want of a piece, not by the gate). 실표본2's weapon
 * is 업화 as the sample's is (+16, 상급 재련 21 → 40 in its path), so its 상급 재련 opens in the simulator (#1847).
 */
/**
 * '재련상급' (web #1951, X3 part 2): 운명의 업화 gear the 재련 계산기 reads (its grade from the name), with 상급 재련 read
 * from the tooltips: 무기 21, 머리 13, 상의 · 어깨 0, 장갑 not read (null); 하의 is 전율 (no 상급 재련).
 */
function withAdvancedGear(data) {
  const [weapon, helmet] = data.loadout.equipment;
  const piece = (type, name, refineLevel, advancedRefineLevel) => ({
    ...helmet,
    type,
    name,
    detail: { ...helmet.detail, refineLevel, advancedRefineLevel },
  });
  data.loadout.equipment = [
    { ...piece("무기", "+18 운명의 업화 무기", 18, 21), icon: weapon.icon },
    piece("투구", "+18 운명의 업화 투구", 18, 13),
    piece("상의", "+18 운명의 업화 상의", 18, 0),
    piece("하의", "+18 운명의 전율 하의", 18, 0),
    piece("장갑", "+18 운명의 업화 장갑", 18, null),
    piece("어깨", "+18 운명의 업화 어깨", 18, 0),
  ];
  return data;
}
function withSampleGear(data, n) {
  const [weapon, helmet] = data.loadout.equipment;
  const piece = (type, name, refineLevel) => ({ ...helmet, type, name, detail: { ...helmet.detail, refineLevel, advancedRefineLevel: 0 } });
  const upgrade = n === "2";
  data.loadout.equipment = [
    {
      ...weapon,
      name: upgrade ? "+16 업화 테스트 무기" : "+20 테스트 무기",
      detail: { ...helmet.detail, refineLevel: upgrade ? 16 : 20, advancedRefineLevel: upgrade ? 21 : 0, quality: 90 },
    },
    piece("투구", "+20 테스트 투구", 20),
    piece("상의", "+20 테스트 상의", 20),
    piece("하의", "+20 테스트 하의", 20),
    piece("장갑", "+20 테스트 장갑", 20),
    piece("어깨", "+20 테스트 어깨", 20),
    { ...piece("완갑", "+20 테스트 완갑", 20), grade: "고대" },
  ];
  return data;
}
/**
 * The simulator's ark rows (api #838 core, #842 도약): a 도약 tree beside 진화, and a
 * 혼돈의 별 : 무기 core the api does not compute yet, so its row stays locked.
 */
function withArkSimulator(data) {
  withSimulatorGear(data);
  // A dealer, as the api says (analysis.position): the base fixture is a 바드 with no position, which reads as an
  // unknown role, and the 보스 피해 환산 Lv shows only for a known dealer (codex P3 on #2069).
  data.analysis.position = "DEALER";
  data.loadout.arkPassive.points.push(
    { name: "깨달음", value: 95, description: "포인트 설명" },
    { name: "도약", value: 60, description: "포인트 설명" },
  );
  data.loadout.arkGrid.slots.push({ ...data.loadout.arkGrid.slots[0], index: 1, name: "혼돈의 별 코어 : 무기", grade: "유물", point: 17 });
  return data;
}
/**
 * 아크 그리드 젬 바꾸기 (api #1079, web #1935): '전투력젬바꿈' has an order and a chaos core with real-shaped gems (the
 * type after ': ' as the official name has it, two options of the type's pool), and the weapon core the api does not
 * compute. The simulate answer gives a gem swap a synthetic number from its options and point (not the game's
 * formula), and 의지력 효율 1 runs the core short (ARK_GRID_WILL_SHORT, the api's sentence).
 */
const GEM_SWAP = "전투력젬바꿈";
// Roster roles (api #1201, '역할원정대'): the same four in the search answer's siblings and the siblings answer.
const ROLE_ROSTER = (who) => [
  [who, "블래스터", 1780.83, "DEALER"],
  ["역할바드", "바드", 1750, "SUPPORT"],
  ["역할버서커", "버서커", 1720, "DEALER"],
  ["역할새캐릭터", "소서리스", 1640, null],
].map(([characterName, className, itemLevel, position]) => ({ characterName, serverName: "아만", className, characterLevel: 70, itemLevel, position }));
// 2부 raw-shape guard (api contract draft 11-28, web #1977): every surface this character reaches answers as the api does
// with the guard enforcing (GAME_UPDATE_UNSUPPORTED + its sentence). Gem-swap gear, so the gem cards show too.
const GUARDED = "업데이트가드";
const GUARD_CODE = "GAME_UPDATE_UNSUPPORTED";
const GUARD_TEXT = "게임 업데이트로 바뀐 장비 정보라 아직 계산하지 않아요";
// 아바타 등급 (api #1169, switch combat-power-sim.avatar-grade.enabled): the api answers avatarGrades for every character
// once its switch is on; here only '아바타등급' has rows (everyone else: no field, as an api before #1169). The options'
// avatarParts / avatarTargetGrades stay empty here (switch off): the switch-on specs add them on the options answer.
// Rows: 무기 덧입기만 (NONE, overlay), 머리 a grade the web does not know yet, 상의 전설, 하의 희귀 (not a target).
const AVATAR_NAME = "아바타등급";
const AVATAR_ROWS = [
  { part: "WEAPON", grade: "NONE", overlay: true, onePiece: false },
  { part: "HEAD", grade: "MYTHIC", overlay: false, onePiece: false },
  { part: "TOP", grade: "LEGENDARY", overlay: false, onePiece: false },
  { part: "BOTTOM", grade: "RARE", overlay: false, onePiece: false },
];
// '아바타한벌': a one-piece 영웅 avatar (상의 · 하의 together). TOP changes both (one row, target '한벌 아바타(상의·하의)');
// a 전설 one-piece target is the api's UNSUPPORTED (MODEL_UNCONFIRMED) with its sentence.
const AVATAR_ONE_PIECE = "아바타한벌";
const AVATAR_ONE_PIECE_ROWS = [
  { part: "WEAPON", grade: "HERO", overlay: false, onePiece: false },
  { part: "HEAD", grade: "HERO", overlay: false, onePiece: false },
  { part: "TOP", grade: "HERO", overlay: false, onePiece: true },
  { part: "BOTTOM", grade: "HERO", overlay: false, onePiece: true },
];
const AVATAR_ONE_PIECE_BASIS = "전설 한벌 아바타는 계산식을 확인하고 있어 아직 계산하지 않습니다.";
// '아바타읽지못함': the 상의 % odd or missing (api #1169's final rule): TOP and BOTTOM UNKNOWN, not one-piece. The api
// then refuses every avatar edit for the character; the web shows the card read-only and sends none.
const AVATAR_UNREAD = "아바타읽지못함";
const AVATAR_UNREAD_ROWS = [
  { part: "WEAPON", grade: "HERO", overlay: false, onePiece: false },
  { part: "HEAD", grade: "LEGENDARY", overlay: false, onePiece: false },
  { part: "TOP", grade: "UNKNOWN", overlay: false, onePiece: false },
  { part: "BOTTOM", grade: "UNKNOWN", overlay: false, onePiece: false },
];
const AVATAR_PERCENT = { LEGENDARY: "2%", HERO: "1%", RARE: "0.5%", NONE: "0%" };
const AVATAR_TARGET = { WEAPON: "무기 아바타", HEAD: "머리 아바타", TOP: "상의 아바타", BOTTOM: "하의 아바타", ALL: "아바타 전체" };
// The character page with the guard on: 상세's gear, the bracelet's and the grid's real
// efficiency and the 크라켄 점수 held.
const GUARDED_EFFICIENCY = "효율업데이트가드";
const guardedArkReal = () => ({
  status: "UNSUPPORTED", reasonCode: GUARD_CODE, reason: GUARD_TEXT, percent: null, optionsPercent: null, pointsPercent: null,
  options: [], series: [], ruleVersion: "ark-grid-real-v1",
});
const WILL_SHORT_BASIS = "젬을 바꾸면 그 코어의 의지력이 모자라 어느 젬이 꺼질지 알 수 없어 계산하지 않았어요.";
function withGemSwap(data) {
  withArkSimulator(data);
  const gem = (index, kind, type, options, point = 5, willpowerEfficiency = 4) => ({
    index, icon: "grid-gem.png", active: true, grade: "유물", name: `${kind}의 젬 : ${type}`, gemType: kind,
    // As real gems: gemPoint is the gem's own 젬 포인트 (11~20), corePoint what it adds to its core (1~5, the swap's
    // point). Never the same value, or a screen reading the wrong one passes (QA v0.3.17 P2-1).
    gemPoint: 12 + point, corePoint: point, requiredWillpower: 4, baseWillpower: 8, willpowerEfficiency,
    options: options.map(([name, level]) => ({ name, level, effect: `${name} +0.10%`, percent: 0.1 })),
  });
  const core = (index, name, gems) => ({
    index, icon: "core.png", name, point: 17, grade: "유물", gems, coreType: name.split(" 코어")[0],
    supplyWillpower: 18, usedWillpower: 16, options: [], activeOptionCount: 3, optionCount: 6, conditions: [],
  });
  data.loadout.arkGrid.slots = [
    core(0, "질서의 해 코어 : 살상연희", [gem(0, "질서", "안정", [["공격력", 2], ["추가 피해", 3]]), gem(1, "질서", "견고", [["보스 피해", 4], ["공격력", 1]], 4)]),
    core(1, "혼돈의 별 코어 : 무기", [gem(0, "혼돈", "침식", [["추가 피해", 5], ["낙인력", 4]])]),
    core(2, "혼돈의 달 코어 : 불타는 일격", [gem(0, "혼돈", "침식", [["추가 피해", 3], ["공격력", 2]]), gem(1, "혼돈", "왜곡", [["보스 피해", 2], ["아군 공격 강화", 1]])]),
  ];
  // X2 (web #1939): its 아크 그리드 실 효율, PM 총괄's example value (5.02% → 보스 피해 환산 Lv 60.24).
  data.arkGridEfficiency = {
    percent: null, coresPercent: null, status: "OK", reasonCode: null, reason: "합성 값(목 서버)", lines: [], ruleVersion: "combat-power-v3",
    real: {
      status: "OK", reasonCode: null, reason: null, percent: 5.02, optionsPercent: 3.6, pointsPercent: 1.42, ruleVersion: "ark-grid-real-v1",
      options: [], series: [],
    },
  };
  return data;
}
/**
 * '전투력젬많음' (#1947): a full-size grid, six cores (none the 무기 core) × four gems = 24 editable gems, as a real
 * character has — for measuring the gem card at its real size. Same shapes as '전투력젬바꿈'.
 */
const MANY_GEMS = "전투력젬많음";
function withManyGems(data) {
  withGemSwap(data);
  const [order, , chaos] = data.loadout.arkGrid.slots;
  const types = { 질서: ["안정", "견고", "불변", "안정"], 혼돈: ["침식", "왜곡", "붕괴", "침식"] };
  const pools = {
    안정: ["공격력", "추가 피해"], 견고: ["공격력", "보스 피해"], 불변: ["추가 피해", "보스 피해"],
    침식: ["공격력", "추가 피해"], 왜곡: ["공격력", "보스 피해"], 붕괴: ["추가 피해", "보스 피해"],
  };
  const names = [
    "질서의 해 코어 : 살상연희", "질서의 달 코어 : 쌍검난무", "질서의 별 코어 : 쾌도난마",
    "혼돈의 해 코어 : 현란한 공격", "혼돈의 달 코어 : 불타는 일격", "혼돈의 별 코어 : 공격",
  ];
  data.loadout.arkGrid.slots = names.map((name, index) => {
    const kind = name.slice(0, 2);
    const base = kind === "질서" ? order : chaos;
    return {
      ...base, index, name,
      gems: [0, 1, 2, 3].map((g) => ({
        ...base.gems[0], index: g, name: `${kind}의 젬 : ${types[kind][g]}`, gemType: kind,
        options: pools[types[kind][g]].map((n, i) => ({ name: n, level: 2 + ((g + i + index) % 4), effect: `${n} +0.10%`, percent: 0.1 })),
      })),
    };
  });
  return data;
}
/** A gem swap's synthetic number: options' levels and the point (higher is more), never the game's formula. */
const gemSwapDelta = (change) =>
  Math.round(((change.effects ?? []).reduce((sum, e) => sum + e.level * 40, 0) + change.point * 25 - 300) * 100) / 100;
/**
 * 깨달음 카르마 레벨 (api #1004, web #1781): the ark rows with a 깨달음 point whose description carries the karma
 * level ("6랭크 29레벨", as the official armory writes it), and since api #1023 the same level as karmaLevel.
 * '전투력카르마' opens the simulator with it; '스펙순서카르마' is the spec-up path with a KARMA_LEVEL step on the
 * same character.
 */
const KARMA_NAMES = ["전투력카르마", "스펙순서카르마"];
/**
 * The armour CP gate (api PR3, spec-up.armor-cp-gate.enabled on; web ARMOR_CP_SIM). '방어구문열림' is a dealer inside
 * the gate (item-built CP = official): armour 재련 · 상급 재련 · 완갑 are computed like any row. '방어구문닫힘' is
 * outside (official CP 1% above): those rows come back ARMOR_CP_RESIDUAL_HIGH with the agreed sentence; the rest is
 * computed. Names and sentence as in the backend's PR3 samples.
 */
const ARMOR_OPEN = "방어구문열림";
const ARMOR_CLOSED = "방어구문닫힘";
const ARMOR_GATE_NAMES = [ARMOR_OPEN, ARMOR_CLOSED];
const ARMOR_RESIDUAL_CODE = "ARMOR_CP_RESIDUAL_HIGH";
const ARMOR_RESIDUAL_TEXT = "장비로 계산한 전투력이 공식 전투력과 맞지 않아 방어구 재련 · 상급 재련 · 완갑 전투력은 계산하지 않았어요.";
/** QA v0.3.17 P2-2 on the card: the api could not read the ark grid gems' effects (real efficiency, 백엔드 11-30). */
const ARK_UNREAD = "아크효율못읽음";
/** QA v0.3.17 P2-2: the api could not read the arm guard's 기본 공격력(+N) (its own code, agreed with 백엔드 11-30). */
const ARM_GUARD_UNREAD = "완갑읽지못함";
const ARM_GUARD_UNREAD_TEXT = "팔 보호구의 기본 공격력(+N)을 읽지 못해 계산하지 않았어요.";
/**
 * An 업화 weapon with 상급 재련 21 (PM 총괄 11-21: the weapon's 상급 재련 opens for 업화 only; 계산 검증 04:36 PASS).
 * Other mock weapons ("테스트 무기") are not 업화, so their field stays hidden.
 */
const UPGRADE_WEAPON = "무기상재업화";
/** An 에스더 weapon that reads a 상급 재련 step (10): no model there, so the field is hidden all the same. */
const ESTHER_WEAPON = "무기상재에스더";
function withUpgradeWeapon(data, name = UPGRADE_WEAPON) {
  const weapon = data.loadout.equipment.find((item) => item.type === "무기");
  weapon.name = name === ESTHER_WEAPON ? "+8 에스더 테스트 무기" : "+16 업화 테스트 무기";
  weapon.detail = { ...weapon.detail, refineLevel: name === ESTHER_WEAPON ? 8 : 16, advancedRefineLevel: name === ESTHER_WEAPON ? 10 : 21 };
  return data;
}
/** Armour (not the weapon) 재련 · 상급 재련: what the api's armour switch holds while it is off (MODEL_UNCONFIRMED). */
const armourRefine = (search, change) =>
  (change.kind === "EQUIPMENT_REFINE" || change.kind === "EQUIPMENT_ADVANCED_REFINE") &&
  search.loadout.equipment[change.index]?.type !== "무기";
/** A change the gate holds: armour (not the weapon) 재련 · 상급 재련, or 완갑. */
const armourGated = (search, change) =>
  change.kind === "ARM_GUARD" ||
  ((change.kind === "EQUIPMENT_REFINE" || change.kind === "EQUIPMENT_ADVANCED_REFINE") &&
    search.loadout.equipment[change.index]?.type !== "무기");
function withKarma(data) {
  withArkSimulator(data);
  const point = data.loadout.arkPassive.points.find((item) => item.name === "깨달음");
  point.description = "6랭크 29레벨";
  point.karmaLevel = 29;
  return data;
}
const marketRead = (name) =>
  JSON.parse(
    readFileSync(new URL(`./market-fixtures/${name}`, import.meta.url), "utf8"),
  );

// Synthetic market catalogue. Special ids exercise every non-priced status.
const catalogue = [
  { id: 101, name: "합성 재련 재료", grade: "희귀", bundleCount: 100, price: 12 },
  { id: 102, name: "합성 상급 재료", grade: "영웅", bundleCount: 10, price: 37.5 },
  { id: 103, name: "합성 파편 주머니", grade: "전설", bundleCount: 1, price: 520 },
  { id: 9001, name: "합성 페이지 이동 재료", grade: "희귀", bundleCount: 100, price: 10, status: "ITEM_NOT_IN_PAGE" },
  { id: 9002, name: "합성 거래 제한 재료", grade: "영웅", bundleCount: 1, price: 99, status: "TRADE_RESTRICTED_ITEM" },
  { id: 9003, name: "합성 가격 없음 재료", grade: "일반", bundleCount: 10, price: null, status: "PRICE_UNAVAILABLE" },
  { id: 9004, name: "합성 영골드 재료", grade: "일반", bundleCount: 10, price: 0, status: "ZERO_PRICE" },
];
const nowIso = () => new Date().toISOString();
const criteria = (url) => ({
  categoryCode: Number(url.searchParams.get("categoryCode")),
  characterClass: "",
  itemTier: null,
  itemGrade: "",
  itemName: url.searchParams.get("itemName") ?? "",
  pageNo: Number(url.searchParams.get("pageNo") ?? 1),
  sort: url.searchParams.get("sort") ?? "RECENT_PRICE",
  sortCondition: url.searchParams.get("sortCondition") ?? "ASC",
});
async function market(url, req, send) {
  const key = `market:${url.pathname}`;
  counts[key] = (counts[key] || 0) + 1;
  // Market board (B-5): synthetic, deterministic prices per item id.
  if (url.pathname === "/api/v1/markets/tabs") {
    // A client marked by this documentation-range address gets no tab list: the server-drawn page then
    // has no tabs and shows its stand-ins (market-extra-tabs spec). Per request, so parallel tests are untouched.
    if (req.headers["x-forwarded-for"] === "203.0.113.180") return send({ code: "MARKET_TABS_UNAVAILABLE" }, 503);
    return send(marketRead("market-tabs.json"));
  }
  // Engraving icons (backend #780): keys without spaces; 질량 증가 has none (no icon shown).
  const boardItems = (tab) => {
    const refining = [
      [6861012, "아비도스 융화 재료", "희귀", 1, 195],
      [6861013, "상급 아비도스 융화 재료", "영웅", 1, 256],
      [66102006, "운명의 파괴석", "희귀", 100, 171],
      [66102007, "운명의 파괴석 결정", "영웅", 100, 889],
      [66102106, "운명의 수호석", "희귀", 100, 31],
      [66102107, "운명의 수호석 결정", "영웅", 100, 191],
      [66110225, "운명의 돌파석", "영웅", 1, 6],
      [66110226, "위대한 운명의 돌파석", "전설", 1, 34],
      [66130141, "운명의 파편 주머니(소)", "희귀", 1, 79],
      [66130142, "운명의 파편 주머니(중)", "영웅", 1, 197],
      [66130143, "운명의 파편 주머니(대)", "전설", 1, 231],
    ];
    const list = tab === "REFINING" ? refining : Array.from({ length: tab === "ENGRAVING_BOOK" ? 23 : 13 }, (_, i) => [7000000 + i * 7 + tab.length, `합성 ${tab} 품목 ${i + 1}`, ["일반", "고급", "희귀", "영웅", "전설", "유물"][i % 6], i % 3 ? 1 : 10, 20 + ((i * 37) % 400)]);
    return list.map(([itemId, name, grade, bundleCount, base]) => {
      const wobble = ((itemId % 23) - 11) / 100;
      const yesterday = base * (1 - wobble / 2);
      const current = Math.round(base * 10) / 10;
      const days = Array.from({ length: 7 }, (_, d) => ({ date: new Date(Date.now() - (7 - d) * 86400000).toISOString().slice(0, 10), averagePrice: Math.round(base * (1 + Math.sin(itemId + d) * 0.05) * 10) / 10 }));
      return { itemId, name, icon: null, grade, bundleCount, tradeRemainCount: null, currentMinPrice: current, recentPrice: current, yesterdayAvgPrice: Math.round(yesterday * 10) / 10, changeDay: Math.round((current / yesterday - 1) * 1000) / 10, changeWeek: Math.round(wobble * 700) / 10, spark7: days, historyAvailable: true };
    });
  };
  if (url.pathname === "/api/v1/markets/board") {
    const tab = url.searchParams.get("tab");
    const tabs = marketRead("market-tabs.json").data.tabs;
    const def = tabs.find((t) => t.tab === tab);
    if (!def) return send({ code: "INVALID_REQUEST" }, 400);
    const sort = url.searchParams.get("sort") ?? "default";
    const page = Number(url.searchParams.get("page") ?? 1);
    let items = boardItems(tab);
    // Name search (api #624): trimmed, 1~20 allowed letters, a part of the name
    // or of its initials (ㅇㅂㄷ); blank is no search. Then sort and page as usual.
    const q = (url.searchParams.get("q") ?? "").trim();
    if (q) {
      if (q.length > 20 || !/^[가-힣ㄱ-ㅎㅏ-ㅣA-Za-z0-9 ·()+\-:]+$/.test(q)) return send({ code: "INVALID_REQUEST", message: "q" }, 400);
      const initials = (name) =>
        [...name].map((ch) => {
          const code = ch.charCodeAt(0) - 0xac00;
          return code >= 0 && code < 11172 ? "ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ"[Math.floor(code / 588)] : ch;
        }).join("");
      items = items.filter((item) => item.name.includes(q) || initials(item.name).includes(q));
    }
    // Grade filter (contract 11-13, market PR 4): any official grade name, over the whole tab like q;
    // echoed (null when omitted). 각인서 has 3 유물 and 4 전설 here. A client marked by this
    // documentation-range address gets an api from before the filter: no `grade` key at all and the
    // parameter ignored, as the real api today (market-engraving-grade spec).
    const beforeGrade = req.headers["x-forwarded-for"] === "203.0.113.181";
    const grade = beforeGrade ? null : url.searchParams.get("grade");
    if (grade) {
      if (!["일반", "고급", "희귀", "영웅", "전설", "유물", "고대", "에스더"].includes(grade)) return send({ code: "INVALID_REQUEST", message: "grade" }, 400);
      items = items.filter((item) => item.grade === grade);
    }
    if (sort === "high") items.sort((a, b) => b.currentMinPrice - a.currentMinPrice);
    if (sort === "low") items.sort((a, b) => a.currentMinPrice - b.currentMinPrice);
    if (sort === "rise") items.sort((a, b) => b.changeDay - a.changeDay);
    if (sort === "fall") items.sort((a, b) => a.changeDay - b.changeDay);
    const tier = url.searchParams.get("tier") ? Number(url.searchParams.get("tier")) : def.defaultTier;
    return send({ code: "MARKET_BOARD_SUCCESS", message: "성공", data: { ruleVersion: "market-board-v1", changeBasis: "changeDay = 현재 최저가 ÷ 전일 평균가 − 1 (합성 목 데이터)", tab, tabLabel: def.label, tier, sort, page, ...(!beforeGrade && { grade: grade || null }), pageSize: 10, observedAt: new Date(Date.now() - 60000).toISOString(), totalItems: items.length, scannedItems: items.length, complete: true, items: items.slice((page - 1) * 10, page * 10) } });
  }
  // Minute prices (api #484, K35): the two fusion materials are fetched about
  // every 30 seconds (minutes 20~22 unseen, minute 40 without listings), the
  // other refining materials every 10 minutes, anything else not at all.
  const minuteMatch = /^\/api\/v1\/markets\/items\/(\d+)\/minutes$/.exec(url.pathname);
  if (minuteMatch) {
    const itemId = Number(minuteMatch[1]);
    const window = Number(url.searchParams.get("minutes") ?? 60);
    if (!(window >= 1 && window <= 120)) return send({ code: "INVALID_REQUEST" }, 400);
    const now = Math.floor(Date.now() / 60000) * 60000;
    const from = now - (window - 1) * 60000;
    const fast = itemId === 6861012 || itemId === 6861013;
    const refining = boardItems("REFINING").some((item) => item.itemId === itemId);
    const every = fast ? 30 : refining ? 600 : null;
    const base = 50 + (itemId % 400);
    const points = every
      ? Array.from({ length: window }, (_, i) => i)
          .filter((i) => (fast ? i < 20 || i > 22 : i % 10 === 0))
          .map((i) => ({
            minute: new Date(from + i * 60000).toISOString(),
            currentMinPrice: fast && i === 40 ? null : Math.round(base * (1 + Math.sin(itemId + i / 6) * 0.03) * 10) / 10,
            recentPrice: Math.round(base * (1 + Math.cos(itemId + i / 6) * 0.03) * 10) / 10,
          }))
      : [];
    return send({
      code: "MARKET_ITEM_MINUTES_SUCCESS",
      message: "성공",
      data: {
        itemId,
        itemName: every ? (boardItems("REFINING").find((item) => item.itemId === itemId)?.name ?? null) : null,
        intervalSeconds: 60,
        sampleEverySeconds: every,
        from: new Date(from).toISOString(),
        to: new Date(now).toISOString(),
        points,
      },
    });
  }
  const historyMatch = /^\/api\/v1\/markets\/items\/(\d+)\/history$/.exec(url.pathname);
  if (historyMatch) {
    const itemId = Number(historyMatch[1]);
    if (itemId === 404) return send({ code: "MARKET_ITEM_NOT_FOUND" }, 404);
    const base = 50 + (itemId % 400);
    // api #920: ?range=7d|14d|30d|90d|365d (omitted = 14d), always echoed. The mock has 45 days
    // stored (official 14 + 31 kept), so 3개월 and 1년 come back short: no zero fill.
    const range = url.searchParams.get("range") ?? "14d";
    const span = { "7d": 7, "14d": 14, "30d": 30, "90d": 90, "365d": 365 }[range];
    if (!span) return send({ code: "INVALID_REQUEST", message: "range" }, 400);
    const kept = Math.min(span < 14 ? 14 : span, 45);
    const day = (d) => new Date(Date.now() - d * 86400000).toISOString().slice(0, 10);
    // Longer reads also have a 5-day hole (20–24 days ago, never stored): no row, no zero.
    const hole = (d) => span > 30 && d >= 20 && d <= 24;
    // 7d and 14d are the official 14 days only: nothing stored is read, so both stored fields are null (api #920).
    const official = span <= 14;
    const days = Array.from({ length: kept }, (_, d) => d).filter((d) => !hole(d)).map((d) => ({ date: day(d), averagePrice: Math.round(base * (1 + Math.sin(itemId / 7 + d / 2) * 0.08) * 10) / 10, tradeCount: Math.round(80000 + 60000 * Math.abs(Math.cos(itemId + d))), partial: d === 0 }));
    return send({ code: "MARKET_ITEM_HISTORY_SUCCESS", message: "성공", data: { itemId, range, observedAt: new Date(Date.now() - 120000).toISOString(), baseDate: days[0].date, variants: [{ name: "합성 품목", tradeRemainCount: null, bundleCount: 1, recordedSince: official ? null : day(44), storedDays: official ? null : Math.max(0, days.length - 14), days, summary: { latestDate: days[1].date, latestAveragePrice: days[1].averagePrice, previousAveragePrice: days[2].averagePrice, dayChangeRate: 1.2, sevenDayDays: 7, sevenDayAveragePrice: base, sevenDayChangeRate: 0.4, sevenDayTradeCount: 700000 } }] } });
  }
  if (url.pathname === "/api/v1/markets/options")
    return send(marketRead("market-options.json"));
  if (url.pathname === "/api/v1/markets/items") {
    const name = url.searchParams.get("itemName") ?? "";
    if (name === "제한")
      return send({ code: "LOST_ARK_RATE_LIMITED", message: "private" }, 429, { "Retry-After": "3" });
    if (name === "오류") return send({ code: "LOST_ARK_API_ERROR", message: "private" }, 502);
    const items = catalogue
      .filter((item) => !name || item.name.includes(name) || name === "합성")
      .map((item) => ({
        id: item.id,
        name: item.name,
        grade: item.grade,
        icon: null,
        bundleCount: item.bundleCount,
        tradeRemainCount: item.status === "TRADE_RESTRICTED_ITEM" ? 0 : null,
        yDayAvgPrice: item.price,
        recentPrice: item.price,
        currentMinPrice: item.price,
      }));
    return send({
      code: "MARKET_SEARCH_SUCCESS",
      message: "성공",
      data: {
        source: "ACTIVE_LISTING",
        observedAt: nowIso(),
        windowFrom: null,
        windowTo: null,
        search: criteria(url),
        pageNo: 1,
        pageSize: 10,
        totalCount: items.length,
        items,
      },
    });
  }
  if (url.pathname === "/api/v1/markets/material-quotes" && req.method === "POST") {
    let body = "";
    for await (const chunk of req) body += chunk;
    const request = JSON.parse(body);
    const observedAt = nowIso();
    const lines = request.items.map((input) => {
      const item = catalogue.find((entry) => entry.id === input.itemId);
      const missing = Math.max(0, input.requiredQuantity - input.ownedQuantity);
      const base = {
        itemId: input.itemId,
        requiredQuantity: input.requiredQuantity,
        ownedQuantity: input.ownedQuantity,
        missingQuantity: missing,
        search: { categoryCode: input.search.categoryCode, characterClass: "", itemTier: null, itemGrade: "", itemName: input.search.itemName, pageNo: input.search.pageNo, sort: "RECENT_PRICE", sortCondition: "ASC" },
      };
      if (missing === 0)
        return { ...base, status: "COVERED_BY_INVENTORY", observedAt: null, itemName: null, bundleCount: null, pricePerBundle: null, purchase: { bundleQuantity: 0, purchaseQuantity: 0, surplusQuantity: 0, costGold: 0 } };
      if (!item || item.status === "ITEM_NOT_IN_PAGE")
        return { ...base, status: "ITEM_NOT_IN_PAGE", observedAt, itemName: null, bundleCount: null, pricePerBundle: null, purchase: null };
      if (item.status)
        return { ...base, status: item.status, observedAt, itemName: item.name, bundleCount: item.bundleCount, pricePerBundle: item.price, purchase: null };
      const bundles = Math.ceil(missing / item.bundleCount);
      return { ...base, status: "PRICED", observedAt, itemName: item.name, bundleCount: item.bundleCount, pricePerBundle: item.price, purchase: { bundleQuantity: bundles, purchaseQuantity: bundles * item.bundleCount, surplusQuantity: bundles * item.bundleCount - missing, costGold: Math.round(bundles * item.price * 100) / 100 } };
    });
    const known = lines.reduce((sum, line) => sum + (line.purchase?.costGold ?? 0), 0);
    const complete = lines.every((line) => line.purchase !== null);
    return send({
      code: "MATERIAL_QUOTE_SUCCESS",
      message: "성공",
      data: { ruleVersion: "material-purchase-v1", priceBasis: request.priceBasis, source: "ACTIVE_LISTING", calculatedAt: nowIso(), complete, knownCostGold: known, totalCostGold: complete ? known : null, items: lines },
    });
  }
  if (url.pathname === "/api/v1/markets/material-prices" && req.method === "POST") {
    let body = "";
    for await (const chunk of req) body += chunk;
    const request = JSON.parse(body);
    // Synthetic unit prices (not market data). 용암의 숨결 has no price for
    // the selected basis and books are bound, to exercise both statuses.
    const table = {
      "운명의 수호석": [100, 30],
      "운명의 파괴석": [100, 80],
      "운명의 돌파석": [1, 3],
      "아비도스 융화 재료": [1, 190],
      "빙하의 숨결": [1, 430],
      // 더보기 손익(은총의 파편 = 지평의 재련 재료 상자 구성 ÷ 60)용 결정 재료.
      "운명의 파괴석 결정": [100, 900],
      "운명의 수호석 결정": [100, 190],
      "위대한 운명의 돌파석": [1, 33],
      // 고통의 가시 최소 보장 가치(재료 상자 쪽 결과 중 하나).
      "운명의 파편 주머니(대)": [1, 232],
      // 로아샵 효율: 한 패키지(전투 지원)는 구성품 시세가 모두 있고, 성장 패키지는 용암의 숨결이 없어 미확인.
      "상급 아비도스 융화 재료": [1, 271],
      "빛나는 정령의 회복약": [1, 30],
      "빛나는 암흑 수류탄": [1, 25],
      "빛나는 성스러운 폭탄": [1, 28],
      "아드로핀 물약": [1, 15],
      "각성 물약": [1, 12],
      // 아비도스 제작 손익: 벌목·채광·수렵·고고학·식물채집 재료와 결과물. 낚시의 "생선"은 없어 미확인.
      "아비도스 융화 재료": [1, 90],
      "아비도스 목재": [100, 1000], "부드러운 목재": [100, 400], "목재": [100, 100],
      "아비도스 철광석": [100, 1100], "묵직한 철광석": [100, 420], "철광석": [100, 90],
      "아비도스 두툼한 생고기": [100, 1050], "다듬은 생고기": [100, 380], "두툼한 생고기": [100, 95],
      "아비도스 태양 잉어": [100, 980], "붉은 살 생선": [100, 390],
      "아비도스 유물": [100, 1200], "희귀한 유물": [100, 450], "고대 유물": [100, 110],
      "아비도스 들꽃": [100, 950], "수줍은 들꽃": [100, 360], "들꽃": [100, 80],
      // 생명의 기운 효율: 특별 등급(낚시는 없음). 낚시의 "생선"이 없어 낚시는 미확인.
      "튼튼한 목재": [100, 600], "단단한 철광석": [100, 650], "진귀한 가죽": [100, 20], "진귀한 유물": [100, 15], "화사한 들꽃": [100, 300],
    };
    const observedAt = nowIso();
    const items = [...new Set(request.names.map((n) => n.trim()))].map((name) => {
      const empty = { name, unitPriceGold: null, sourceItemName: null, bundleCount: null, bundlePrice: null, contentsPerItem: null, observedAt };
      if (name === "운명의 파편")
        return { ...empty, status: "PRICED", unitPriceGold: 0.077333, sourceItemName: "운명의 파편 주머니(대)", bundleCount: 1, bundlePrice: 232, contentsPerItem: 3000 };
      // MOCK_PRICE_UNAVAILABLE_REASON (api #600): why it has no price, e.g. RATE_LIMITED; unset = null.
      if (name === "용암의 숨결")
        return { ...empty, status: "PRICE_UNAVAILABLE", sourceItemName: name, bundleCount: 1, unavailableReason: process.env.MOCK_PRICE_UNAVAILABLE_REASON || null };
      // 로아샵: 공식 거래소에서 사고팔 수 없는 품목(백엔드 UNTRADEABLE, 검색하지 않음).
      if (["고급 생명의 기운 회복물약", "중급 생명의 기운 회복물약", "환희의 전설 카드 팩", "환희의 전설~영웅 카드 팩"].includes(name))
        return { ...empty, status: "UNTRADEABLE" };
      const row = table[name];
      if (!row) return { ...empty, status: "NOT_FOUND" };
      const [bundleCount, bundlePrice] = row;
      return { ...empty, status: "PRICED", unitPriceGold: Math.round((bundlePrice / bundleCount) * 1e6) / 1e6, sourceItemName: name, bundleCount, bundlePrice };
    });
    return send({ code: "MATERIAL_PRICE_SUCCESS", message: "성공", data: { priceBasis: request.priceBasis, items } });
  }
  return send({}, 404);
}
// Synthetic refining plan with the backend's response shape. Rates and costs
// are invented round numbers, not game data.
function refiningPlan(request) {
  const weapon = request.equipmentType === "WEAPON";
  // 완갑 (api 완갑 PR, 11-02): its own table, 결정 materials and both breaths, no book or
  // growth support, grade null in the answer.
  const armGuard = request.equipmentType === "ARM_GUARD";
  const round = (v) => Math.round(v * 100) / 100;
  const baseBp = (target) => (armGuard ? Math.max(500, 1500 - target * 50) : Math.max(300, 1500 - (target - 11) * 80));
  // 현재 성공 확률 (api success-rate PR): without an explicit failure count, the k (0~10)
  // with rate = base × (1 + 0.1k); no such k → null (400 REFINING_SUCCESS_RATE_MISMATCH).
  let startFailures = request.currentFailedAttempts ?? 0;
  let failedAttemptsFrom = "REQUEST";
  if (request.currentFailedAttempts == null && request.currentSuccessRate != null) {
    const k = (request.currentSuccessRate / (baseBp(request.fromStage + 1) / 100) - 1) * 10;
    if (Math.abs(k - Math.round(k)) > 0.001 || k < -0.001 || k > 10.001) return null;
    startFailures = Math.round(k);
    failedAttemptsFrom = "SUCCESS_RATE";
    // api #830: the energy must be reachable after those failures, between no breath/book
    // on any try and this mock's breath × book on every try (100% cap, open at 10).
    const base = baseBp(request.fromStage + 1);
    let low = 0, high = 0;
    for (let i = 0; i < startFailures; i++) {
      const rate = base * (1 + 0.1 * i);
      low += Math.floor((rate * 100) / 215) / 100;
      high += Math.floor((Math.min(10000, rate * 1.5 * 1.3) * 100) / 215) / 100;
    }
    const energy = request.currentArtisanEnergy ?? 0;
    if (energy < low - 0.001 || (startFailures < 10 && energy > high + 0.001)) return "ENERGY";
  }
  const stages = [];
  for (let target = request.fromStage + 1; target <= request.toStage; target++) {
    const rate = armGuard
      ? baseBp(target) * (request.useBreath ? 1.5 : 1)
      : baseBp(target) * (request.useBreath ? 1.5 : 1) * (request.useBook && target <= 20 ? 1.3 : 1);
    const maxAttempts = Math.ceil(21500 / rate) + 1;
    const expectedAttempts = round(maxAttempts * 0.42);
    const per = armGuard ? [
      ["운명의 파괴석 결정", 200 + target * 20],
      ["운명의 수호석 결정", 600 + target * 60],
      ["위대한 운명의 돌파석", 10 + target],
      ["상급 아비도스 융화 재료", 8 + target],
      ["운명의 파편", 5000 + target * 300],
      ...(request.useBreath ? [["용암의 숨결", 12], ["빙하의 숨결", 12]] : []),
    ] : [
      [weapon ? "운명의 파괴석" : "운명의 수호석", weapon ? 1000 + target * 30 : 1500 + target * 40],
      ["운명의 돌파석", 20 + target],
      ["아비도스 융화 재료", 12 + target],
      ["운명의 파편", 6000 + target * 200],
      ...(request.useBreath ? [[weapon ? "용암의 숨결" : "빙하의 숨결", 20]] : []),
      ...(request.useBook && target <= 20 ? [[(weapon ? "야금술 : 업화 " : "재봉술 : 업화 ") + (target <= 14 ? "[11-14]" : target <= 18 ? "[15-18]" : "[19-20]"), 1]] : []),
    ];
    const gold = (armGuard ? 3000 : weapon ? 2400 : 1800) + target * 60;
    const goldPer = !armGuard && request.growthSupport && request.grade === "UPHWA" && target <= 18 ? gold * 0.8 : gold;
    stages.push({
      targetStage: target,
      startFailedAttempts: target === request.fromStage + 1 ? startFailures : 0,
      firstAttemptSuccessRateBp: Math.round(rate),
      expectedAttempts,
      medianAttempts: Math.round(maxAttempts * 0.36),
      p90Attempts: Math.round(maxAttempts * 0.88),
      maxAttempts,
      expectedMaterials: per.map(([name, n]) => ({ name, amount: round(n * expectedAttempts) })),
      worstCaseMaterials: per.map(([name, n]) => ({ name, amount: n * maxAttempts })),
      expectedGold: round(goldPer * expectedAttempts),
      worstCaseGold: Math.round(goldPer * maxAttempts),
      // The api's shape for a plain (not OPTIMAL) plan without growth cost:
      // these are all null (contract resync, web #1492).
      growth: null,
      breathPath: null,
      expectedBreaths: null,
      expectedBooks: null,
      expectedCostGold: null,
    });
  }
  const sum = (key) => {
    const totals = new Map();
    for (const stage of stages) for (const item of stage[key]) totals.set(item.name, round((totals.get(item.name) ?? 0) + item.amount));
    return [...totals].map(([name, amount]) => ({ name, amount }));
  };
  return {
    code: "REFINING_PLAN_SUCCESS",
    message: "성공",
    data: {
      ruleVersion: armGuard ? "t4-vambrace-v1" : "t4-refining-v1",
      source: { name: "합성 목 데이터", commit: "mock", license: "테스트 전용", crossCheckedWith: "없음", verifiedOn: "2026-10-05" },
      grade: armGuard ? null : request.grade, equipmentType: request.equipmentType, fromStage: request.fromStage, toStage: request.toStage,
      useBreath: !!request.useBreath, useBook: armGuard ? false : !!request.useBook, growthSupport: armGuard ? false : !!request.growthSupport,
      failedAttemptsFrom,
      // Fields the live api already sends for a plain plan (contract resync, web #1492):
      // no OPTIMAL, no growth cost (api defaults), no market prices needed.
      breath: request.useBreath ? "MAX" : "NONE",
      growthCost: false,
      expResearch: !armGuard,
      growthSource: { ruleVersion: "mock-growth", name: "합성 목 데이터", crossCheckedWith: "없음", researchText: "합성 목 데이터", verifiedOn: "2026-10-05" },
      nonGold: [],
      pricesObservedAt: null,
      expectedCostGold: null,
      stages,
      expectedMaterials: sum("expectedMaterials"),
      worstCaseMaterials: sum("worstCaseMaterials"),
      expectedGold: round(stages.reduce((a, st) => a + st.expectedGold, 0)),
      worstCaseGold: stages.reduce((a, st) => a + st.worstCaseGold, 0),
      assumptions: ["합성 목 데이터: 실제 확률·비용이 아니에요.", "실링과 상급 재련은 포함하지 않아요."],
    },
  };
}
// Price alerts (M33, api #482): anonymous subscriptions kept in memory. An
// endpoint outside the push services is refused like the backend does; one
// containing "undelivered" plays a browser whose push service refuses the
// confirmation. The key is a placeholder (e2e stubs PushManager.subscribe).
const ALERT_PUSH_HOSTS = /^https:\/\/(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com|[a-z0-9-]+\.notify\.windows\.com)\//;
const alertItems = () => [
  { itemId: 6861012, itemName: "아비도스 융화 재료", currentMinPrice: 95, observedAt: new Date(Date.now() - 30_000).toISOString() },
  { itemId: 6861013, itemName: "상급 아비도스 융화 재료", currentMinPrice: 130, observedAt: new Date(Date.now() - 30_000).toISOString() },
  { itemId: 66102006, itemName: "운명의 파괴석", currentMinPrice: 171, observedAt: new Date(Date.now() - 600_000).toISOString() },
];
const alertSubscriptions = new Map();
async function alerts(req, url, send) {
  const ok = (data) => send({ code: "ALERT_SUCCESS", message: "시세 알림 요청에 성공했습니다.", data });
  const fail = (code, status) => send({ code, message: "private" }, status);
  const readBody = async () => {
    let body = "";
    for await (const chunk of req) body += chunk;
    try {
      return JSON.parse(body || "null");
    } catch {
      return null;
    }
  };
  if (url.pathname === "/api/v1/alerts/vapid-public-key" && req.method === "GET")
    return ok({ publicKey: Buffer.concat([Buffer.from([4]), Buffer.alloc(64, 7)]).toString("base64url") });
  if (url.pathname === "/api/v1/alerts/items" && req.method === "GET") return ok(alertItems());
  if (url.pathname === "/api/v1/alerts/subscriptions" && req.method === "POST") {
    const body = await readBody();
    if (!body?.endpoint || !ALERT_PUSH_HOSTS.test(body.endpoint) || !body.keys?.p256dh || !body.keys?.auth)
      return fail("ALERT_INVALID_SUBSCRIPTION", 400);
    if (body.endpoint.includes("undelivered")) return fail("ALERT_PUSH_NOT_DELIVERED", 400);
    // Same endpoint again: same subscription, new token, old conditions gone.
    const previous = [...alertSubscriptions.entries()].find(([, s]) => s.endpoint === body.endpoint);
    const subscriptionId = previous?.[0] ?? randomUUID();
    const manageToken = randomBytes(32).toString("base64url");
    alertSubscriptions.set(subscriptionId, { endpoint: body.endpoint, token: manageToken, conditions: [] });
    return ok({ subscriptionId, manageToken });
  }
  const match = /^\/api\/v1\/alerts\/subscriptions\/([^/]+)(\/conditions(?:\/([^/]+))?)?$/.exec(url.pathname);
  if (!match) return fail("NOT_FOUND", 404);
  const subscription = alertSubscriptions.get(match[1]);
  if (!subscription || req.headers["x-alert-token"] !== subscription.token) return fail("ALERT_SUBSCRIPTION_NOT_FOUND", 404);
  const view = (condition) => {
    const item = alertItems().find((i) => i.itemId === condition.itemId);
    const matchedNow =
      condition.comparator === "AT_OR_BELOW" ? item.currentMinPrice <= condition.price : item.currentMinPrice >= condition.price;
    return { ...condition, itemName: item.itemName, matchedNow, currentMinPrice: item.currentMinPrice, observedAt: item.observedAt };
  };
  if (!match[2] && req.method === "DELETE") {
    alertSubscriptions.delete(match[1]);
    return ok(null);
  }
  if (match[2] && !match[3] && req.method === "GET") return ok(subscription.conditions.map(view));
  if (match[2] && !match[3] && req.method === "POST") {
    const body = await readBody();
    if (!body || !["AT_OR_BELOW", "AT_OR_ABOVE"].includes(body.comparator) || !(body.price >= 0.01))
      return fail("INVALID_REQUEST", 400);
    if (!alertItems().some((i) => i.itemId === body.itemId)) return fail("ALERT_ITEM_NOT_ALERTABLE", 400);
    if (subscription.conditions.length >= 10) return fail("ALERT_TOO_MANY_CONDITIONS", 400);
    const condition = {
      conditionId: randomUUID(),
      itemId: body.itemId,
      comparator: body.comparator,
      price: body.price,
      lastSentAt: null,
      createdAt: new Date().toISOString(),
    };
    subscription.conditions.push(condition);
    return ok(view(condition));
  }
  if (match[3] && req.method === "DELETE") {
    const before = subscription.conditions.length;
    subscription.conditions = subscription.conditions.filter((c) => c.conditionId !== match[3]);
    return subscription.conditions.length < before ? ok(null) : fail("ALERT_CONDITION_NOT_FOUND", 404);
  }
  return fail("INVALID_REQUEST", 405);
}
const port = Number(process.env.MOCK_PORT || 4180);
createServer(async (req, res) => {
  const url = new URL(req.url, `http://127.0.0.1:${port}`);
  // MOCK_MARKET_DELAY_MS: a slow market backend (server prefetch times out, QA #180).
  if (url.pathname.startsWith("/api/v1/markets") && process.env.MOCK_MARKET_DELAY_MS)
    await new Promise((resolve) => setTimeout(resolve, Number(process.env.MOCK_MARKET_DELAY_MS)));
  const send = (body, status = 200, headers = {}) => {
    res.writeHead(status, {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
      ...headers,
    });
    res.end(JSON.stringify(body));
  };
  if (url.pathname === "/__counts") return send(counts);
  // Every backend path asked, by path (a switched-off tool must ask none: web #2113, off = 0 calls).
  counts.byPath ??= {};
  counts.byPath[url.pathname] = (counts.byPath[url.pathname] ?? 0) + 1;
  if (url.pathname.startsWith("/api/v1/alerts/")) return alerts(req, url, send);
  // Planned failures (QA, PM-프론트 #236 follow-up): the next N backend requests
  // to a path answer with an error, whether the web server (prefetch) or the
  // browser (through the proxy) makes them. Arm:
  //   POST /__fail {"path": "/api/v1/characters/popular", "status": 502, "times": 2}
  // ("code" optional, Retry-After 30 on 429). DELETE /__fail clears them.
  if (url.pathname === "/__fail") {
    if (req.method === "DELETE") {
      failures.clear();
      return send({ ok: true });
    }
    if (req.method !== "POST") return send({ code: "INVALID_REQUEST", message: "POST or DELETE" }, 405);
    let body = "";
    for await (const chunk of req) body += chunk;
    // A bad plan answers 400; it never takes the mock (and every e2e run) down.
    let plan;
    try {
      plan = JSON.parse(body || "{}");
    } catch {
      return send({ code: "INVALID_REQUEST", message: "JSON body" }, 400);
    }
    if (typeof plan.path !== "string" || !plan.path.startsWith("/"))
      return send({ code: "INVALID_REQUEST", message: "path required" }, 400);
    failures.set(plan.path, { status: Number(plan.status) || 502, times: Number(plan.times) || 1, code: plan.code });
    return send({ ok: true, armed: Object.fromEntries(failures) });
  }
  // The user's own API key (BYOK, api #804): the web server forwards it as
  // X-LK-User-Key on the two character reads. GET /__userkeys answers, per
  // "search:<name>" or "siblings:<name>", the last four characters of the key
  // the latest request carried (null without one). Synthetic keys only: a
  // middle part "invalid" answers 401 USER_KEY_INVALID, "limited" 429.
  if (url.pathname === "/__userkeys") return send(userKeys);
  if (url.pathname === "/api/v1/characters/search" || url.pathname === "/api/v1/characters/siblings") {
    const key = req.headers["x-lk-user-key"];
    userKeys[`${url.pathname.split("/").pop()}:${url.searchParams.get("characterName")}`] =
      typeof key === "string" ? key.slice(-4) : null;
    const part = typeof key === "string" ? key.split(".")[1] : "";
    if (part === "invalid") return send({ code: "USER_KEY_INVALID", message: "key refused" }, 401);
    if (part === "limited") return send({ code: "USER_KEY_RATE_LIMITED", message: "key limited" }, 429, { "Retry-After": "5" });
  }
  const planned = failures.get(url.pathname);
  if (planned && planned.times > 0) {
    planned.times -= 1;
    if (planned.times === 0) failures.delete(url.pathname);
    const code = planned.code ?? (planned.status === 429 ? "LOST_ARK_RATE_LIMITED" : planned.status === 503 ? "CHARACTER_CACHE_UNAVAILABLE" : "LOST_ARK_API_ERROR");
    return send({ code, message: "planned failure" }, planned.status, planned.status === 429 ? { "Retry-After": "30" } : {});
  }
  // T4 악세 경매 검색기 (N13, backend #431). Synthetic listings (not game data):
  // page 1 of a main-stat range search is partial (complete false, nextPage 2),
  // one listing is bid-only (buyPrice null), one cannot be traded again; minQuality
  // 99 answers 503 MARKET_SEARCH_BUSY with Retry-After.
  if (url.pathname === "/api/v1/markets/auctions/accessories/search" && req.method === "POST") {
    counts.accessorySearch = (counts.accessorySearch || 0) + 1;
    let body = "";
    for await (const chunk of req) body += chunk;
    const request = JSON.parse(body);
    if (request.minQuality === 99) {
      return send({ code: "MARKET_SEARCH_BUSY", message: "검색이 몰리고 있습니다.", data: null }, 503, { "Retry-After": "30" });
    }
    const page = request.page ?? 1;
    const ranged = request.mainStatRangeMinPct != null;
    const polishLine = (name, option, shortName, value, level) => ({ name, option, shortName, value, percentage: true, level });
    const listing = (i, extra = {}) => ({
      name: `테스트 장신구 ${page}-${i}`,
      grade: "고대",
      quality: 90 - i,
      polish: [
        polishLine("적에게 주는 피해 증가", "ENEMY_DAMAGE", "적주피", 2.0, "HIGH"),
        polishLine("추가 피해", "ADDITIONAL_DAMAGE", "추피", 1.6, "MID"),
        { name: "최대 생명력", option: null, shortName: null, value: 3250, percentage: false, level: null },
      ],
      polishStage: 3,
      enlightenment: 13,
      mainStat: 17000 - i * 100,
      mainStatRangePct: 68.5 - i,
      tradeAllowCount: 2,
      buyPrice: 1_200_000 + page * 100_000 + i * 50_000,
      bidStartPrice: 900_000,
      endDate: "2026-10-14T12:00:00Z",
      // An official CDN icon, as the search answer carries (the card shows it).
      icon: "https://cdn-lostark.game.onstove.com/efui_iconatlas/acc/acc_215.png",
      baseEffects: [],
      ...extra,
    });
    const items = [
      listing(1),
      listing(2, { buyPrice: null }),
      listing(3, { tradeAllowCount: 0 }),
    ];
    return send({
      code: "AUCTION_SEARCH_SUCCESS",
      message: "장신구 경매 검색에 성공했습니다.",
      data: {
        ruleVersion: "accessory-search-v1",
        totalCount: 245,
        page,
        observedAt: "2026-10-12T03:00:00Z",
        cached: false,
        complete: !ranged || page > 1,
        scannedPages: ranged ? 3 : 1,
        nextPage: ranged && page === 1 ? 4 : null,
        items,
      },
    });
  }
  // Auction cell history (api #920): one cell's last seen lowest price by day, newest first,
  // 45 stored days (a 5-day hole 20–24 days ago on ranges past 30), today partial. 작열 1레벨
  // (still PENDING on the board) has no rows yet.
  if (url.pathname === "/api/v1/markets/auctions/gems/history" || url.pathname === "/api/v1/markets/auctions/accessories/history") {
    const gem = url.pathname.includes("/gems/");
    const range = url.searchParams.get("range") ?? "14d";
    const span = { "7d": 7, "14d": 14, "30d": 30, "90d": 90, "365d": 365 }[range];
    if (!span) return send({ code: "INVALID_REQUEST", message: "range" }, 400);
    const empty = gem && url.searchParams.get("kind") === "작열" && url.searchParams.get("level") === "1";
    const seed = gem ? Number(url.searchParams.get("level")) * 7 + (url.searchParams.get("kind") === "겁화" ? 3 : 0) : (url.searchParams.get("levels") ?? "").length * 5;
    const base = gem ? 40000 * Math.pow(1.9, Number(url.searchParams.get("level")) - 5) : 180000 + seed * 9000;
    const day = (d) => new Date(Date.now() - d * 86400000).toISOString().slice(0, 10);
    const kept = empty ? 0 : Math.min(span, 45);
    const days = Array.from({ length: kept }, (_, d) => d)
      .filter((d) => !(span > 30 && d >= 20 && d <= 24))
      .map((d) => ({ date: day(d), minBuyPrice: Math.round(base * (1 + Math.sin(seed + d / 3) * 0.06)), totalCount: 20 + ((seed + d * 7) % 60), observedAt: new Date(Date.now() - d * 86400000 - 3600000).toISOString(), partial: d === 0 }));
    return send({ code: gem ? "AUCTION_GEMS_SUCCESS" : "AUCTION_ACCESSORIES_SUCCESS", message: "성공", data: { ruleVersion: "auction-board-v1", range, recordedSince: empty ? null : day(44), storedDays: days.length, days } });
  }
  // T4 gem auction board and listings (api #139): synthetic prices; 작열 1레벨
  // is still PENDING (blank cell), 겁화 10레벨 has listings over two pages.
  if (url.pathname === "/api/v1/markets/auctions/gems") {
    const observedAt = new Date(Date.now() - 4 * 60_000).toISOString();
    const cells = ["겁화", "작열"].flatMap((kind) =>
      [10, 9, 8, 7, 6, 5, 4, 3, 2, 1].map((level) => {
        const pending = kind === "작열" && level === 1;
        // api #690: 작열 2레벨's fresh value ran out; the last one, seen 2 hours before.
        const stale = kind === "작열" && level === 2;
        const price = Math.round((kind === "겁화" ? 2.4 : 1.1) * 3 ** (level - 1) * 40);
        return {
          kind, level, itemName: `${level}레벨 ${kind}의 보석`,
          minBuyPrice: pending ? null : price,
          totalCount: pending ? null : 30 + level * 7,
          previousDayChangeRate: pending ? null : level % 3 === 0 ? -2.5 : level % 3 === 1 ? 4 : 0,
          observedAt: pending ? null : stale ? new Date(Date.now() - 2 * 3_600_000).toISOString() : observedAt,
          status: pending ? "PENDING" : "READY",
          ...(stale ? { stale: true } : {}),
        };
      }),
    );
    return send({ code: "AUCTION_GEMS_SUCCESS", message: "ok", data: { ruleVersion: "auction-board-v1", complete: false, cells } });
  }
  // Gem listings by class and skill (api #542): two classes; 바드's 윈드 오브
  // 뮤직 works on 작열 only, so it is not offered for a 겁화 cell.
  if (url.pathname === "/api/v1/markets/auctions/gems/skills") {
    return send({
      code: "AUCTION_GEM_SKILLS_SUCCESS",
      message: "ok",
      data: {
        checkedOn: "2026-10-18",
        classes: [
          { className: "바드", skills: [{ code: 21170, name: "사운드 쇼크", kinds: ["겁화", "작열"] }, { code: 21140, name: "윈드 오브 뮤직", kinds: ["작열"] }] },
          { className: "블래스터", skills: [{ code: 30210, name: "플라즈마 스톰", kinds: ["겁화", "작열"] }] },
        ],
      },
    });
  }
  // The filter switched off on the backend (MARKET_GEM_FILTER_ENABLED=false)
  // while a shared address still names a class: '필터꺼짐' answers as it would.
  if (url.pathname === "/api/v1/markets/auctions/gems/listings" && url.searchParams.get("className") === "필터꺼짐")
    return send({ code: "GEM_FILTER_DISABLED", message: "직업·스킬 필터가 꺼져 있습니다." }, 404);
  if (url.pathname === "/api/v1/markets/auctions/gems/listings" && url.searchParams.get("className")) {
    const kind = url.searchParams.get("kind");
    const level = Number(url.searchParams.get("level"));
    const className = url.searchParams.get("className");
    const skill = url.searchParams.get("skill") ? Number(url.searchParams.get("skill")) : null;
    const skills = { 바드: { 21170: "사운드 쇼크", 21140: "윈드 오브 뮤직" }, 블래스터: { 30210: "플라즈마 스톰" } }[className];
    if (!skills || (skill && !skills[skill]) || (skill === 21140 && kind !== "작열"))
      return send({ code: "INVALID_GEM_FILTER", message: "보석 매물 직업·스킬 조건이 올바르지 않습니다.", data: null }, 400);
    const name = skill ? skills[skill] : Object.values(skills)[0];
    const items = [0, 1].map((i) => ({
      name: `${level}레벨 ${kind}의 보석`,
      grade: "고대",
      quality: null,
      buyPrice: 1000 * (i + 1) + 300_000,
      bidPrice: 0,
      bidStartPrice: 200_000,
      endDate: new Date(Date.now() + (i + 1) * 3_600_000).toISOString(),
      tradeAllowCount: 2,
      options: [{ type: "GEM_SKILL_DAMAGE", name, value: 44, percentage: true, level: null, className }],
    }));
    return send({
      code: "AUCTION_LISTINGS_SUCCESS",
      message: "ok",
      data: { totalCount: 2, page: 1, observedAt: new Date().toISOString(), items, filter: { className, skill, skillName: skill ? name : null } },
    });
  }
  if (url.pathname === "/api/v1/markets/auctions/gems/listings") {
    const kind = url.searchParams.get("kind");
    const level = Number(url.searchParams.get("level"));
    const page = Number(url.searchParams.get("page") ?? 1);
    const total = kind === "겁화" && level === 10 ? 14 : 3;
    const start = (page - 1) * 10;
    const items = Array.from({ length: Math.max(0, Math.min(10, total - start)) }, (_, i) => ({
      name: `${level}레벨 ${kind}의 보석`,
      grade: "고대",
      quality: null,
      buyPrice: 1000 * (start + i + 1) + 250_000,
      bidPrice: 0,
      bidStartPrice: 200_000,
      endDate: new Date(Date.now() + (start + i + 1) * 3_600_000).toISOString(),
      tradeAllowCount: i % 4 === 3 ? 0 : 2,
      icon: "https://cdn-lostark.game.onstove.com/efui_iconatlas/use/use_12_105.png",
      options: [{ type: "GEM_SKILL_DAMAGE", name: "합성 스킬", value: 44, percentage: true, level: null, className: i % 2 ? "바드" : "블래스터" }],
    }));
    return send({ code: "AUCTION_LISTINGS_SUCCESS", message: "ok", data: { totalCount: total, page, observedAt: new Date().toISOString(), items } });
  }
  // T4 accessory auction board and listings (api #139): synthetic prices by
  // key polish grade combinations; the ring's 하중 cell is still PENDING.
  if (url.pathname === "/api/v1/markets/auctions/accessories") {
    const role = url.searchParams.get("role") ?? "DEALER";
    const grade = url.searchParams.get("grade") ?? "ANCIENT";
    const minQuality = Number(url.searchParams.get("minQuality") ?? 70);
    const opt = (key, shortName) => ({ key, officialName: `${shortName} 증가`, shortName, values: [0.55, 1.2, 2] });
    const options = role === "SUPPORT"
      ? { NECKLACE: [opt("BRAND", "낙인력"), opt("IDENTITY", "아덴")], EARRING: [opt("WEAPON_ATTACK_PCT", "무공%")], RING: [opt("ALLY_ATTACK", "아공강"), opt("ALLY_DAMAGE", "아피강")] }
      : { NECKLACE: [opt("ENEMY_DAMAGE", "적주피"), opt("ADDITIONAL_DAMAGE", "추피")], EARRING: [opt("WEAPON_ATTACK_PCT", "무공%"), opt("ATTACK_PCT", "공%")], RING: [opt("CRIT_DAMAGE", "치피"), opt("CRIT_RATE", "치적")] };
    const word = { HIGH: "상", MID: "중", LOW: "하" };
    const pairs = [["HIGH", "HIGH"], ["HIGH", "MID"], ["MID", "HIGH"], ["MID", "MID"], ["HIGH", "LOW"], ["LOW", "HIGH"], ["MID", "LOW"], ["LOW", "MID"]];
    const observedAt = new Date(Date.now() - 3 * 60_000).toISOString();
    const slots = [["NECKLACE", "목걸이", 9], ["EARRING", "귀걸이", 5], ["RING", "반지", 4]].map(([slot, slotName, base]) => {
      const opts = options[slot];
      const combos = opts.length === 1 ? [["HIGH"], ["MID"], ["LOW"]] : pairs;
      return {
        slot, slotName, options: opts,
        cells: combos.map((levels, i) => {
          // 하상: a combination the board still shows (중하·하중 are left out, user 11-02).
          const pending = slot === "RING" && levels.join() === "LOW,HIGH";
          return {
            levels, label: levels.map((l) => word[l]).join(""),
            optionLabels: levels.map((l, k) => `${opts[k].shortName} ${word[l]}`),
            minBuyPrice: pending ? null : Math.round((base * 100_000 / (i + 1)) * (grade === "RELIC" ? 0.4 : 1)),
            totalCount: pending ? null : 4 + i * 3,
            previousDayChangeRate: pending ? null : i % 2 ? -3 : 1.5,
            observedAt: pending ? null : observedAt,
            status: pending ? "PENDING" : "READY",
          };
        }),
      };
    });
    return send({ code: "AUCTION_ACCESSORIES_SUCCESS", message: "ok", data: { ruleVersion: "auction-board-v1", grade, role, minQuality: minQuality || null, complete: false, slots } });
  }
  if (url.pathname === "/api/v1/markets/auctions/accessories/listings") {
    const slot = url.searchParams.get("slot");
    const page = Number(url.searchParams.get("page") ?? 1);
    const total = slot === "NECKLACE" ? 12 : 2;
    const start = (page - 1) * 10;
    const names = { NECKLACE: "합성 목걸이", EARRING: "합성 귀걸이", RING: "합성 반지" };
    const items = Array.from({ length: Math.max(0, Math.min(10, total - start)) }, (_, i) => ({
      name: names[slot] ?? "합성 장신구",
      grade: "고대",
      quality: 70 + ((start + i) % 30),
      buyPrice: 500_000 + (start + i) * 25_000,
      bidPrice: 0,
      bidStartPrice: 400_000,
      endDate: new Date(Date.now() + (start + i + 1) * 3_600_000).toISOString(),
      tradeAllowCount: 2,
      icon: "https://cdn-lostark.game.onstove.com/efui_iconatlas/acc/acc_215.png",
      options: [
        { type: "ACCESSORY_UPGRADE", name: "적주피", value: 2, percentage: true, level: "HIGH", className: null },
        { type: "ACCESSORY_UPGRADE", name: "추피", value: 1.6, percentage: true, level: "MID", className: null },
      ],
    }));
    return send({ code: "AUCTION_LISTINGS_SUCCESS", message: "ok", data: { totalCount: total, page, observedAt: new Date().toISOString(), items } });
  }
  if (url.pathname.startsWith("/api/v1/markets/"))
    return market(url, req, send);
  if (url.pathname === "/api/v1/refining/plans" && req.method === "POST") {
    counts.refining = (counts.refining || 0) + 1;
    let body = "";
    for await (const chunk of req) body += chunk;
    const request = JSON.parse(body);
    if (request.fromStage === 24 && request.toStage === 25 && request.currentFailedAttempts === 10)
      return send({ code: "INVALID_REQUEST" }, 400);
    const plan = refiningPlan(request);
    if (!plan) return send({ code: "REFINING_SUCCESS_RATE_MISMATCH", message: "현재 성공 확률이 이 단계의 값과 맞지 않습니다." }, 400);
    if (plan === "ENERGY") return send({ code: "REFINING_ARTISAN_ENERGY_MISMATCH", message: "현재 성공 확률과 장인의 기운이 맞지 않습니다." }, 400);
    return send(plan);
  }
  // M42 특수 재련 돌파석 가치 (api #1099 special-stone-values): the api's integration-test sample
  // (tests/refining-fixtures/special-stone-values.json, api develop c570b6e7). Every 전율 weapon / armour target 11–24
  // copies the sample's OK row (무기 20 → 21) with the per-try count and base rate of its stage (계산 검증's table) and a
  // synthetic cost that grows with the stage; armour uses its own breath. Prices override the sample's unit prices and
  // the cost follows the one-try cost; a name no row uses is 400 (as the api). 업화, 완갑 and 10 copy the UNSUPPORTED row.
  if (url.pathname === "/api/v1/refining/special-stone-values" && req.method === "POST") {
    counts.refiningSpecial = (counts.refiningSpecial || 0) + 1;
    let body = "";
    for await (const chunk of req) body += chunk;
    const request = JSON.parse(body);
    const sample = JSON.parse(readFileSync(new URL("./refining-fixtures/special-stone-values.json", import.meta.url), "utf8"));
    const [ok, unsupported] = sample.data.rows;
    const perTry = { WEAPON: [30, 30, 35, 35, 35, 40, 40, 40, 45, 45, 50, 50, 60, 60], ARMOR: [12, 12, 14, 14, 14, 16, 16, 16, 18, 18, 20, 20, 24, 24] };
    const rateBp = [500, 500, 400, 400, 400, 300, 300, 300, 150, 150, 100, 100, 50, 50];
    const prices = new Map((request.prices ?? []).map((p) => [p.name, p.unitPriceGold]));
    const used = new Set([...ok.normalTry.materials.map((m) => m.name), ok.normalTry.breath.name, "빙하의 숨결"]);
    if ([...prices.keys()].some((name) => !used.has(name)))
      return send({ code: "INVALID_REQUEST", message: "요청한 단계가 쓰지 않는 재료 이름입니다." }, 400);
    const rows = request.targets.map((t) => {
      const i = t.fromStage - 11;
      if (t.grade !== "JEONYUL" || t.equipmentType === "ARM_GUARD" || i < 0)
        return { ...unsupported, grade: t.grade, equipmentType: t.equipmentType, fromStage: t.fromStage, targetStage: t.fromStage + 1 };
      const armor = t.equipmentType === "ARMOR";
      const materials = ok.normalTry.materials.map((m) => {
        const unit = prices.get(m.name) ?? m.unitPriceGold;
        return { ...m, unitPriceGold: unit, gold: Math.round(m.amount * unit * 100) / 100 };
      });
      const breathName = armor ? "빙하의 숨결" : ok.normalTry.breath.name;
      const breath = { ...ok.normalTry.breath, name: breathName, unitPriceGold: prices.get(breathName) ?? (armor ? 385 : ok.normalTry.breath.unitPriceGold) };
      const without = Math.round(materials.reduce((sum, m) => sum + m.gold, 0) + ok.normalTry.refineGold);
      const scale = (armor ? 0.35 : 1) * (0.4 + 0.06 * i);
      const attempts = Math.round((ok.expectedNormalAttempts * (0.5 + 0.05 * i)) * 100) / 100;
      const cost = Math.round(without * attempts * scale * 100) / 100;
      const averageNeeded = perTry[t.equipmentType][i] / (rateBp[i] / 10_000);
      return {
        ...ok,
        grade: t.grade,
        equipmentType: t.equipmentType,
        fromStage: t.fromStage,
        targetStage: t.fromStage + 1,
        perTry: perTry[t.equipmentType][i],
        baseRateBp: rateBp[i],
        averageNeeded,
        expectedNormalAttempts: attempts,
        expectedNormalCostGold: cost,
        valuePerStoneGold: Math.round((cost / averageNeeded) * 10) / 10,
        normalTry: { ...ok.normalTry, materials, breath, costWithoutBreathGold: without, costWithMaxBreathGold: Math.round(without + breath.max * breath.unitPriceGold) },
      };
    });
    return send({ ...sample, data: { ...sample.data, priceBasis: request.priceBasis ?? "CURRENT_MIN_PRICE", rows } });
  }
  // 상급 재련 (api #1091 advanced-plans, web #1951): the api's CI sample (tests/refining-fixtures/refining-advanced-plan.json),
  // one band per 10 stages crossed. Bands 0·20 copy the sample's first band, 10·30 its second (synthetic numbers, not
  // the model); a band started inside keeps the whole band's numbers. Weapon names its own materials. 전율 400; a
  // request from 39 answers 409 (price pending) so the screen's failure line can be seen.
  if (url.pathname === "/api/v1/refining/advanced-plans" && req.method === "POST") {
    counts.refiningAdvanced = (counts.refiningAdvanced || 0) + 1;
    let body = "";
    for await (const chunk of req) body += chunk;
    const request = JSON.parse(body);
    if (request.grade === "JEONYUL") return send({ code: "REFINING_ADVANCED_UNCONFIRMED", message: "운명의 전율 상급 재련은 아직 확인되지 않았습니다." }, 400);
    if (request.fromStage === 39) return send({ code: "REFINING_PRICE_PENDING", message: "재료 시세를 모으고 있습니다." }, 409);
    const sample = JSON.parse(readFileSync(new URL("./refining-fixtures/refining-advanced-plan.json", import.meta.url), "utf8"));
    const weapon = request.equipmentType === "WEAPON";
    const rename = (name) => (weapon ? { "빙하의 숨결": "용암의 숨결", "운명의 수호석": "운명의 파괴석" }[name] ?? name : name);
    const bands = [];
    for (let start = Math.floor(request.fromStage / 10) * 10; start < request.toStage; start += 10) {
      const template = sample.data.bands[(start / 10) % 2];
      bands.push({
        ...template,
        bandStart: start,
        fromStage: Math.max(request.fromStage, start),
        toStage: Math.min(request.toStage, start + 10),
        growthSupport: start < 20,
        expectedTurns: { ...template.expectedTurns, enhanced: start >= 20 ? 5 : null },
        policy: { ...template.policy, enhanced: start >= 20 ? "BOTH" : null },
        expectedMaterials: template.expectedMaterials.map((item) => ({ ...item, name: rename(item.name) })),
      });
    }
    const sum = (pick) => bands.reduce((total, band) => total + pick(band), 0);
    const materials = new Map();
    for (const band of bands) for (const item of band.expectedMaterials) materials.set(item.name, (materials.get(item.name) ?? 0) + item.amount);
    return send({
      ...sample,
      data: {
        ...sample.data,
        equipmentType: request.equipmentType,
        fromStage: request.fromStage,
        toStage: request.toStage,
        bands,
        temperingStages: [10, 20, 30].filter((stage) => stage > request.fromStage && stage < request.toStage),
        expectedMaterials: [...materials].map(([name, amount]) => ({ name, amount })),
        expectedRefineGold: sum((band) => band.expectedRefineGold),
        expectedCostGold: Math.ceil(sum((band) => band.expectedCostGold)),
      },
    });
  }
  // Combat-power simulator (backend #240). Stage A answers UNSUPPORTED for every
  // item like the real contract; "전투력계산" gets synthetic OK numbers (not game
  // formulas) so the computed path can be seen, "갱신됨" a 409.
  // Targets read the way backend #240 names them (CombatPowerSimulationService.describe).
  const powerTarget = (data, change) => {
    const { loadout } = data;
    const item = loadout.equipment[change.index];
    switch (change.kind) {
      case "GEM_LEVEL_ALL": return ["보석 전체", null];
      // api #1169: the part's own name, from its % now (전체: the sum, as the api says it).
      case "AVATAR_GRADE": {
        if (change.part === "ALL") return [AVATAR_TARGET.ALL, "합계 2.5%"];
        const row = AVATAR_ROWS.find((r) => r.part === change.part);
        return [AVATAR_TARGET[change.part] ?? change.part, AVATAR_PERCENT[row?.grade] ?? "읽지 못함"];
      }
      case "GEM_LEVEL": {
        const gem = loadout.gems.items.find((g) => g.slot === change.slot);
        // A character without that gem (e.g. "상세" on the spec-up goal path) still answers.
        if (!gem) return [`보석 ${change.slot}번`, null];
        return [`보석 ${gem.slot}번(${gem.name})`, String(gem.level)];
      }
      case "EQUIPMENT_REFINE": return [item?.name ?? "장비", item?.detail ? String(item.detail.refineLevel) : null];
      case "EQUIPMENT_QUALITY": return [item?.name ?? "장비", item?.detail ? String(item.detail.quality) : null];
      case "EQUIPMENT_ADVANCED_REFINE": return [item?.name ?? "장비", item?.detail ? String(item.detail.advancedRefineLevel ?? "") : null];
      case "POLISH": {
        const line = item.detail.polishEffects[change.line];
        return [`${item.name} 연마 ${change.line + 1}`, `${line.name} ${line.value}`];
      }
      case "BRACELET_EFFECT": {
        const bracelet = loadout.equipment.find((e) => e.type === "팔찌");
        return [`팔찌 효과 ${change.line + 1}`, bracelet.detail.braceletEffects[change.line].text];
      }
      case "ENGRAVING_LEVEL": {
        const e = loadout.engravings.arkPassiveEffects.find((x) => x.name === change.name);
        return [e.name, String(e.level)];
      }
      case "STONE_ENGRAVING": {
        const s = loadout.equipment.flatMap((e) => e.detail?.stoneEngravings ?? []).find((x) => x.name === change.name);
        return [`스톤 ${s.name}`, String(s.level)];
      }
      case "ARK_PASSIVE_POINT": {
        // 깨달음 카르마 (api #1004): its own target, from the level in the point's description.
        if (change.karmaLevel != null) {
          const point = loadout.arkPassive.points.find((x) => x.name === "깨달음");
          return ["깨달음 카르마", point?.description?.match(/(\d+)레벨/)?.[1] ?? null];
        }
        const p = loadout.arkPassive.points.find((x) => x.name === change.tree);
        return [`아크 패시브 ${p.name}`, String(p.value)];
      }
      case "ARK_GRID_CORE": {
        const s = loadout.arkGrid.slots.find((x) => x.index === change.slotIndex);
        return [s.name, `${s.grade} ${s.point}P`];
      }
      // As the api names it (api #1079 gemText, counted from 1 since its P3 follow-up, 백엔드 11-22): '<core> 젬 <n>',
      // the gem worn as its type, point and options.
      case "ARK_GRID_GEM": {
        const s = loadout.arkGrid.slots.find((x) => x.index === change.slotIndex);
        const g = s?.gems.find((x) => x.index === change.index);
        return [`${s?.name ?? "코어"} 젬 ${change.index + 1}`, g ? `${g.name.replace(/^.*: /, "")} ${g.corePoint}P ${g.options.map((o) => `${o.name} ${o.level}`).join(" · ")}` : null];
      }
      case "ARM_GUARD": {
        const g = loadout.equipment.find((x) => x.type === "완갑");
        return [g?.name ?? "팔 보호구", g ? `+${g.detail.refineLevel} ${g.grade}` : null];
      }
      default: return [change.kind, null];
    }
  };
  const powerTo = (change) =>
    // api #951: a line with no scoring option (NONE, no grade) reads in words, as the api says it.
    change.kind === "POLISH" ? (change.option === "NONE" ? "점수 옵션 없는 줄" : `${change.option} ${change.grade}`)
    : change.kind === "BRACELET_EFFECT" ? `${change.name} ${change.grade}`
    : change.kind === "ARK_GRID_CORE" ? `${change.grade} ${change.point}P`
    : change.kind === "ARK_GRID_GEM" ? `${change.gemType} ${change.point}P ${change.effects.map((e) => `${e.name} ${e.level}`).join(" · ")}`
    : change.kind === "ARM_GUARD" ? `+${change.level} ${change.grade}`
    // api #1169: "영웅 1%", "없음".
    : change.kind === "AVATAR_GRADE" ? (change.grade === "NONE" ? "없음" : `${{ LEGENDARY: "전설", HERO: "영웅" }[change.grade] ?? change.grade} ${AVATAR_PERCENT[change.grade] ?? ""}`.trim())
    : String(change.level ?? change.refine ?? change.quality ?? change.points ?? change.karmaLevel ?? "");
  const powerRead = (name) =>
    JSON.parse(readFileSync(new URL(`./combat-power-fixtures/${name}`, import.meta.url), "utf8"));
  // 스펙업 가이드(백엔드 #318 표본). '스펙업꺼짐'은 SPEC_UP_DISABLED, '스펙업시세'는
  // 비용 PENDING, 캐시에 없는 이름은 CHARACTER_NOT_CACHED.
  // 스펙업 목표 경로 (api #455). The backend sample (보석 8→9→10, 무기 품질) moved
  // onto the mock character's combat power and cut where it reaches the target,
  // as the backend stops there. '미존재' 404, '스펙업꺼짐' 404, '상세서포터' the
  // role reason with no steps, a target over twice today 400.
  // 스펙업 추천 순서 (api #794): the backend's sample (보석 8→9→10, 품질 unpriced)
  // moved onto the mock character's power, gem on slot 1 (extraCost as #794
  // @8bb6ee1 sends it). '스펙순서긴' repeats it to 14 steps (more than the first
  // 10 rows), '스펙순서몰림' is SPEC_UP_BUSY, '상세서포터' the role reason with no steps.
  // 재화 가치 (api #1162): freeCurrencies as the api takes it — 1~8 known groups, once each, comma-joined. Anything else
  // (an empty value too) is a 400, so a request the web should never send fails the test.
  if (url.pathname.startsWith("/api/v1/characters/spec-up") && url.searchParams.has("freeCurrencies")) {
    const FREE = ["SHARD", "LAVA_BREATH", "GLACIER_BREATH", "BOOK", "FUSION", "DESTRUCTION", "GUARDIAN", "LEAPSTONE"];
    const asked = url.searchParams.get("freeCurrencies").split(",");
    if (!asked.length || asked.length > 8 || new Set(asked).size !== asked.length || asked.some((v) => !FREE.includes(v)))
      return send({ code: "INVALID_REQUEST", message: "freeCurrencies", data: null }, 400);
  }
  if (url.pathname === "/api/v1/characters/spec-up/path") {
    counts.specUpPath = (counts.specUpPath || 0) + 1;
    const who = url.searchParams.get("characterName");
    const sort = url.searchParams.get("sort") ?? "EFFICIENCY";
    if (who === "스펙업꺼짐") return send({ code: "SPEC_UP_DISABLED", message: "", data: null }, 404);
    if (who === "미존재") return send({ code: "CHARACTER_NOT_CACHED", message: "", data: null }, 404);
    // Real answers (v0.3.15 readiness, api develop c76685dc: #1019 jumps, #1029 armor/완갑 with the CP stop, #1033 상재):
    // '실표본<n>' serves spec-up-fixtures/v0315/<n>-<SORT>.json as saved, names already placeholders.
    if (who?.startsWith("실표본")) {
      const file = new URL(`./spec-up-fixtures/v0315/${who.slice(3)}-${sort}.json`, import.meta.url);
      // 점수 효율 is offered by the list answer's supportOrderAvailable (on for '실표본', below).
      // The switch fields (api, v0.3.15, PM 총괄 11-21): saved on a stub api with both switches on, so 1 and 2 say so —
      // 실표본1 has no karma step (on, none picked: the note follows the field, not the steps); 3 and 4 stay as saved,
      // an api before the fields.
      const considered = { 1: true, 2: true }[who.slice(3)];
      if (existsSync(file)) {
        const saved = JSON.parse(readFileSync(file, "utf8"));
        if (considered) Object.assign(saved.data, { polishStepsConsidered: true, karmaStepsConsidered: true });
        return send(saved);
      }
    }
    // '범위카르마30' (api #1038, develop 7c96875d): 백엔드's real answer for a dealer whose karma is already 30 with the
    // karma switch on (karmaStepsConsidered true, no karma step) and the polish switch off. Names are placeholders.
    if (who === "범위카르마30")
      return send(JSON.parse(readFileSync(new URL("./spec-up-fixtures/character-spec-up-path-karma-considered.json", import.meta.url), "utf8")));
    // Busy every time: the web asks again after each Retry-After (3 times, api #989), then shows the notice.
    if (who === "스펙순서몰림") return send({ code: "SPEC_UP_BUSY", message: "", data: null }, 429, { "Retry-After": "2" });
    // 추천 순서 by score (api #967), offered where the api says it runs (supportOrderAvailable, api #971):
    // '점수순서서폿' answers sort=KRAKEN with the api's own supporter answer (#969 test, combat power null),
    // '점수순서딜러' with the sample in its 크라켄 점수 (combat power kept). Every other name: switch off.
    // api #993: every path answer carries knownCostTotal (the gold of the steps whose cost is known, their extraCost)
    // and unknownCostSteps (how many have none); 0 and 0 with no steps. Answers that set their own ('스펙순서비용모름…')
    // keep them, and '스펙순서비용모름옛' stays an answer from an api before #993. The supporter KRAKEN answer (the api's
    // #969 test answer, from before #993) gets them too, as today's api sends them (PM-프론트 #1778 P3).
    // Path rule (the web's cost note keys on it): every answer is on the coming rule, spec-up-path-v7 (api #1019 level
    // jumps); '스펙순서규칙6' on v6 (the api before #1019); '…옛' on the rule before #993 (v5) and '스펙순서규칙모름' on one
    // the web has not checked (v9), so their notes make no per-step claim (PM-프론트 #1793 P3, 11-20 22:53).
    const pathRule = { 스펙순서비용모름옛: "spec-up-path-v5", 스펙순서규칙6: "spec-up-path-v6", 스펙순서규칙모름: "spec-up-path-v9" };
    const withCostParts = (env) => {
      const data = env.data;
      if (data) data.ruleVersion = pathRule[who] ?? "spec-up-path-v7";
      // '스펙순서범위꺼짐': production after the switch fields ship, both switches off (false); every other name here is an
      // api before the fields (no field).
      if (data && who === "스펙순서범위꺼짐") Object.assign(data, { polishStepsConsidered: false, karmaStepsConsidered: false });
      // '스펙순서범위켜짐': both switches on but no such step picked (e.g. karma already at 30): no sentence about them.
      if (data && who === "스펙순서범위켜짐") Object.assign(data, { polishStepsConsidered: true, karmaStepsConsidered: true });
      if (!data || "knownCostTotal" in data || who === "스펙순서비용모름옛") return env;
      const extras = (data.steps ?? []).map((step) => step.extraCost ?? null);
      data.knownCostTotal = extras.reduce((sum, extra) => sum + (extra ?? 0), 0);
      data.unknownCostSteps = extras.filter((extra) => extra === null).length;
      return env;
    };
    // '점수순서방어구…' (api #1029): a dealer whose 점수 효율 path stops giving combat power at step 2 ('…첫': step 1).
    const krakenDealer = who === "점수순서딜러" || !!who?.startsWith("점수순서방어구");
    const supportOrder = krakenDealer || who === "점수순서서폿";
    if (who === "점수순서서폿" && sort === "KRAKEN") {
      const real = JSON.parse(readFileSync(new URL("./spec-up-fixtures/character-spec-up-path-kraken-supporter.json", import.meta.url), "utf8"));
      Object.assign(real.data, { characterName: who, supportOrderAvailable: true, krakenScoreRole: "SUPPORT" });
      return send(withCostParts(real));
    }
    const envelope = JSON.parse(readFileSync(new URL("./spec-up-fixtures/character-spec-up-path.json", import.meta.url), "utf8"));
    const d = envelope.data;
    const base = read("character-full-data.json").combatPower;
    const sampleBase = d.combatPower;
    const shift = (v) => Math.round((v + base - sampleBase) * 100) / 100;
    Object.assign(d, { characterName: who, sort, combatPower: base, finalCombatPower: shift(d.finalCombatPower) });
    if (supportOrder) d.supportOrderAvailable = true;
    // With the switch off the api answers sort=KRAKEN in EFFICIENCY with DISABLED (the web never asks then).
    if (sort === "KRAKEN" && !supportOrder) Object.assign(d, { sort: "EFFICIENCY", krakenSortUnavailableReason: "DISABLED" });
    if (who === "점수순서서폿") {
      // A supporter's other orders: no combat-power model, no steps (as 상세서포터).
      Object.assign(d, { steps: [], unpriced: [], finalCombatPower: base, totalCost: null, stopReasonCode: "SUPPORTER_MODEL_PENDING", stopReason: "서포터 전투력 계산식은 아직 적용하지 않았어요." });
      return send(withCostParts(envelope));
    }
    if (who === GUARDED) {
      // knownCostTotal / unknownCostSteps stay 0 / 0 (gold sums of zero steps; the contract types them non-null).
      Object.assign(d, { steps: [], unpriced: [], finalCombatPower: null, totalCost: null, knownCostTotal: 0, unknownCostSteps: 0, stopReasonCode: GUARD_CODE, stopReason: GUARD_TEXT });
      return send(withCostParts(envelope));
    }
    if (who === "상세서포터") {
      Object.assign(d, { steps: [], unpriced: [], finalCombatPower: base, totalCost: null, stopReasonCode: "SUPPORTER_MODEL_PENDING", stopReason: "서포터 전투력 계산식은 아직 적용하지 않았어요." });
      return send(withCostParts(envelope));
    }
    // QA 11-01 P3: no step because every candidate is unpriced (gem prices missing).
    if (who === "스펙순서시세없음") {
      const unpriced = Array.from({ length: 3 }, (_, i) => ({ ...structuredClone(d.unpriced[0]), candidateId: `GEM_LEVEL:${i}:9`, target: `보석 ${i + 1}` }));
      Object.assign(d, { steps: [], unpriced, finalCombatPower: base, totalCost: 0, stopReasonCode: "NO_CANDIDATE", stopReason: "시세가 있는 항목 가운데 전투력이 오르는 것을 모두 골랐어요." });
      return send(withCostParts(envelope));
    }
    for (const step of d.steps) {
      step.combatPowerAfter = shift(step.combatPowerAfter);
      step.change.slot = 1;
      step.candidateId = step.candidateId.replace(/^GEM_LEVEL:0:/, "GEM_LEVEL:1:");
    }
    if (krakenDealer && sort === "KRAKEN") {
      const start = 1000;
      d.steps.forEach((step, i) =>
        Object.assign(step, { deltaKrakenScore: 7.5, krakenScoreAfter: start + 7.5 * (i + 1), krakenScorePer100kGold: i === 0 ? 1.25 : 0.38 }),
      );
      Object.assign(d, { krakenScore: start, finalKrakenScore: start + 7.5 * d.steps.length, krakenScoreRole: "DEALER", stopReason: "시세가 있는 항목 가운데 점수가 오르는 것을 모두 골랐어요." });
      // From the armor step on the api leaves combat power out (null), score and cost stay (api #1029).
      // '…잔차' (api #1036, armour gate switch on): the dealer's official and equipment-built CP differ by more than 0.10%.
      if (who.startsWith("점수순서방어구")) {
        const stop = who.endsWith("첫") ? 1 : 2;
        const code = who.endsWith("잔차") ? "ARMOR_CP_RESIDUAL_HIGH" : "ARMOR_REFINE_CP_UNCONFIRMED";
        d.steps.forEach((step) => step.order >= stop && Object.assign(step, { deltaCombatPower: null, combatPowerAfter: null, combatPowerPer10kGold: null }));
        Object.assign(d, { finalCombatPower: null, combatPowerStopOrder: stop, combatPowerStopReasonCode: code });
      }
    }
    // A stone step as api #812 words it (two engravings each side): the longest change text.
    if (who === "스펙순서스톤") {
      const stone = (name, level) => ({ ...d.steps[0].change, kind: "STONE_ENGRAVING", slot: null, level, name });
      d.steps.push({
        ...structuredClone(d.steps[0]),
        order: d.steps.length + 1,
        candidateId: "ABILITY_STONE:3:2",
        kind: "ABILITY_STONE",
        target: "고대 어빌리티 스톤",
        from: "원한 Lv.1 · 아드레날린 Lv.1",
        to: "97돌 원한 Lv.3 · 아드레날린 Lv.2",
        change: stone("원한", 3),
        changes: [stone("원한", 3), stone("아드레날린", 2)],
        deltaCombatPower: 54.62,
        combatPowerAfter: Math.round((d.finalCombatPower + 54.62) * 100) / 100,
      });
      d.finalCombatPower = d.steps.at(-1).combatPowerAfter;
    }
    if (who === "스펙순서긴") {
      const more = Array.from({ length: 12 }, (_, i) => ({
        ...structuredClone(d.steps[0]),
        order: i + 3,
        candidateId: `ENGRAVING_LEVEL:원한${i}:1`,
        kind: "ENGRAVING_LEVEL",
        target: `시험 각인 ${i + 1}`,
        from: "0단계",
        to: "1단계",
        change: { ...d.steps[0].change, kind: "ENGRAVING_LEVEL", slot: null, level: 1, name: `원한${i}` },
        deltaCombatPower: 5,
        combatPowerAfter: Math.round((d.finalCombatPower + 5 * (i + 1)) * 100) / 100,
        cost: { ...d.steps[0].cost, amount: 10000, code: "ENGRAVING_BOOK" },
        cumulativeCost: d.totalCost + 10000 * (i + 1),
        extraCost: 10000,
      }));
      d.steps.push(...more);
      Object.assign(d, { finalCombatPower: more.at(-1).combatPowerAfter, totalCost: more.at(-1).cumulativeCost, stopReasonCode: "STEP_LIMIT", limit: 14 });
    }
    // api #993 (PM 총괄 11-19): EFFICIENCY and KRAKEN add the steps whose cost is unknown after the
    // priced ones (cost UNKNOWN, cumulativeCost/extraCost/per-gold null), totalCost null, no unpriced list,
    // and the known part beside it (knownCostTotal, unknownCostSteps). '스펙순서비용모름' is the sample with its
    // quality step taken in; '…긴' adds 12 more and a 12억 known total (the widest total line at 320, not
    // the rows' sum); '…옛' is the same answer from an api before the two fields; '…전부' has only unknown
    // steps (knownCostTotal 0, PM 총괄 11-19: 합계 미정, never 0G).
    if (who?.startsWith("스펙순서비용모름")) {
      const all = who === "스펙순서비용모름전부";
      const known = all ? 0 : d.totalCost;
      const unknownStep = (order, i) => ({
        ...structuredClone(d.steps[0]),
        order,
        candidateId: i === 0 ? "EQUIPMENT_QUALITY:0:100" : `ENGRAVING_LEVEL:원한${i}:1`,
        kind: i === 0 ? "EQUIPMENT_QUALITY" : "ENGRAVING_LEVEL",
        target: i === 0 ? "+20 테스트 무기" : `시험 각인 ${i}`,
        from: i === 0 ? "품질 90" : "0단계",
        to: i === 0 ? "품질 100" : "1단계",
        change:
          i === 0
            ? { ...d.steps[0].change, kind: "EQUIPMENT_QUALITY", slot: null, index: 0, level: null, quality: 100 }
            : { ...d.steps[0].change, kind: "ENGRAVING_LEVEL", slot: null, level: 1, name: `원한${i}` },
        deltaCombatPower: i === 0 ? 90.33 : 5,
        combatPowerAfter: 0,
        cost: { ...structuredClone(d.unpriced[0].cost) },
        cumulativeCost: null,
        combatPowerPer10kGold: null,
        extraCost: null,
      });
      const count = who === "스펙순서비용모름긴" ? 13 : all ? 2 : 1;
      const priced = all ? 0 : d.steps.length;
      let after = all ? d.combatPower : d.finalCombatPower;
      const added = [];
      for (let i = 0; i < count; i++) {
        const step = unknownStep(priced + i + 1, i);
        after = Math.round((after + step.deltaCombatPower) * 100) / 100;
        step.combatPowerAfter = after;
        added.push(step);
      }
      d.steps = all ? added : [...d.steps, ...added];
      Object.assign(d, { finalCombatPower: after, totalCost: null, unpriced: [] });
      if (who === "스펙순서비용모름긴") Object.assign(d, { stopReasonCode: "STEP_LIMIT", limit: d.steps.length });
      if (who !== "스펙순서비용모름옛")
        Object.assign(d, { knownCostTotal: who === "스펙순서비용모름긴" ? 1_234_567_890 : known, unknownCostSteps: count });
    }
    // A 연마 step (api #951): another 목걸이 for the simulator gear's one, a line per change; its second line
    // has no scoring option (NONE, grade null), and `change` is the first (a named option).
    // A 깨달음 카르마 step (api #1004): KARMA_LEVEL, change ARK_PASSIVE_POINT 깨달음 karmaLevel (no points).
    if (who === "스펙순서카르마") {
      const change = { ...d.steps[0].change, kind: "ARK_PASSIVE_POINT", slot: null, level: null, tree: "깨달음", karmaLevel: 30 };
      d.steps.push({
        ...structuredClone(d.steps[0]),
        order: d.steps.length + 1,
        candidateId: "KARMA_LEVEL:깨달음:30",
        kind: "KARMA_LEVEL",
        target: "깨달음 카르마",
        from: "29레벨",
        to: "30레벨",
        change,
        changes: [change],
        deltaCombatPower: 3.1,
        combatPowerAfter: Math.round((d.finalCombatPower + 3.1) * 100) / 100,
      });
      d.finalCombatPower = d.steps.at(-1).combatPowerAfter;
    }
    if (who === "스펙순서연마") {
      const index = withSimulatorGear(read("character-full-data.json")).loadout.equipment.findIndex((item) => item.type === "목걸이");
      const line = (n, option, grade) => ({ ...d.steps[0].change, kind: "POLISH", slot: null, level: null, index, line: n, option, grade });
      const changes = [line(0, "적에게 주는 피해 %", "HIGH"), line(1, "NONE", null)];
      d.steps.push({
        ...structuredClone(d.steps[0]),
        order: d.steps.length + 1,
        candidateId: `POLISH:${index}:H`,
        kind: "POLISH",
        target: "테스트 목걸이",
        from: "추가 피해 중 · 적에게 주는 피해 하",
        to: "적에게 주는 피해 상",
        change: changes[0],
        changes,
        deltaCombatPower: 21.4,
        combatPowerAfter: Math.round((d.finalCombatPower + 21.4) * 100) / 100,
      });
      d.finalCombatPower = d.steps.at(-1).combatPowerAfter;
    }
    return send(withCostParts(envelope));
  }
  if (url.pathname === "/api/v1/characters/spec-up/goal") {
    const who = url.searchParams.get("characterName");
    const target = Number(url.searchParams.get("targetCombatPower"));
    if (who === "스펙업꺼짐") return send({ code: "SPEC_UP_DISABLED", message: "", data: null }, 404);
    if (who === "미존재") return send({ code: "CHARACTER_NOT_CACHED", message: "", data: null }, 404);
    // api #922/#989: no computing seat. Per client address (the spec-up-goal-retry spec gives each run its
    // own): 12451.5 is busy once (the web's own retry gets the answer), 12452.5 four times with a 2 s wait
    // (more than the web retries, so the notice and its countdown show), then each answers as usual.
    const client = req.headers["x-forwarded-for"];
    const busy = { 12451.5: [1, "1"], 12452.5: [4, "2"] }[target];
    const key = `${client}|${target}`;
    if (busy && client && (goalBusyOnce.get(key) ?? 0) < busy[0]) {
      goalBusyOnce.set(key, (goalBusyOnce.get(key) ?? 0) + 1);
      return send({ code: "SPEC_UP_BUSY", message: "", data: null }, 429, { "Retry-After": busy[1] });
    }
    // api #592 (spec-up-goal-v2): the backend's own answer as it is — gem steps cost
    // from now to that level, and the totals are its own (never summed here).
    if (who === "스펙목표v2" || who === "스펙목표0골드") {
      const v2 = JSON.parse(readFileSync(new URL("./spec-up-fixtures/character-spec-up-goal-v2.json", import.meta.url), "utf8"));
      v2.data.characterName = who;
      // A step costing 0 that stays in the path (OK, 0, no per-gold figure).
      if (who === "스펙목표0골드") Object.assign(v2.data.steps[0], { cost: { ...v2.data.steps[0].cost, amount: 0 }, cumulativeCost: 0, combatPowerPer10kGold: null });
      return send(v2);
    }
    const envelope = JSON.parse(readFileSync(new URL("./spec-up-fixtures/character-spec-up-goal.json", import.meta.url), "utf8"));
    const d = envelope.data;
    const base = read("character-full-data.json").combatPower;
    if (target > base * 2) return send({ code: "SPEC_UP_GOAL_OUT_OF_RANGE", message: "", data: null }, 400);
    const sampleBase = d.combatPower;
    const shift = (v) => Math.round((v + base - sampleBase) * 100) / 100;
    d.characterName = who;
    d.targetCombatPower = target;
    d.combatPower = base;
    if (who === GUARDED) {
      Object.assign(d, { steps: [], finalCombatPower: null, reached: false, totalCost: null, unpricedSteps: 0, stopReasonCode: GUARD_CODE, stopReason: GUARD_TEXT });
      return send(envelope);
    }
    if (who === "상세서포터") {
      Object.assign(d, { steps: [], finalCombatPower: null, reached: false, totalCost: null, unpricedSteps: 0, stopReasonCode: "SUPPORTER_MODEL_PENDING", stopReason: "서포터 전투력 계산식은 아직 적용하지 않았어요." });
      return send(envelope);
    }
    if (target <= base) {
      Object.assign(d, { steps: [], finalCombatPower: base, reached: true, totalCost: 0, unpricedSteps: 0, stopReasonCode: "ALREADY_REACHED", stopReason: "이미 목표 전투력 이상입니다." });
      return send(envelope);
    }
    // The gem in the sample is the mock simulator character's slot-1 gem.
    for (const step of d.steps) {
      step.combatPowerAfter = shift(step.combatPowerAfter);
      if (step.change.kind === "GEM_LEVEL") step.change.slot = 1;
    }
    // 스펙업무기재련 (#1567): a weapon refine step and an armour one at the end of the path.
    if (who === "스펙업무기재련") {
      const [gem] = d.steps;
      const last = d.steps.at(-1);
      const top = last.combatPowerAfter;
      const refine = (index, target, from, after) => ({
        ...gem,
        candidateId: `EQUIPMENT_REFINE:${index}:${from + 1}`,
        kind: "EQUIPMENT_REFINE",
        target,
        from: `+${from}`,
        to: `+${from + 1}`,
        change: { kind: "EQUIPMENT_REFINE", slot: null, index, level: null, refine: from + 1, quality: null, name: null },
        changes: undefined,
        deltaCombatPower: 10,
        combatPowerAfter: after,
        // Unpriced, as the path's quality step.
        cost: { ...last.cost },
        cumulativeCost: null,
        combatPowerPer10kGold: null,
      });
      d.steps.push(refine(0, "+20 테스트 무기", 20, top + 10), refine(1, "+19 테스트 투구", 19, top + 20));
      d.steps.forEach((step, i) => (step.order = i + 1));
    }
    // The armour CP gate, inside (PR3): the path may rank a 투구 재련 and a 투구 상급 재련 step, both with CP.
    if (who === ARMOR_OPEN) {
      const [gem] = d.steps;
      const last = d.steps.at(-1);
      const top = last.combatPowerAfter;
      const step = (candidateId, kind, target, from, to, change, after) => ({
        ...gem,
        candidateId,
        kind,
        target,
        from,
        to,
        change: { slot: null, level: null, refine: null, quality: null, name: null, ...change },
        changes: undefined,
        deltaCombatPower: after - top,
        combatPowerAfter: after,
        cost: { ...last.cost },
        cumulativeCost: null,
        combatPowerPer10kGold: null,
      });
      d.steps.push(
        step("EQUIPMENT_REFINE:1:20", "EQUIPMENT_REFINE", "+19 테스트 투구", "+19", "+20", { kind: "EQUIPMENT_REFINE", index: 1, refine: 20 }, top + 12.5),
        // Path 상급 재련 steps go by tens (api #1019): 10 → 20.
        step(
          "EQUIPMENT_ADVANCED_REFINE:1:20",
          "EQUIPMENT_ADVANCED_REFINE",
          "+19 테스트 투구",
          "상급 재련 10단계",
          "상급 재련 20단계",
          { kind: "EQUIPMENT_ADVANCED_REFINE", index: 1, level: 20 },
          top + 20.75,
        ),
      );
      d.steps.forEach((s, i) => (s.order = i + 1));
    }
    const cut = d.steps.findIndex((step) => step.combatPowerAfter >= target);
    d.steps = cut >= 0 ? d.steps.slice(0, cut + 1) : d.steps;
    const last = d.steps.at(-1);
    d.finalCombatPower = last.combatPowerAfter;
    d.reached = d.finalCombatPower >= target;
    d.unpricedSteps = d.steps.filter((step) => step.cost.status !== "OK").length;
    d.totalCost = d.unpricedSteps ? null : d.steps.reduce((sum, step) => sum + step.cost.amount, 0);
    if (!d.reached) Object.assign(d, { stopReasonCode: "NO_CANDIDATE", stopReason: "더 올릴 수 있는 후보가 없습니다." });
    return send(envelope);
  }
  // 추천 순서 단계 상세 (api #1208): 백엔드's own answer (step 2 = 9→10 after 8→9 on one slot) for the path's steps, with the
  // path answer's own character and price times (the api copies both) and that step's id and levels. '스펙단계바뀜':
  // other times (the path was built again since); '스펙단계옛': an api before #1208 (no such route); an order past the
  // path's last step: the api's 404.
  const stepPath = url.pathname.match(/^\/api\/v1\/characters\/spec-up\/path\/steps\/(\d+)$/);
  if (stepPath) {
    counts.specUpPathStep = (counts.specUpPathStep || 0) + 1;
    const who = url.searchParams.get("characterName");
    if (who === "스펙단계옛") return send({ code: "NOT_FOUND", message: "", data: null }, 404);
    const fixture = (name) => JSON.parse(readFileSync(new URL(`./spec-up-fixtures/${name}`, import.meta.url), "utf8"));
    const path = fixture("character-spec-up-path.json").data;
    const order = Number(stepPath[1]);
    const step = path.steps.find((s) => s.order === order);
    if (!step) return send(fixture("character-spec-up-path-step-not-found.json"), 404);
    const envelope = fixture("character-spec-up-path-step.json");
    const d = envelope.data;
    // The path mock moves its steps to slot 1 (GEM_LEVEL:1:…), as the rows show.
    const id = step.candidateId.replace(/^GEM_LEVEL:0:/, "GEM_LEVEL:1:");
    Object.assign(d, { characterName: who, fetchedAt: path.fetchedAt, pricesAt: path.pricesAt });
    Object.assign(d.candidate, { id, from: step.from, to: step.to });
    // BUY the step's target level, SELL the level it starts from (api #1208: 9→10 after 8→9 is BUY 10, SELL 9).
    const level = (text) => String(text).replace(/\D/g, "");
    d.market[0].itemName = `${level(step.to)}레벨 겁화의 보석`;
    d.market[1].itemName = `${level(step.from)}레벨 겁화의 보석`;
    if (who === "스펙단계바뀜") d.fetchedAt = "2026-11-30T00:00:00Z";
    return send(envelope);
  }
  // 스펙업 줄 상세 (#887, api #550): the backend's contract examples. The
  // gem example is the list's first gem (8→9); the other OK rows get the same
  // shape with their own candidate; an id not in the list is the 404.
  const detailPath = url.pathname.match(/^\/api\/v1\/characters\/spec-up\/candidates\/([^/]+)$/);
  if (detailPath) {
    counts.specUpDetail = (counts.specUpDetail || 0) + 1;
    const id = decodeURIComponent(detailPath[1]);
    const fixture = (name) => JSON.parse(readFileSync(new URL(`./spec-up-fixtures/${name}`, import.meta.url), "utf8"));
    const list = fixture("character-spec-up.json");
    // The 2부 guard (api B2): a guarded character's detail is the existing 404 (only a stale link reaches it).
    if (url.searchParams.get("characterName") === GUARDED) return send(fixture("character-spec-up-detail-not-found.json"), 404);
    if (id.startsWith("ENGRAVING_LEVEL:")) return send(fixture("character-spec-up-detail-engraving.json"));
    const candidate = list.data.candidates.find((c) => c.id === id && c.status === "OK");
    if (!candidate) return send(fixture("character-spec-up-detail-not-found.json"), 404);
    const who = url.searchParams.get("characterName");
    // api #592: the gem cost takes off the current gem's lowest price, the sale
    // fee apart (sellFeeGold). The backend's own answer, as it is.
    if (who === "스펙업수수료" && id === "GEM_LEVEL:0:9")
      return send({ ...fixture("character-spec-up-detail-gem-fee.json"), data: { ...fixture("character-spec-up-detail-gem-fee.json").data, characterName: who } });
    const envelope = fixture("character-spec-up-detail-gem.json");
    Object.assign(envelope.data, { characterName: who, candidate: { ...envelope.data.candidate, ...candidate } });
    if (candidate.kind !== "GEM_LEVEL") Object.assign(envelope.data, { stats: [], market: null });
    else if (id !== "GEM_LEVEL:0:9") envelope.data.market[0].itemName = `${String(candidate.to).replace(/\D/g, "")}레벨 겁화의 보석`;
    return send(envelope);
  }
  if (url.pathname === "/api/v1/characters/spec-up") {
    const specUp = (name) =>
      JSON.parse(readFileSync(new URL(`./spec-up-fixtures/${name}`, import.meta.url), "utf8"));
    const who = url.searchParams.get("characterName");
    // The list's echo (api #1162): the groups asked for, in the api's order; 재화새값 also gets a group this web does not
    // know yet (the web must ignore it).
    const freeEchoOf = () => {
      const FREE = ["SHARD", "LAVA_BREATH", "GLACIER_BREATH", "BOOK", "FUSION", "DESTRUCTION", "GUARDIAN", "LEAPSTONE"];
      const raw = url.searchParams.get("freeCurrencies");
      if (!raw) return undefined;
      const asked = raw.split(",");
      const echo = FREE.filter((v) => asked.includes(v));
      return who === "재화새값" ? [...echo, "FUTURE_GROUP"] : echo;
    };
    if (who === "스펙업꺼짐") return send(specUp("character-spec-up-disabled.json"), 404);
    if (who === "미존재") return send(specUp("character-spec-up-not-cached.json"), 404);
    // SPEC_UP_LIST_BUSY (api #1146: list builds all taken, 429 + Retry-After 1). 스펙업몰림한번: busy on the first
    // request for that name, the list after; 스펙업몰림: busy every time (the web's one retry fails too). A name starting
    // with either is its own visitor (parallel test projects).
    const listBusy = { code: "SPEC_UP_LIST_BUSY", message: "스펙업 목록 요청이 몰려 지금 계산하지 못했습니다. 잠시 뒤 다시 요청해 주세요.", data: null };
    if (who?.startsWith("스펙업몰림한번")) {
      counts.specUpBusyOnce = counts.specUpBusyOnce || {};
      counts.specUpBusyOnce[who] = (counts.specUpBusyOnce[who] || 0) + 1;
      if (counts.specUpBusyOnce[who] === 1) return send(listBusy, 429, { "Retry-After": "1" });
    } else if (who?.startsWith("스펙업몰림")) return send(listBusy, 429, { "Retry-After": "1" });
    // The 2부 guard (api B2 after #1127, PM 총괄 02:57), any sort: no candidate at all (rows built from today's tables
    // would carry numbers), the one top-level reason in krakenSortUnavailableReason.
    if (who === GUARDED) {
      const guarded = specUp("character-spec-up.json");
      Object.assign(guarded.data, { characterName: who, candidates: [], total: 0, krakenSortUnavailableReason: GUARD_CODE });
      return send(guarded);
    }
    // v0.3.15 real LIST answers (계산 검증 06:08, stub api on develop c76685dc, blinded): '실목록1~4' are the answers to the
    // web's own limit=50 request. '실목록2전체' is 실목록2's limit=200 KRAKEN answer, for the weapon 상급 재련 row a limit-50
    // answer never carries.
    // api #1042: '실목록1사유' is 실목록1's answer (any sort) with the score reason the api now gives its empty gem
    // slots (OK, ΔK null, emptySlot true): code + sentence as api #1042 sends them.
    if (who === "실목록1사유") {
      const answer = specUp(`v0315-list/실목록1-${url.searchParams.get("sort") ?? "EFFICIENCY"}.json`);
      for (const c of answer.data.candidates)
        if (c.emptySlot && c.deltaKrakenScore == null)
          Object.assign(c, {
            krakenScoreReasonCode: "KRAKEN_SCORE_EMPTY_GEM_SLOT",
            krakenScoreReason: "빈 보석 칸은 넣을 스킬이 정해지지 않아 크라켄 점수를 매기지 않아요.",
          });
      return send(answer);
    }
    // '실목록2상급' (api #1081, web #1965): 실목록2's answer with its 상급 재련 rows priced as the api now prices them —
    // status OK, code ADVANCED_REFINE_EXPECTED and the api's own sentence (SpecUpCost). Amounts are synthetic.
    // KRAKEN serves the limit-200 answer ('실목록2전체'), whose 상급 rows are ranked (a Δ점수 each; weapon OK).
    if (who === "실목록2상급") {
      const sort = url.searchParams.get("sort") ?? "EFFICIENCY";
      const answer = specUp(`v0315-list/${sort === "KRAKEN" ? "실목록2전체" : "실목록2"}-${sort}.json`);
      for (const c of answer.data.candidates)
        if (c.change?.kind === "EQUIPMENT_ADVANCED_REFINE")
          c.cost = {
            unit: "GOLD",
            amount: 1_200_000 + c.change.index * 10_000,
            status: "OK",
            code: "ADVANCED_REFINE_EXPECTED",
            basis: ADVANCED_REFINE_BASIS,
            priceObservedAt: null,
            stale: null,
          };
      return send(answer);
    }
    if (who?.startsWith("실목록")) {
      const sort = who === "실목록2전체" ? "KRAKEN" : (url.searchParams.get("sort") ?? "EFFICIENCY");
      return send(specUp(`v0315-list/${who}-${sort}.json`));
    }
    // 크라켄 점수 정렬 (api #573): the backend's own answers. "스펙업점수꺼짐" has the
    // score switched off (the answer comes as EFFICIENCY with a reason), and
    // "스펙업옛응답" is a backend from before #573 (no score fields at all).
    // A supporter (api #722): the same scored list, ranked by the supporter
    // score; combat power is UNSUPPORTED (role reason) on every row.
    // "서포터옛응답" is a backend from before #722: the supporter's 크라켄 answer
    // comes back as EFFICIENCY with SUPPORTER_PENDING.
    if (url.searchParams.get("sort") === "KRAKEN") {
      const off = who === "스펙업점수꺼짐" || who === "서포터옛응답";
      const kraken = specUp(off ? "character-spec-up-kraken-unavailable.json" : "character-spec-up-kraken.json");
      kraken.data.characterName = who;
      kraken.data.cooldownGemsIncluded = url.searchParams.get("includeCooldownGems") === "true";
      if (who === "서포터옛응답") kraken.data.krakenSortUnavailableReason = "SUPPORTER_PENDING";
      if (who === "상세서포터" || who === "점수순서서폿")
        for (const c of kraken.data.candidates)
          Object.assign(c, { deltaCombatPower: null, combatPowerPer10kGold: null, deltaPercent: null });
      if (who === "점수순서딜러" || who?.startsWith("점수순서방어구") || who === "점수순서서폿")
        Object.assign(kraken.data, { supportOrderAvailable: true, krakenScoreRole: who === "점수순서서폿" ? "SUPPORT" : "DEALER" });
      if (freeEchoOf()) kraken.data.freeCurrencies = freeEchoOf();
      return send(kraken);
    }
    const envelope = specUp(who === "스펙업시세" ? "character-spec-up-pending.json" : "character-spec-up.json");
    if (who === "점수순서딜러" || who?.startsWith("점수순서방어구") || who?.startsWith("실표본")) envelope.data.supportOrderAvailable = true;
    // 스펙업무기재련 (#1567): the weapon's refine step is computed (api #884) and an
    // armour one comes OK too, so the screen's own gate (weapon only) is what keeps
    // '적용해 보기' off the armour row.
    if (who === "스펙업무기재련") {
      const weapon = envelope.data.candidates.find((c) => c.id === "EQUIPMENT_REFINE:0:21");
      Object.assign(weapon, { status: "OK", deltaCombatPower: 46.68, deltaPercent: 1.147, reasonCode: null, reason: null, reasonDetail: null });
      envelope.data.candidates.push({
        ...weapon,
        id: "EQUIPMENT_REFINE:1:20",
        target: "+19 테스트 투구",
        from: "+19",
        to: "+20",
        change: { ...weapon.change, index: 1, refine: 20 },
        deltaCombatPower: 12.5,
        deltaPercent: 0.4,
      });
    }
    // An 업화 weapon's 상급 재련 candidate (the list's +1 step), computed (PM 총괄 11-21).
    if (who === UPGRADE_WEAPON) {
      const weapon = envelope.data.candidates.find((c) => c.id === "EQUIPMENT_REFINE:0:21");
      envelope.data.candidates.push({
        ...weapon,
        id: "EQUIPMENT_ADVANCED_REFINE:0:22",
        kind: "EQUIPMENT_ADVANCED_REFINE",
        target: "+16 업화 테스트 무기",
        from: "상급 재련 21단계",
        to: "상급 재련 22단계",
        change: { ...weapon.change, kind: "EQUIPMENT_ADVANCED_REFINE", index: 0, refine: null, level: 22 },
        status: "OK",
        deltaCombatPower: 9.12,
        deltaPercent: 0.228,
        reasonCode: null,
        reason: null,
        reasonDetail: null,
      });
    }
    // The armour CP gate (PR3): a 투구 재련 and a 투구 상급 재련 candidate. Inside, computed like any row (ΔCP and
    // per 10k); outside, held with the gate's code and sentence (folded at the end of the list).
    if (ARMOR_GATE_NAMES.includes(who)) {
      const weapon = envelope.data.candidates.find((c) => c.id === "EQUIPMENT_REFINE:0:21");
      const open = who === ARMOR_OPEN;
      const armour = (id, kind, target, from, to, change, deltaCombatPower) => ({
        ...weapon,
        id,
        kind,
        target,
        from,
        to,
        change: { ...weapon.change, ...change },
        status: open ? "OK" : "UNSUPPORTED",
        deltaCombatPower: open ? deltaCombatPower : null,
        deltaPercent: open ? Math.round((deltaCombatPower / 4000) * 100_000) / 1000 : null,
        combatPowerPer10kGold: open && weapon.cost?.amount ? Math.round((deltaCombatPower / weapon.cost.amount) * 1_000_000) / 100 : null,
        reasonCode: open ? null : ARMOR_RESIDUAL_CODE,
        reason: open ? null : ARMOR_RESIDUAL_TEXT,
        reasonDetail: null,
      });
      envelope.data.candidates.push(
        armour("EQUIPMENT_REFINE:1:20", "EQUIPMENT_REFINE", "+19 테스트 투구", "+19", "+20", { index: 1, refine: 20, level: null }, 12.5),
        // 상급 재련 (업화 gear only), the list's +1 step: kind and id as the api sends them (백엔드 11-21).
        armour(
          "EQUIPMENT_ADVANCED_REFINE:1:11",
          "EQUIPMENT_ADVANCED_REFINE",
          "+19 테스트 투구",
          "상급 재련 10단계",
          "상급 재련 11단계",
          { kind: "EQUIPMENT_ADVANCED_REFINE", index: 1, refine: null, level: 11 },
          8.25,
        ),
      );
    }
    if (who !== "스펙업옛응답")
      Object.assign(envelope.data, {
        krakenScore: who === "스펙업점수꺼짐" ? null : 3977.02,
        krakenRuleVersion: who === "스펙업점수꺼짐" ? null : "spec-up-kraken-v1",
        cooldownGemsIncluded: true,
        krakenSortUnavailableReason: who === "스펙업점수꺼짐" ? "DISABLED" : null,
      });
    envelope.data.characterName = who;
    // 스펙업광휘: one skill with two 6레벨 광휘 gems, one in the damage role and
    // one in the cooldown role (gemType), as on a real character; the rows
    // otherwise read the same.
    if (who === "스펙업광휘") {
      const gem = envelope.data.candidates.find((c) => c.change?.kind === "GEM_LEVEL");
      envelope.data.candidates.unshift(
        ...["DAMAGE", "COOLDOWN"].map((gemType, i) => ({
          ...gem,
          // Slots 17·18: unused by the fixtures (a slot holds one gem; a shared slot groups as one target, #26).
          id: `GEM_LEVEL:${17 + i}:7`,
          target: "터닝 슬래쉬 · 6레벨 광휘",
          from: "6레벨",
          to: "7레벨",
          gemType,
          change: { ...gem.change, slot: 17 + i, level: 7 },
        })),
      );
    }
    // 스펙업이전시세 (api #759): gem costs carry their price time; the first
    // gem row's price is a last-known one (stale), the second is fresh.
    if (who === "스펙업이전시세") {
      const gems = envelope.data.candidates.filter((c) => c.change?.kind === "GEM_LEVEL" && c.cost?.status === "OK");
      gems.forEach((c, i) =>
        Object.assign(c.cost, {
          priceObservedAt: new Date(Date.now() - (i === 0 ? 3 * 3_600_000 : 60_000)).toISOString(),
          stale: i === 0,
        }),
      );
    }
    // The same combat power the mock simulator starts from (the backend's
    // spec-up and simulator read one character), so the L31 goal path adds up.
    envelope.data.combatPower = read("character-full-data.json").combatPower;
    // The sample's gem is the mock simulator character's slot-1 gem (level 8).
    // Only that gem (slot 0): the other mock gems keep their own slots, since
    // one slot is one target in the list (stages grouped, #26).
    for (const c of envelope.data.candidates)
      if (c.change?.kind === "GEM_LEVEL" && c.change.slot === 0) c.change.slot = 1;
    // An OK candidate costing 0 (a bound gem kept, say): no per-gold figure, after
    // the rest (the backend's order, api #596).
    if (who === "스펙업0골드") {
      const ok = envelope.data.candidates.filter((c) => c.status === "OK");
      const free = { ...ok[0], id: "GEM_LEVEL:9:9", target: "무료 보석 칸", change: { ...ok[0].change, slot: 9 }, cost: { ...ok[0].cost, amount: 0 }, combatPowerPer10kGold: null };
      envelope.data.candidates = [...ok, free, ...envelope.data.candidates.filter((c) => c.status !== "OK")];
    }
    if (url.searchParams.get("sort") === "DELTA") {
      envelope.data.sort = "DELTA";
      const ok = envelope.data.candidates.filter((c) => c.status === "OK");
      ok.sort((a, b) => b.deltaCombatPower - a.deltaCombatPower);
      envelope.data.candidates = [...ok, ...envelope.data.candidates.filter((c) => c.status !== "OK")];
    }
    if (freeEchoOf()) envelope.data.freeCurrencies = freeEchoOf();
    return send(envelope);
  }
  if (url.pathname === "/api/v1/characters/combat-power/options")
    return send(powerRead("combat-power-options.json"));
  // 젬 가공 순위 (api gem-ranking #1095, web #1969): the api's CI sample (combat-power-fixtures/gem-ranking.json) for any
  // dealer. Prices the user types fill the cost the way the contract sums it (§1; gem price synthetic, per type and grade); with no
  // 페온 the cost waits (missingPrices GEM · PHEON as the sample). A 초기화권 price adds reset rows (synthetic: P × 1.1).
  // '젬순위바쁨' answers 429 (seats full, Retry-After 2), a supporter UNSUPPORTED.
  if (url.pathname === "/api/v1/characters/combat-power/gem-ranking" && req.method === "POST") {
    counts.gemRanking = (counts.gemRanking || 0) + 1;
    let body = "";
    for await (const chunk of req) body += chunk;
    const request = JSON.parse(body);
    if (request.characterName === "젬순위바쁨")
      return send({ code: "GEM_RANKING_BUSY", message: "젬 교체 순위 계산이 몰리고 있습니다." }, 429, { "Retry-After": "2" });
    const sample = JSON.parse(readFileSync(new URL("./combat-power-fixtures/gem-ranking.json", import.meta.url), "utf8"));
    const data = { ...sample.data, characterName: request.characterName, fetchedAt: new Date().toISOString() };
    if (request.characterName === GUARDED)
      return send({ ...sample, data: { ...data, status: "UNSUPPORTED", reasonCode: GUARD_CODE, basis: GUARD_TEXT, totalRows: 0, rows: [] } });
    if (request.characterName === "상세서포터")
      return send({ ...sample, data: { ...data, status: "UNSUPPORTED", reasonCode: "SUPPORTER_MODEL_PENDING", basis: "서포터의 젬 가공 순위는 아직 계산하지 않습니다.", totalRows: 0, rows: [] } });
    const pheon = request.prices?.pheonGold;
    const ticket = request.prices?.resetTicketGold;
    // The gem's own price per type and grade, as the api reads the market's ark-grid scan (one gem, cheapest buy-now):
    // synthetic, distinct per type and grade so a mixed-up lookup moves costs and the order (12-01 (C); was 30,000 G
    // for every gem). Not market values.
    const GEM_PRICE = {
      HERO: { 안정: 14977, 견고: 12503, 불변: 19861, 침식: 33409, 왜곡: 27751, 붕괴: 16903 },
      RARE: { 안정: 1433, 견고: 1291, 불변: 1877, 침식: 2111, 왜곡: 1987, 붕괴: 1553 },
    };
    let rows = sample.data.rows;
    if (ticket != null)
      rows = [
        ...rows,
        ...rows.slice(0, 4).map((row) => ({ ...row, reset: true, successProbability: row.successProbability * 1.1, expectedGems: Math.round((row.expectedGems / 1.1) * 100) / 100 })),
      ];
    rows = rows.map((row) => {
      if (pheon == null) return { ...row, expectedCost: null, goldPerPercent: null, missingPrices: ["PHEON"] };
      const gem = Math.round(GEM_PRICE[row.grade][row.gemType] * row.expectedGems);
      const pheonGold = Math.round(12 * pheon * row.expectedGems);
      const processingGold = Math.round(900 * 9 * row.expectedGems);
      const resetTicket = row.reset ? Math.round((ticket ?? 0) * row.expectedGems * 0.5) : 0;
      const total = gem + pheonGold + processingGold + resetTicket;
      return { ...row, expectedCost: { gem, pheon: pheonGold, processingGold, resetTicket, total }, goldPerPercent: Math.round(total / row.expectedGainPct), missingPrices: [] };
    });
    // The contract's order: priced rows by gold per 1% (ties: higher P), then the rest by gain × P.
    rows.sort((a, b) =>
      a.goldPerPercent != null && b.goldPerPercent != null
        ? a.goldPerPercent - b.goldPerPercent || b.successProbability - a.successProbability
        : a.goldPerPercent != null ? -1 : b.goldPerPercent != null ? 1 : b.expectedGainPct * b.successProbability - a.expectedGainPct * a.successProbability,
    );
    rows = rows.map((row, i) => ({ ...row, rank: i + 1 }));
    return send({ ...sample, data: { ...data, totalRows: rows.length, rows } });
  }
  if (url.pathname === "/api/v1/characters/combat-power/simulate" && req.method === "POST") {
    counts.combatPower = (counts.combatPower || 0) + 1;
    let body = "";
    for await (const chunk of req) body += chunk;
    const request = JSON.parse(body);
    if (request.characterName === "갱신됨") return send({ code: "CHANGE_TARGET_NOT_FOUND" }, 409);
    const envelope = powerRead("character-combat-power-simulate.json");
    const d = envelope.data;
    const search = read("character-full-data.json");
    const computed = ["전투력계산", ARM_GUARD_UNREAD, "전투력코어도약", GEM_SWAP, MANY_GEMS, ...KARMA_NAMES, ...ARMOR_GATE_NAMES, UPGRADE_WEAPON, ESTHER_WEAPON, AVATAR_NAME, AVATAR_ONE_PIECE].includes(request.characterName);
    // An api with the avatar switch off (everyone but '아바타등급'): AVATAR_GRADE is never expected here. Counted, so a
    // switch-off spec can say the web sent none.
    counts.avatarGrade = (counts.avatarGrade || 0) + request.changes.filter((change) => change.kind === "AVATAR_GRADE").length;
    // 서포터(backend #332): every change comes back unsupported with the role reason.
    const supporter = request.characterName === "상세서포터";
    // The same gear the character answer has, so each change's "from" is the worn step.
    if (KARMA_NAMES.includes(request.characterName)) withKarma(search);
    else if (request.characterName === "전투력코어도약") withArkSimulator(search);
    else if (request.characterName === GEM_SWAP || request.characterName === GUARDED) withGemSwap(search);
    else if (request.characterName === MANY_GEMS) withManyGems(search);
    else if (computed || ["전투력계산저재련", "스펙업무기재련", "스펙순서연마"].includes(request.characterName)) withSimulatorGear(search);
    if ([UPGRADE_WEAPON, ESTHER_WEAPON].includes(request.characterName)) withUpgradeWeapon(search, request.characterName);
    if (request.characterName === "전투력계산저재련") search.loadout.equipment.find((item) => item.type === "무기").detail.refineLevel = 8;
    const r2 = (v) => Math.round(v * 100) / 100;
    d.characterName = request.characterName;
    d.fetchedAt = search.fetchedAt;
    d.before = search.combatPower;
    d.contributions = request.changes.map((change, i) => ({
      kind: change.kind,
      target: powerTarget(search, change)[0],
      from: powerTarget(search, change)[1],
      to: powerTo(change),
      delta: computed ? (armourQuality(search, change) ? 0 : (specUpDelta(change) ?? r2(10 + i))) : null,
      status: computed ? "OK" : "UNSUPPORTED",
      basis: supporter
        ? "서포터 전투력 계산식은 아직 적용하지 않았어요."
        : computed
          ? armourQuality(search, change)
            ? "방어구 품질은 체력에만 붙어 전투력이 바뀌지 않아요."
            : "합성 값(목 서버)"
          : d.contributions[0].basis,
      reasonCode: supporter ? "SUPPORTER_MODEL_PENDING" : computed ? null : "MODEL_UNCONFIRMED",
      // api #1129: a guarded row reads no raw — target is the request kind, from / to null.
      ...(request.characterName === GUARDED ? { target: change.kind, from: null, to: null, reasonCode: GUARD_CODE, basis: GUARD_TEXT } : {}),
    }));
    // The api's armour switch off (every character but the gate's two): armour 재련 · 상급 재련 held as today, whatever
    // the web sent. The proxy passes an armour 상급 재련 (it cannot tell its index from the weapon's); this holds it.
    if (computed && !ARMOR_GATE_NAMES.includes(request.characterName))
      request.changes.forEach((change, i) => {
        if (armourRefine(search, change))
          Object.assign(d.contributions[i], { status: "UNSUPPORTED", delta: null, basis: "방어구 재련 전투력은 계산식을 확인하고 있습니다.", reasonCode: "MODEL_UNCONFIRMED" });
      });
    // 아크 그리드 젬 (api #1079): a synthetic number per swap; 의지력 효율 1 leaves the core short (not computed, its sentence).
    request.changes.forEach((change, i) => {
      if (change.kind !== "ARK_GRID_GEM" || !computed) return;
      if (change.willEfficiency === 1)
        Object.assign(d.contributions[i], { status: "UNSUPPORTED", delta: null, basis: WILL_SHORT_BASIS, reasonCode: "ARK_GRID_WILL_SHORT" });
      else Object.assign(d.contributions[i], { delta: gemSwapDelta(change), basis: "합성 값(목 서버)" });
    });
    // 아바타 등급 on a one-piece avatar (api #1169): one row for 상의 · 하의; a 전설 target is not computed.
    if (request.characterName === AVATAR_ONE_PIECE)
      request.changes.forEach((change, i) => {
        if (change.kind !== "AVATAR_GRADE" || change.part !== "TOP") return;
        Object.assign(d.contributions[i], { target: "한벌 아바타(상의·하의)", from: "합계 2%" });
        if (change.grade === "LEGENDARY")
          Object.assign(d.contributions[i], { status: "UNSUPPORTED", delta: null, reasonCode: "MODEL_UNCONFIRMED", basis: AVATAR_ONE_PIECE_BASIS });
      });
    // Outside the armour CP gate: the armour rows are held with the gate's reason, the rest computed.
    if (request.characterName === ARMOR_CLOSED)
      request.changes.forEach((change, i) => {
        if (armourGated(search, change))
          Object.assign(d.contributions[i], { status: "UNSUPPORTED", delta: null, basis: ARMOR_RESIDUAL_TEXT, reasonCode: ARMOR_RESIDUAL_CODE });
      });
    // Data the api could not read (the arm guard's 기본 공격력): that row is held with its own code, the rest computed.
    if (request.characterName === ARM_GUARD_UNREAD)
      request.changes.forEach((change, i) => {
        if (change.kind === "ARM_GUARD")
          Object.assign(d.contributions[i], { status: "UNSUPPORTED", delta: null, basis: ARM_GUARD_UNREAD_TEXT, reasonCode: "CHARACTER_DATA_UNREADABLE" });
      });
    const held = d.contributions.filter((item) => item.status !== "OK").length;
    const delta = computed ? r2(d.contributions.reduce((sum, item) => sum + (item.delta ?? 0), 0)) : 0;
    d.after = d.before == null ? null : r2(d.before + delta);
    d.delta = d.before == null ? null : delta;
    d.deltaPercent = d.before ? Math.round((delta / d.before) * 100_000) / 1000 : null;
    d.unsupportedCount = computed ? held : d.contributions.length;
    d.partial = held > 0 && d.contributions.length > 0;
    // The 2부 guard (api B2): no number of ours — after / delta null; the official before stays.
    if (request.characterName === GUARDED) Object.assign(d, { after: null, delta: null, deltaPercent: null });
    return send(envelope);
  }
  if (url.pathname === "/api/v1/characters/crit-speed" && req.method === "POST") {
    counts.critSpeed = (counts.critSpeed || 0) + 1;
    let body = "";
    for await (const chunk of req) body += chunk;
    const request = JSON.parse(body);
    if (request.characterName === "미존재") return send({ code: "CHARACTER_NOT_FOUND" }, 404);
    // 업데이트막힘 (2부 guard, api #1127): guarded or killed → 422 GAME_UPDATE_UNSUPPORTED, no numbers.
    if (request.characterName === "업데이트막힘")
      return send({ code: "GAME_UPDATE_UNSUPPORTED", message: "게임 업데이트로 바뀐 장비 정보라 아직 계산하지 않아요" }, 422);
    // Synthetic numbers that move with the assumptions; not game formulas.
    const base = JSON.parse(readFileSync(new URL("./crit-speed-fixtures/crit-speed.json", import.meta.url), "utf8"));
    const a = request.assumptions ?? {};
    const d = base.data;
    const r2 = (v) => Math.round(v * 100) / 100;
    d.characterName = request.characterName;
    d.fetchedAt = new Date(Date.now() - 120_000).toISOString();
    const assumed = (a.backAttack ? 10 : 0) + (a.critSynergyCount ?? 0) * 10 + (a.supportCritRate ?? 0) + (a.tripodCritRate ?? 0) + (a.extraCritRate ?? 0) + (a.critPet ? 5.72 : 0);
    d.crit.assumedRate = r2(assumed);
    d.crit.totalRate = r2(d.crit.observedRate + assumed);
    d.crit.effectiveRate = Math.min(100, d.crit.totalRate);
    d.crit.bluntThorn.effectiveCritRate = Math.min(80, d.crit.totalRate);
    d.crit.bluntThorn.evolutionDamage = r2(Math.min(75, 15 + Math.max(0, d.crit.totalRate - 80) * 1.5));
    for (const t of d.crit.targets) {
      t.reached = d.crit.totalRate >= t.targetRate;
      t.requiredAdditionalCritStat = t.reached ? 0 : Math.ceil((t.targetRate - d.crit.totalRate) / 0.03578);
      t.requiredCritStat = d.crit.critStat + t.requiredAdditionalCritStat;
    }
    for (const [axis, key] of [["attack", "extraAttackSpeed"], ["move", "extraMoveSpeed"]]) {
      const x = d.speed[axis];
      x.assumed = a[key] ?? 0;
      x.total = r2(x.observed + x.assumed);
      x.effective = Math.min(d.speed.cap, x.total);
    }
    d.speed.supersonic.evolutionDamage = r2(Math.min(24, d.speed.attack.effective * 0.2));
    d.sources = d.sources.filter((src) => src.kind === "OBSERVED");
    const add = (axis, name, value, text) => value && d.sources.push({ kind: "ASSUMED", category: "ASSUMPTION", axis, name, value, text });
    add("CRIT", "백어택", a.backAttack ? 10 : 0, "백어택 적중 가정");
    add("CRIT", "치명타 시너지", (a.critSynergyCount ?? 0) * 10, `시너지 ${a.critSynergyCount}개`);
    add("CRIT", "서포터 버프", a.supportCritRate ?? 0, "서포터 치명타 적중률 버프");
    add("CRIT", "트라이포드", a.tripodCritRate ?? 0, "사용 스킬 트라이포드");
    add("CRIT", "기타", a.extraCritRate ?? 0, "아크 그리드 코어 등");
    add("ATTACK_SPEED", "공격 속도 가정", a.extraAttackSpeed ?? 0, "직업 각인·트라이포드·버프 합");
    add("MOVE_SPEED", "이동 속도 가정", a.extraMoveSpeed ?? 0, "직업 각인·트라이포드·버프 합");
    // backend #711: a stat that could not be read gives its reason (null otherwise).
    d.crit.unavailableReason = request.characterName === "치명못읽음" ? "치명 스탯을 읽지 못해 치명타 적중률을 계산하지 않았어요." : null;
    d.speed.unavailableReason = request.characterName === "신속못읽음" ? "신속 스탯을 읽지 못해 공격·이동 속도를 계산하지 않았어요." : null;
    // 스킬별 치명타 적중률 (backend #169 · #193), the api's row shape with synthetic numbers: a back-attack skill with a
    // tripod and a skill-only node that runs past the cap, a plain skill with a conditional tripod (not added), and a
    // skill with nothing added. '스킬없음' sends an empty list.
    const o = d.crit.observedRate;
    // 치명타 피해 per skill (api #1216, crit-speed-v17): damage = crit damage total + damageNodes (a skill's own node /
    // core / group lines) + damageTripod (counted tripods, conditions said in their rows); damageConditional never
    // counted. '치명피해구버전' answers as an api before #1216 (no damageTripod(s) / damageConditional / skillUnconfirmed).
    // damageBase (계산 검증 12-01): 200 + observed + class state, never the assumed crit-damage toggles — '치명피해가정켬'
    // has one on (+20 in crit.damage, the skill numbers unchanged, and the api's sentence saying it is left out).
    // External assumptions (synergy, pet, supporter) stay out of the skills; the user's own '…가정(…)' toggles (단련,
    // 팔찌) are in every skill's damageBase (계산 검증 12-01 08:59): '치명피해단련켬' has one on (+15 on the crit total
    // and on every skill's base and damage, no note).
    const cdAssumed = request.characterName === "치명피해가정켬" ? 20 : 0;
    const cdOwn = request.characterName === "치명피해단련켬" ? 15 : 0;
    if (d.crit.damage && (cdAssumed || cdOwn))
      Object.assign(d.crit.damage, { assumed: cdAssumed + cdOwn, total: r2(d.crit.damage.total + cdAssumed + cdOwn) });
    const cd = r2((d.crit.damage?.total ?? 200) - cdAssumed);
    const dmg = ({ tripods = [], nodes = [], out = [] } = {}) => {
      const tripod = tripods.reduce((s, t) => s + t.value, 0);
      return {
        damage: r2(cd + tripod + nodes.reduce((s, n) => s + n.value, 0)),
        damageBase: cd,
        damageNodes: nodes,
        damageTripod: tripods.length ? r2(tripod) : null,
        damageTripods: tripods,
        damageConditional: out,
      };
    };
    const row = (name, attackType, back, tripods, nodes, conditional = [], cap = 100, damage = dmg()) => {
      const tripod = tripods.reduce((s, t) => s + t.value, 0);
      const node = nodes.reduce((s, n) => s + n.value, 0);
      const total = r2(o + back + tripod + node);
      return {
        name, attackType, base: o, backAttack: attackType === "BACK_ATTACK" ? back : null, tripod: tripods.length ? r2(tripod) : null,
        total, effective: Math.min(cap, total), tripods, conditional, node: r2(node), nodes, ...damage,
      };
    };
    d.skills =
      request.characterName === "스킬없음"
        ? []
        : [
            row("급소 찌르기", "BACK_ATTACK", 10, [{ name: "급소 공략", value: 40, text: "치명타 적중률이 40.0% 증가한다.", condition: null }], [{ name: "적룡필살", value: 30, text: "급소 찌르기의 치명타 적중률이 30.0% 증가한다.", condition: null }], [], 100,
              dmg({
                tripods: [{ name: "치명적인 일격", value: 30, text: "치명타 피해가 30.0% 증가한다.", condition: null }],
                nodes: [{ name: "분노의 망치", value: 12, text: "해방 스킬의 치명타 피해량이 12.0% 증가한다.", condition: null }],
              })),
            // api #1189: a tripod counted on a condition the player meets by how the skill is used (its condition), and
            // conditional rows left out with their official sentence, one long enough to wrap at 320.
            row("회전 베기", "NONE", 0, [{ name: "약점 포착", value: 12, text: "퍼펙트 존 성공 시 치명타 적중률이 12.0% 증가한다.", condition: "퍼펙트 존 성공 시" }], [], [
              { name: "결정타", value: 20, text: "적이 무력화 상태일 때 치명타 적중률이 20.0% 증가한다.", condition: null },
              { name: "연쇄 폭발", value: 80, text: "폭발 공격의 치명타 적중률이 80.0% 증가하며, 폭발이 적중한 적에게 3초 동안 받는 피해 증가 효과를 부여한다.", condition: null },
            ], 100,
              dmg({
                tripods: [{ name: "약점 포착", value: 50, text: "퍼펙트 존 성공 시 치명타 피해가 50.0% 증가한다.", condition: "퍼펙트 존 성공 시" }],
                out: [{ name: "세렌디피티", value: 504, text: "20% 확률로 치명타 피해가 504.0% 증가한다.", condition: "확률로 터지는 효과" }],
              })),
            row("돌진", null, 0, [], []),
            // A long name, and a cap other than 100 (뭉툭한 가시's 80).
            row("아주 긴 이름의 각성기 스킬 이름이 한 줄을 넘는다", "HEAD_ATTACK", 0, [{ name: "약점 노출", value: 60, text: "치명타 적중률이 60.0% 증가한다." }], [], [], 80),
          ];
    // A group whose members no official source lists (api #1216): placed on no skill, said once with why.
    if (d.crit.damage)
      d.crit.damage.skillUnconfirmed = [
        { name: "신속 포격", value: 8, text: "포격 스킬의 치명타 피해량이 8.0% 증가한다.", condition: "포격 스킬에 어느 스킬이 해당하는지 공식 자료로 확인하지 못해 넣지 않았어요." },
      ];
    if (d.crit.damage) d.crit.damage.skillExcludedNote = cdAssumed ? "켠 가정(치명타 피해 가정) 치명타 피해 +20%는 스킬별 값에 넣지 않았어요." : null;
    // '치명피해기본없음': an api with the per-skill rows (#1216) but before damageBase: no '기본' part is drawn.
    if (request.characterName === "치명피해기본없음") for (const s of d.skills) delete s.damageBase;
    if (request.characterName === "치명피해구버전") {
      if (d.crit.damage) delete d.crit.damage.skillExcludedNote;
      for (const s of d.skills) {
        delete s.damageBase;
        delete s.damageTripod;
        delete s.damageTripods;
        delete s.damageConditional;
      }
      if (d.crit.damage) delete d.crit.damage.skillUnconfirmed;
    }
    return send(base);
  }
  // Roster combat power (L19): records only; 원정대전투력 has two without a
  // record, the refill (POST, ~1.5 s) fills them and starts the cooldown.
  if (url.pathname.startsWith("/api/v1/characters/roster-combat-power")) {
    const who = url.searchParams.get("characterName") ?? "";
    const now = Date.now();
    const at = (hours) => new Date(now - hours * 3_600_000).toISOString();
    // best: the highest combat power seen (backend #463), at least the current one.
    const row = (characterName, className, itemLevel, combatPower, hours, best = combatPower) => ({
      characterName, serverName: "아만", className, itemLevel, combatPower,
      combatPowerObservedAt: combatPower == null ? null : at(hours),
      bestCombatPower: best,
    });
    const filled = req.method === "POST";
    const roster = who === "원정대전투력" || who === "전투력쿨다운";
    const items = roster
      ? [
          row(who, "블래스터", 1780.83, 3180.29, 3.5, 3401.52),
          row("전투력둘", "바드", 1750, 2012.4, 26),
          row("전투력셋", "버서커", 1720, filled ? 2650.1 : null, 0),
          row("전투력넷", "소서리스", 1700, 2890.75, 50),
          row("전투력다섯", "도화가", 1680, filled ? 1500 : null, 0),
        ]
      : [{ ...row("원정대캐릭터", "바드", 1650, 2345.67, 5), serverName: "카단" }];
    const missingCount = items.filter((item) => item.combatPower == null).length;
    if (url.pathname.endsWith("/refresh") && filled) {
      if (who === "전투력쿨다운")
        return send({ code: "ROSTER_REFRESH_COOLDOWN", message: "private" }, 429, { "Retry-After": "420" });
      await new Promise((resolve) => setTimeout(resolve, 1500));
      return send({
        code: "CHARACTER_ROSTER_COMBAT_POWER_REFRESH_SUCCESS",
        message: "성공",
        data: { items, fetched: 2, remaining: 0, refreshAvailableAt: new Date(now + 600_000).toISOString() },
      });
    }
    if (url.pathname.endsWith("/roster-combat-power"))
      return send({
        code: "CHARACTER_ROSTER_COMBAT_POWER_SUCCESS",
        message: "성공",
        data: { items, missingCount, refreshAvailableAt: null },
      });
  }
  // Public summary (api #177, cache only): 공개요약 is indexable; 미기록요약 and
  // 정지저장 (a processing-stop character found only in stored records) both
  // answer 404 CHARACTER_NOT_CACHED; 발견만 (roster list only, no combat power)
  // and 정지캐시 (processing-stop, live cache) come back not indexable.
  if (url.pathname === "/api/v1/characters/public-summary") {
    const who = url.searchParams.get("characterName") ?? "";
    if (who === "미기록요약" || who === "정지저장")
      return send({ code: "CHARACTER_NOT_CACHED", message: "private" }, 404);
    const indexable = !/^(발견만|정지캐시)/.test(who);
    return send({
      code: "CHARACTER_PUBLIC_SUMMARY_SUCCESS",
      message: "ok",
      data: {
        characterName: who, serverName: "아만", className: "블레이드", characterLevel: 70, itemLevel: 1770,
        combatPower: who.startsWith("발견만") ? null : 4000, arkPassiveTitle: "버스트",
        observedAt: "2026-10-12T03:00:00Z", dataSource: "STORED_OBSERVATION", indexable,
      },
    });
  }
  if (url.pathname === "/api/v1/characters/siblings") {
    const who = url.searchParams.get("characterName");
    if (who === "원정대오류") return send({ code: "LOST_ARK_API_ERROR" }, 502);
    const now = Date.now();
    const base = JSON.parse(readFileSync(new URL("./siblings-fixtures/character-siblings.json", import.meta.url), "utf8"));
    base.data.characterName = who;
    // L19: the same five as the roster-combat-power records.
    if (who === "원정대전투력" || who === "전투력쿨다운")
      base.data.siblings = [
        [who, "블래스터", 1780.83],
        ["전투력둘", "바드", 1750],
        ["전투력셋", "버서커", 1720],
        ["전투력넷", "소서리스", 1700],
        ["전투력다섯", "도화가", 1680],
      ].map(([characterName, className, itemLevel]) => ({ characterName, serverName: "아만", className, characterLevel: 70, itemLevel }));
    // 주간 획득 골드 (M7): six on 아만 at the reference roster's levels, one
    // more below them and one on another server, neither of which counts.
    else if (who === "주간골드")
      base.data.siblings = [
        [who, 1770],
        ["주간골드둘", 1725],
        ["주간골드셋", 1705],
        ["주간골드넷", 1585],
        ["주간골드다섯", 1580],
        ["주간골드여섯", 1560],
        ["주간골드일곱", 1500],
      ]
        .map(([characterName, itemLevel]) => ({ characterName, serverName: "아만", className: "블레이드", characterLevel: 70, itemLevel }))
        .concat({ characterName: "주간골드다른서버", serverName: "루페온", className: "바드", characterLevel: 70, itemLevel: 1780 });
    // X4 (a) (web #1975): one character per 지옥 key level, one between two levels, one below the lowest.
    else if (who === "지옥원정대")
      base.data.siblings = [
        ["지옥원정대", "블래스터", 1712.5],
        ["지옥둘", "바드", 1760.83],
        ["지옥셋", "버서커", 1745],
        ["지옥넷", "소서리스", 1650],
        ["지옥다섯", "도화가", 1600],
      ].map(([characterName, className, itemLevel]) => ({ characterName, serverName: "아만", className, characterLevel: 70, itemLevel }));
    // Row 13: a roster on two servers (the siblings answer sends each character's server): the asked character's
    // server first though the other server has the highest item level.
    else if (who === "지옥두서버")
      base.data.siblings = [
        ["지옥두서버", "아만", "블래스터", 1712.5],
        ["아만둘", "아만", "바드", 1650],
        ["루페온하나", "루페온", "버서커", 1760.83],
        ["루페온둘", "루페온", "소서리스", 1745],
      ].map(([characterName, serverName, className, itemLevel]) => ({ characterName, serverName, className, characterLevel: 70, itemLevel }));
    // #1976 P3: one member breaks the name rule (a space); the rest are real-shaped names (12 Hangul, digits, mixed
    // case) and stay. '지옥모두나쁨': every member breaks a rule.
    else if (who === "지옥섞임")
      base.data.siblings = [
        ["지옥섞임", "블래스터", 1712.5],
        ["가나다라마바사아자차카타", "바드", 1745],
        ["Ab12Cd", "버서커", 1700],
        ["지옥99", "소서리스", 1650],
        ["나쁜 이름", "도화가", 1760],
      ].map(([characterName, className, itemLevel]) => ({ characterName, serverName: "아만", className, characterLevel: 70, itemLevel }));
    else if (who === "역할원정대") base.data.siblings = ROLE_ROSTER(who);
    else if (who === "역할딜러만") base.data.siblings = ROLE_ROSTER(who).map((s) => ({ ...s, position: "DEALER" }));
    else if (who === "지옥모두나쁨")
      base.data.siblings = [
        { characterName: "나쁜 이름", serverName: "아만", className: "바드", characterLevel: 70, itemLevel: 1700 },
        { characterName: "또<나쁨>", serverName: "아만", className: "바드", characterLevel: 70, itemLevel: 1700 },
      ];
    else base.data.siblings = [
      { characterName: who, serverName: "아만", className: "블래스터", characterLevel: 70, itemLevel: 1780.83 },
      { characterName: "합성원정대", serverName: "아만", className: "바드", characterLevel: 70, itemLevel: 1720 },
      { characterName: "합성부캐", serverName: "루페온", className: "버서커", characterLevel: 60, itemLevel: 1640 },
    ];
    base.data.fetchedAt = new Date(now - 60_000).toISOString();
    base.data.refreshAvailableAt = new Date(now + 240_000).toISOString();
    return send(base);
  }
  if (url.pathname === "/api/v1/characters/history") {
    const who = url.searchParams.get("characterName");
    if (who === "기록끔") return send({ code: "CHARACTER_HISTORY_DISABLED" }, 503);
    const day = 86_400_000;
    const start = Date.now() - 40 * day;
    const values = who === "기록없음" ? [] : [[1740, 2600, 350], [1750, 2780, 352], [1765, 2950, 358], [1780.83, 3180.29, 364]];
    const points = values.map(([itemLevel, combatPower, expeditionLevel], i) => ({
      observedAt: new Date(start + i * 12 * day).toISOString(),
      lastConfirmedAt: new Date(start + i * 12 * day + (i === values.length - 1 ? 4 * day : day)).toISOString(),
      className: "블래스터", characterLevel: 70, itemLevel, combatPower, expeditionLevel,
    }));
    return send({ code: "CHARACTER_HISTORY_SUCCESS", message: "성공", data: { characterName: who, serverName: url.searchParams.get("serverName"), points } });
  }
  // Name autocomplete (backend #372): names starting with q, item level order, max 8.
  if (url.pathname === "/api/v1/characters/suggest") {
    const q = (url.searchParams.get("q") ?? "").trim();
    const known = [
      { characterName: "상세", serverName: "아만", className: "블래스터", itemLevel: 1780.83, characterImage: null },
      { characterName: "상세서포터", serverName: "루페온", className: "바드", itemLevel: 1712.5, characterImage: null },
      { characterName: "상수", serverName: "카단", className: "버서커", itemLevel: 1690, characterImage: null },
    ];
    const items = q.length < 1 ? [] : known.filter((c) => c.characterName.startsWith(q)).slice(0, 8);
    return send({ code: "CHARACTER_SUGGEST_SUCCESS", message: "ok", data: { items } });
  }
  // Popular guilds (api #467, M21): rank, server and guild only. 24h has 10
  // guilds on two servers, 7d four; 니나브 is still collecting.
  if (url.pathname === "/api/v1/guilds/popular") {
    const period = url.searchParams.get("period") || "24h";
    const server = url.searchParams.get("server");
    const all = Array.from({ length: period === "7d" ? 4 : 10 }, (_, i) => ({
      serverName: i % 2 ? "카단" : "아만",
      guildName: `인기길드${i + 1}`,
    }));
    const collecting = server === "니나브";
    const items = collecting ? [] : all.filter((g) => !server || g.serverName === server).map((g, i) => ({ rank: i + 1, ...g }));
    return send({
      code: "GUILD_POPULAR_SUCCESS",
      message: "성공",
      data: {
        period,
        aggregatedAt: new Date().toISOString(),
        sampleStatus: collecting ? "COLLECTING" : "READY",
        ruleVersion: "popular-guild-v1",
        items,
      },
    });
  }
  if (url.pathname === "/api/v1/characters/popular") {
    // Backend F-10 sample; 7d shows the collecting state.
    const body = JSON.parse(readFileSync(new URL("./popular-fixtures/characters-popular.json", import.meta.url), "utf8"));
    const period = url.searchParams.get("period") || "24h";
    body.data.period = period;
    body.data.aggregatedAt = new Date().toISOString();
    if (period === "7d") Object.assign(body.data, { sampleStatus: "COLLECTING", items: [] });
    return send(body);
  }
  if (url.pathname === "/api/v1/characters/card-collection") {
    // Backend F-6 samples; card art swapped for official legend card icons.
    const who = url.searchParams.get("characterName");
    // 카드늦음: slower than the page's 1s wait, so the records arrive after the first paint.
    if (who === "카드늦음") await new Promise((resolve) => setTimeout(resolve, 1500));
    const kind = who === "기록없음" ? "empty" : who === "상세서포터" ? "supporter" : "dealer";
    const body = JSON.parse(readFileSync(new URL(`./card-fixtures/card-collection-${kind}.json`, import.meta.url), "utf8"));
    body.data.characterName = who;
    body.data.cards.forEach((card, i) => {
      card.icon = `https://cdn-lostark.game.onstove.com/efui_iconatlas/card_legend/card_legend_0${i % 3}_${i % 8}.png`;
    });
    return send(body);
  }
  if (url.pathname === "/api/v1/home/schedule") {
    // Week Wednesday → Tuesday around the requested KST date, times today+.
    const kst = (t) => new Date(t + 9 * 3_600_000).toISOString().slice(0, 10);
    const date = url.searchParams.get("date") || kst(Date.now());
    const base = Date.parse(`${date}T00:00:00+09:00`);
    const wd = new Date(`${date}T00:00:00Z`).getUTCDay();
    const from = kst(base - ((wd + 4) % 7) * 86_400_000);
    const to = kst(Date.parse(`${from}T00:00:00+09:00`) + 6 * 86_400_000);
    const at = (h, m = 0) => new Date(base + (h * 60 + m) * 60_000).toISOString().replace(".000Z", "+00:00");
    const times = (...hours) => hours.map((h) => at(h));
    // Real calendar minutes (backend 2026-10-09): chaos gates at :50, others mixed.
    const timesAt = (minute, ...hours) => hours.map((h) => at(h, minute));
    // nextAt = the next day's first round, at any real hour (#1816). The web reads nextAt only once a section has no
    // round left today ('오늘 일정 종료 · 내일 09:00'); a spec that pins the page past the day's last round must get
    // tomorrow's time, as the backend would answer at that hour, not the next round after the mock's own clock (which
    // the page has already passed). A section with rounds still ahead uses its startTimes, not nextAt.
    const next = (list) => (list.length ? new Date(Date.parse(list[0]) + 86_400_000).toISOString().replace(".000Z", "+00:00") : null);
    const cdn = "https://cdn-lostark.game.onstove.com/efui_iconatlas";
    // Rewards (backend #118): ItemLevel groups in official order; timed = tied to that day's rounds.
    const rw = (name, grade, timed = false) => ({ name, icon: null, grade, timed });
    const timed = (name, icon, minItemLevel, list, rewardGroups = []) => ({ name, icon, minItemLevel, startTimes: list, rewardGroups, nextAt: next(list) });
    const island = (...first) => [{ minItemLevel: null, rewards: [...first, rw("실링", "일반"), rw("섬의 마음", "전설"), rw("모험의 서 페이지", "영웅"), rw("대양의 주화 상자", "희귀")] }];
    const islandTimes = times(9, 11, 13, 19, 21, 23);
    const day = Number(date.slice(8, 10));
    const goldToday = day % 3 === 0;
    const days = Array.from({ length: 7 }, (_, i) => kst(Date.parse(`${from}T00:00:00+09:00`) + i * 86_400_000));
    return send({
      code: "HOME_SCHEDULE_SUCCESS",
      message: "성공",
      data: {
        ruleVersion: "home-schedule-v1", date, timezone: "Asia/Seoul", fetchedAt: new Date().toISOString(), coveredFrom: from, coveredTo: to,
        adventureIslands: [
          { ...timed("메데이아", `${cdn}/island_icon/island_icon_147.png`, 250, islandTimes, island(goldToday ? rw("골드", "일반", true) : rw("전설 ~ 고급 카드 팩 III", "전설", true))), rewardKinds: goldToday ? ["GOLD"] : ["CARD_PACK"] },
          { ...timed("라일라이 아일랜드", `${cdn}/island_icon/island_icon_43.png`, 635, islandTimes, island(rw("해적 주화", "일반", true))), rewardKinds: ["PIRATE_COIN"] },
          { ...timed("볼라르 섬", `${cdn}/island_icon/island_icon_53.png`, 1100, islandTimes), rewardKinds: ["SILLING"] },
        ],
        // Like the official week: every entry of the category is listed every day, with no rounds
        // (startTimes []) on the days it is not open — field bosses on odd dates, chaos gates on even.
        fieldBosses: [timed("세베크 아툰", null, 1460, day % 2 ? times(11, 13, 15, 17, 19, 21, 23) : [], [{ minItemLevel: null, rewards: [rw("영웅 카드 팩", "영웅"), rw("실링", "일반")] }])],
        // The official calendar lists one chaos gate per place (13, same rounds and rewards).
        chaosGates: ["일렁이는 악마군단", ...Array.from({ length: 12 }, (_, i) => `합성 지역 ${i + 2}`)].map((place) => timed(place, null, 1580, day % 2 ? [] : timesAt(50, 10, 12, 14, 16, 18, 20, 22, 23), [
          // The real calendar (11-02): ten level groups in the official (rising) order,
          // each with 골드 and 귀속 골드 (grade 일반, no amount) among its rewards.
          ...[1580, 1610, 1630, 1640, 1680, 1700, 1720, 1730, 1750, 1770].map((minItemLevel, i) => ({
            minItemLevel,
            rewards: [
              rw(["운명의 파편 주머니(소)", "운명의 파편 주머니(중)", "운명의 파편 주머니(대)"][Math.min(2, Math.floor(i / 4))], ["희귀", "영웅", "전설"][Math.min(2, Math.floor(i / 4))]),
              rw(`${Math.min(10, i + 1)}레벨 겁화의 보석`, "희귀"),
              rw("골드", "일반"),
              rw("귀속 골드", "일반"),
              rw("카드 경험치 카드", "일반"),
            ],
          })),
        ])),
        others: [
          { category: "항해", ...timed("항해 협동 : 베른", null, 1, timesAt(30, 20, 22)) },
          // A long route name as the official schedule writes it (QA live 11-28: cut at 320).
          { category: "로웬", ...timed("[습격]프라이겔리-[점령]-[습격]리베르탄", "https://cdn-lostark.game.onstove.com/efui_iconatlas/use/use_12_105.png", 1, timesAt(20, 21)) },
        ],
        goldIslandDays: days.filter((d) => Number(d.slice(8, 10)) % 3 === 0).map((d) => ({ date: d, islands: ["메데이아"] })),
        weekly: days.map((d) => ({ date: d, islands: [{ name: "메데이아", rewardKinds: Number(d.slice(8, 10)) % 3 === 0 ? ["GOLD"] : ["CARD_PACK"] }] })),
      },
    });
  }
  if (url.pathname === "/api/v1/home/news") {
    const kstDay = (offset) => {
      const t = Date.now() + offset * 86_400_000;
      return new Date(t + 9 * 3_600_000).toISOString().slice(0, 10);
    };
    const iso = (offset) => new Date(Date.now() + offset * 86_400_000).toISOString();
    const [m, d] = kstDay(0).slice(5).split("-").map(Number);
    return send({
      code: "HOME_NEWS_SUCCESS",
      message: "성공",
      data: {
        fetchedAt: new Date().toISOString(),
        notices: [
          { title: `${m}월 ${d}일 임시 점검 안내`, category: "MAINTENANCE", publishedAt: iso(-0.1), url: "https://lostark.game.onstove.com/News/Notice/Views/1", maintenanceDate: kstDay(0), maintenanceDateText: `${m}월 ${d}일` },
          { title: "클라이언트 패치 안내", category: "NOTICE", publishedAt: iso(-0.4), url: "https://lostark.game.onstove.com/News/Notice/Views/2", maintenanceDate: null, maintenanceDateText: null },
          { title: "업데이트 내역 안내", category: "NOTICE", publishedAt: iso(-1), url: "https://lostark.game.onstove.com/News/Notice/Views/3", maintenanceDate: null, maintenanceDateText: null },
          { title: "알려진 이슈를 안내해 드립니다.", category: "NOTICE", publishedAt: iso(-1.2), url: null, maintenanceDate: null, maintenanceDateText: null },
          { title: "신규 패키지 판매 안내", category: "SHOP", publishedAt: iso(-2), url: null, maintenanceDate: null, maintenanceDateText: null },
        ],
        events: [
          { title: "핫타임 이벤트", thumbnail: null, startAt: iso(-5), endAt: iso(2), rewardAt: null, url: null },
          { title: "황금 반월떡 찾기", thumbnail: null, startAt: iso(-15), endAt: iso(13), rewardAt: iso(20), url: null },
          { title: "8주년 기념 PC방 PARTY TIME", thumbnail: "https://cdn-lostark.game.onstove.com/efui_iconatlas/use/use_12_105.png", startAt: iso(-36), endAt: iso(34), rewardAt: null, url: null },
        ],
      },
    });
  }
  // Patch history (backend #126, patch-notice-v1): 45 stored notices, newest
  // first, filtered by category and paged like the backend.
  if (url.pathname === "/api/v1/home/patch-notes") {
    const kinds = ["UPDATE", "BALANCE", "CLIENT_PATCH", "MAINTENANCE_COMPLETE"];
    const titles = { UPDATE: "업데이트 내역 안내", BALANCE: "밸런스 패치 안내", CLIENT_PATCH: "클라이언트 패치 안내", MAINTENANCE_COMPLETE: "로스트아크 정기 점검 완료 안내" };
    const category = url.searchParams.get("category");
    const page = Number(url.searchParams.get("page") ?? 1);
    const size = Number(url.searchParams.get("size") ?? 20);
    if (category && !kinds.includes(category)) return send({ code: "INVALID_REQUEST", message: "invalid" }, 400);
    if (!(page >= 1 && page <= 100 && size >= 1 && size <= 50)) return send({ code: "INVALID_REQUEST", message: "invalid" }, 400);
    const all = Array.from({ length: 45 }, (_, i) => {
      const kind = kinds[i % 4];
      const at = new Date(Date.now() - (i * 2 + 0.3) * 86_400_000);
      const [, mm, dd] = new Date(at.getTime() + 9 * 3_600_000).toISOString().slice(0, 10).split("-").map(Number);
      return { noticeId: 13600 - i, title: `${mm}월 ${dd}일 ${titles[kind]}`, category: kind, publishedAt: at.toISOString(), url: `https://lostark.game.onstove.com/News/Notice/Views/${13600 - i}` };
    }).filter((item) => !category || item.category === category);
    return send({
      code: "HOME_PATCH_NOTES_SUCCESS",
      message: "성공",
      data: {
        ruleVersion: "patch-notice-v1",
        category,
        page,
        size,
        total: all.length,
        oldestPublishedAt: all.at(-1)?.publishedAt ?? null,
        firstObservedAt: new Date(Date.now() - 3 * 86_400_000).toISOString(),
        sourceFetchedAt: new Date().toISOString(),
        items: all.slice((page - 1) * size, page * size),
      },
    });
  }
  // Ranking (F-7, backend #100/#112). 조건밖 → not included, 집계중 → class
  // scope still collecting, 미관측 and 비공개 (the processing-stop list, backend
  // #366) → the same 404, otherwise ranked.
  // Collectible standing and ownership (backend #304/#306): a ranked roster
  // for 상세, the no-rank reasons for 미관측·제외, and per-item shares.
  if (url.pathname === "/api/v1/rankings/collectibles/standing" || url.pathname === "/api/v1/collectibles/ownership") {
    const meta = (population, sampleStatus = "READY") => ({
      population,
      conditions: { server: null, role: null, className: null, activeDays: 30, itemLevelMin: 1640, itemLevelMax: null, combatPowerMin: null, combatPowerMax: null, representativeOnly: false },
      aggregatedAt: "2026-10-11T07:00:00Z",
      snapshot: "latest",
      ruleVersion: "stats-v1",
      minSample: 30,
      sampleStatus,
      coverage: { observedCharacters: population * 4, knownCharacters: population * 5, discoveredAccounts: population },
      populationUnit: "ROSTER",
    });
    if (url.pathname.endsWith("/standing")) {
      const who = url.searchParams.get("characterName") ?? "";
      const reason = who === "미관측" ? "NOT_OBSERVED" : who === "제외" ? "EXCLUDED" : null;
      return send({
        code: "COLLECTIBLE_STANDING_SUCCESS",
        message: "ok",
        data: {
          meta: meta(667840),
          unit: "ROSTER",
          characterName: who,
          serverName: "루페온",
          rank: reason ? null : 213572,
          total: 667840,
          topPercent: reason ? null : 31.98,
          progressPercent: reason ? null : 63.92,
          point: reason ? null : 1210,
          maxPoint: reason ? null : 1893,
          reason,
        },
      });
    }
    const type = url.searchParams.get("type");
    // Same names as the 상세 mock items ("{type} {n}"), shares spread out.
    const items = Array.from({ length: 12 }, (_, i) => {
      const share = Math.round((95 - ((i * 37) % 90)) * 10) / 10;
      const rosters = Math.round(667840 * share / 100);
      return { type, name: `${type} ${i + 1}`, sortOrder: i, maxPoint: 1, ownedRosters: rosters, completedRosters: rosters, ownedPercent: share, completedPercent: share };
    });
    return send({ code: "COLLECTIBLE_OWNERSHIP_SUCCESS", message: "ok", data: { meta: meta(667840), type, items } });
  }
  if (url.pathname === "/api/v1/characters/rank") {
    const who = url.searchParams.get("characterName") ?? "";
    // 순위늦음: slower than the page's 1s wait, so the rank arrives after the first paint.
    if (["순위늦음", "순위긴범위", "순위큰수늦음", "순위일곱자리늦음"].includes(who)) await new Promise((resolve) => setTimeout(resolve, 1500));
    if (who === "미관측" || who === "비공개") return send({ code: "STATS_CHARACTER_NOT_OBSERVED", message: "private" }, 404);
    const excluded = who === "조건밖";
    const entry = (metric, scope, scopeValue, rank, total, sampleStatus = "READY", gapAs = null) => {
      const top = sampleStatus === "READY" ? Math.round((rank / total) * 10000) / 100 : null;
      const tier = top == null ? null : top <= 1 ? "TOP1" : top <= 5 ? "TOP5" : top <= 10 ? "TOP10" : top <= 25 ? "TOP25" : top <= 50 ? "TOP50" : "REST";
      // api #481: the next tier up, its boundary (the K-th, K = ⌊% × total / 100⌋)
      // and the gap; none at the top, under the sample, or when K < 1.
      const order = ["REST", "TOP50", "TOP25", "TOP10", "TOP5", "TOP1"];
      const pct = { TOP50: 50, TOP25: 25, TOP10: 10, TOP5: 5, TOP1: 1 };
      const up = tier && tier !== "TOP1" ? order[order.indexOf(tier) + 1] : null;
      const k = up ? Math.floor((pct[up] * total) / 100) : 0;
      const nextTier = up && k >= 1 ? up : null;
      const step = metric === "ITEM_LEVEL" ? 0.25 : 3.17;
      const nextTierGap = nextTier ? (gapAs ?? Math.round((rank - k) * step * 100) / 100) : null;
      const value = metric === "ITEM_LEVEL" ? 1780.83 : 3180.29;
      const nextTierValue = nextTier ? Math.round((value + nextTierGap) * 100) / 100 : null;
      return { metric, scope, scopeValue, rank, total, topPercent: top, tier, sampleStatus, nextTier, nextTierValue, nextTierGap };
    };
    const collecting = who === "집계중" ? "COLLECTING" : "READY";
    // Long values as real data has them (QA 10-16 02시): big ranks, 연안 tiers,
    // four-digit gaps to the next tier, in every box of the narrow side column.
    const long = who === "가려짐긴값캐릭터";
    const entries = excluded ? [] : long ? [
      entry("COMBAT_POWER", "ALL", null, 9000, 20000, "READY", 1393.54),
      entry("COMBAT_POWER", "SERVER", "아브렐슈드", 1100, 2311, "READY", 583.67),
      entry("COMBAT_POWER", "CLASS", "데모닉", 300, 612, "READY", 2051.19),
      entry("ITEM_LEVEL", "ALL", null, 9100, 20000, "READY", 12.5),
      entry("ITEM_LEVEL", "SERVER", "아브렐슈드", 1150, 2311, "READY", 7.5),
      entry("ITEM_LEVEL", "CLASS", "데모닉", 301, 612, "READY", 5.83),
      // No server-class box: three boxes side by side, the narrowest cells.
    ] : who === "순위큰수" || who === "순위큰수늦음" ? [
      // The widest banner badge in practice (PM 11-16): a 6-digit rank, a 2-letter tier and a two-decimal
      // share ("연안 123,456위 · 상위 49.98%"); 100% is the lowest tier, which has no label, so shorter.
      // 순위큰수늦음: the same, after the page's 1s wait (the late path keeps a one-line row).
      entry("COMBAT_POWER", "ALL", null, 123456, 247000),
    ] : who.startsWith("순위바뀜") || who.startsWith("순위줄어듦") ? (() => {
      // A rank whose length changes between asks (the page's own ask, then a later one, e.g. a tab switch):
      // 순위바뀜… grows 4,120 → 123,456, 순위줄어듦… shrinks 123,456 → 4,120. Counted per name (specs use their own).
      const asked = (rankAsks.get(who) ?? 0) + 1;
      rankAsks.set(who, asked);
      const long = who.startsWith("순위바뀜") ? asked > 1 : asked === 1;
      return [long ? entry("COMBAT_POWER", "ALL", null, 123456, 247000) : entry("COMBAT_POWER", "ALL", null, 4120, 18231)];
    })() : who === "순위다섯자리긴값" ? [
      // The longest one-line badge: 5 digits and a two-decimal share ('99,999위 · 상위 47.62%'), on the
      // longest real server name (아브렐슈드, character mock above).
      entry("COMBAT_POWER", "ALL", null, 99999, 210000),
    ] : who === "순위다섯자리" ? [
      // The longest rank that stays one line (5 digits): '12,345위 · 상위 30.86%'.
      entry("COMBAT_POWER", "ALL", null, 12345, 40000),
    ] : who === "순위일곱자리" || who === "순위일곱자리늦음" ? [
      // A 7-digit rank, longer than any server has today: '1,234,567위 · 상위 61.73%' (no tier above 50%).
      entry("COMBAT_POWER", "ALL", null, 1234567, 2000000),
    ] : who === "순위긴범위" ? [
      // The longest real server + class pair, late like 순위늦음: the
      // server-class value takes two lines in a narrow box.
      ...["COMBAT_POWER", "ITEM_LEVEL"].flatMap((metric) => [
        entry(metric, "ALL", null, 4120, 18231),
        entry(metric, "SERVER", "아브렐슈드", 211, 2311),
        entry(metric, "CLASS", "가디언나이트", 37, 612),
        entry(metric, "SERVER_CLASS", "아브렐슈드/가디언나이트", 9, 88),
      ]),
    ] : [
      entry("COMBAT_POWER", "ALL", null, 4120, 18231),
      entry("COMBAT_POWER", "SERVER", "아만", 211, 2311),
      entry("COMBAT_POWER", "CLASS", "블래스터", 37, collecting === "READY" ? 612 : 21, collecting),
      entry("COMBAT_POWER", "SERVER_CLASS", "아만/블래스터", 9, collecting === "READY" ? 88 : 21, collecting),
      entry("ITEM_LEVEL", "ALL", null, 90, 18231),
      entry("ITEM_LEVEL", "SERVER", "아만", 140, 2311),
      entry("ITEM_LEVEL", "CLASS", "블래스터", 22, collecting === "READY" ? 612 : 21, collecting),
      entry("ITEM_LEVEL", "SERVER_CLASS", "아만/블래스터", 6, collecting === "READY" ? 88 : 21, collecting),
    ];
    return send({
      code: "CHARACTER_RANK_SUCCESS",
      message: "성공",
      data: {
        characterName: who, serverName: "아만", className: "블래스터", position: "DEALER", itemLevel: 1780.83, combatPower: 3180.29,
        refreshedAt: new Date(Date.now() - 3_600_000).toISOString(),
        rankVisibility: "VISIBLE", included: !excluded,
        conditions: { server: null, role: null, className: null, activeDays: 30, itemLevelMin: 1640, itemLevelMax: null, combatPowerMin: null, combatPowerMax: null, representativeOnly: false },
        aggregatedAt: new Date(Date.now() - 600_000).toISOString(), ruleVersion: "stats-v1", minSample: 30, entries,
      },
    });
  }
  // Roster receipt (backend #174/#208/#211): the backend sample; 영수증꺼짐 → route
  // absent (receipt off), 영수증한도 → 429. The first request leaves two
  // characters pending; asking again fills them. assumeBook=true swaps the
  // first assumption and lowers the equipment cost.
  if (url.pathname === "/api/v1/characters/receipt") {
    const who = url.searchParams.get("characterName") ?? "";
    if (who === "영수증꺼짐") return send({ code: "NOT_FOUND", message: "not found" }, 404);
    if (who === "영수증한도")
      return send({ code: "CLIENT_RATE_LIMITED", message: "rate limited" }, 429, { "Retry-After": "30" });
    const body = JSON.parse(readFileSync(new URL("./receipt-fixtures/character-receipt.json", import.meta.url), "utf8"));
    const data = body.data;
    // 영수증대원정대 (api receipt fan-out, PM-프론트's measure): a 20-member
    // roster filled 2 per request, at most 2 official calls per 6 s for the
    // visitor (20 per minute). nextAvailableAt says when the next 2 are
    // allowed; asking sooner gets a 429, so a too-fast client fails visibly.
    // A fresh fill starts after a minute without requests. Any name starting
    // with it is its own visitor (parallel test projects each use their own).
    if (who.startsWith("영수증대원정대")) {
      const now = Date.now();
      let fill = receiptFill.get(who);
      if (!fill || now - fill.lastAt > 60_000) fill = { ready: 0, allowedAt: 0, lastAt: now };
      fill.lastAt = now;
      if (now < fill.allowedAt) {
        receiptFill.set(who, fill);
        return send({ code: "CLIENT_RATE_LIMITED", message: "rate limited" }, 429, { "Retry-After": String(Math.ceil((fill.allowedAt - now) / 1000)) });
      }
      fill.ready = Math.min(20, fill.ready + 2);
      fill.allowedAt = now + 6_000;
      receiptFill.set(who, fill);
      const template = data.equipment.characters[0];
      data.characterName = who;
      data.computedAt = new Date().toISOString();
      data.equipment.characters = Array.from({ length: 20 }, (_, i) =>
        i < fill.ready
          ? { ...template, characterName: `대원정대${i + 1}`, complete: true, observedAt: new Date(now - i * 60_000).toISOString() }
          : { ...template, characterName: `대원정대${i + 1}`, status: "PENDING", gold: null, parts: [], excluded: [], complete: null, observedAt: null },
      );
      const pending = 20 - fill.ready;
      data.coverage = {
        rosterCharacters: 20,
        ready: fill.ready,
        pending,
        unavailable: 0,
        nextAvailableAt: pending > 0 ? new Date(fill.allowedAt).toISOString() : null,
      };
      data.total = { ...data.total, status: pending > 0 ? "PARTIAL" : "COMPLETE" };
      // api #761: silver of the counted parts as a quantity, never gold.
      data.total.nonGold = [{ name: "실링", amount: 98_000 * fill.ready }];
      return send(body);
    }
    data.characterName = who;
    data.computedAt = new Date().toISOString();
    receiptCalls.set(who, (receiptCalls.get(who) ?? 0) + 1);
    if (receiptCalls.get(who) > 1) {
      for (const c of data.equipment.characters)
        if (c.status === "PENDING") Object.assign(c, { status: "READY", gold: 2887361, complete: true });
      data.coverage = { ...data.coverage, ready: data.coverage.rosterCharacters, pending: 0, nextAvailableAt: null };
      data.total.status = "COMPLETE";
      // api #761: the filled members add silver and one 전율 armor 21 limit break.
      data.total.nonGold = [{ name: "실링", amount: 1_960_000 }, { name: "고통의 가시", amount: 15 }];
    } else {
      data.coverage.nextAvailableAt = new Date(Date.now() + 20_000).toISOString();
      data.total.nonGold = [{ name: "실링", amount: 1_240_000 }];
    }
    // 영수증새상태: a member and the total carry status values this web build
    // does not know (a newer api); the member reads as '확인 못 함'.
    if (who === "영수증새상태") {
      const row = data.equipment.characters.find((c) => c.status === "READY");
      Object.assign(row, { status: "SOMETHING_NEW", gold: null, parts: [], excluded: [], complete: null });
      data.total.status = "SOMETHING_NEW";
    }
    // 2부 guard (api #1127 / #1129): 영수증업데이트한명 — the first ready member's raw failed the shape check (enforce
    // on): UNAVAILABLE + unavailableReasonCode, equipment null in its row, nothing added; the others count as before.
    // 영수증업데이트전부 — CP_KILL_RECEIPT: every member UNAVAILABLE + the code, total 0 / UNAVAILABLE, nothing pending.
    const blocked = (c) =>
      Object.assign(c, { status: "UNAVAILABLE", unavailableReasonCode: "GAME_UPDATE_UNSUPPORTED", gold: null, parts: [], excluded: [], complete: null, observedAt: null });
    if (who === "영수증업데이트한명") {
      const row = data.equipment.characters.find((c) => c.status === "READY");
      data.equipment.gold -= row.gold ?? 0;
      data.total.gold -= row.gold ?? 0;
      blocked(row);
      data.coverage = { ...data.coverage, ready: data.coverage.ready - 1, unavailable: (data.coverage.unavailable ?? 0) + 1 };
      data.total.status = "PARTIAL";
    }
    if (who === "영수증업데이트전부") {
      for (const c of data.equipment.characters) blocked(c);
      const n = data.equipment.characters.length;
      data.coverage = { rosterCharacters: n, ready: 0, pending: 0, unavailable: n, nextAvailableAt: null };
      data.equipment.gold = 0;
      // As the api's killed receipt (#1129): nothing fetched, so no gems either.
      data.gems = { ...data.gems, gold: 0, tradable: 0, priced: 0, unpriced: 0, bound: 0, items: [] };
      data.total = { ...data.total, gold: 0, status: "UNAVAILABLE", nonGold: [] };
    }
    // 영수증시세없음 (backend #665): every price missing, nothing counted → UNAVAILABLE, no amount.
    if (who === "영수증시세없음") {
      for (const c of data.equipment.characters) {
        if (c.status !== "READY") continue;
        Object.assign(c, { gold: 0, parts: [], complete: false });
        c.excluded.push({ slot: "무기", name: null, reason: "PRICE_UNAVAILABLE", message: "「무기」: 재료 시세가 없어 산정하지 못했습니다." });
      }
      data.equipment.gold = 0;
      data.gems = { ...data.gems, gold: 0, priced: 0, unpriced: data.gems.tradable, items: data.gems.items.map((g) => ({ ...g, gold: null, unitPrice: null, status: "NO_PRICE" })) };
      data.total = { ...data.total, gold: 0, status: "UNAVAILABLE", nonGold: [] };
    }
    if (url.searchParams.get("assumeBook") === "true") {
      data.assumptions[0] = "책(재봉술·야금술) 효과가 항상 적용된다고 가정합니다(확률 미공개).";
      data.equipment.gold = Math.round(data.equipment.gold * 0.8);
      data.total.gold = data.equipment.gold + data.gems.gold;
    }
    return send(body);
  }
  // Roster titles (backend #123): first-seen order; 칭호없음 → none recorded yet.
  if (url.pathname === "/api/v1/characters/titles") {
    const who = url.searchParams.get("characterName") ?? "";
    const at = (d) => new Date(Date.now() - d * 86_400_000).toISOString();
    const titles = who === "칭호없음" ? [] : [
      ["빛을 꺼트리는 자", 41, 2, "상세"],
      ["카멘을 쓰러뜨린 자", 33, 1, "상세부캐"],
      ["에키드나를 쓰러뜨린 자", 33, 6, "상세"],
      ["별을 제패한 자", 12, 3, "상세"],
      ["하늘을 가른 자", 5, 0, "상세부캐"],
    ].map(([title, first, last, by], i) => ({
      title, firstObservedAt: at(first), lastObservedAt: at(last), observedOrder: i + 1, recordedBy: by, source: "OBSERVED",
      // KST date of firstObservedAt (backend #176).
      firstObservedDate: new Date(Date.parse(at(first)) + 9 * 3_600_000).toISOString().slice(0, 10),
    }));
    return send({
      code: "CHARACTER_TITLES_SUCCESS",
      message: "성공",
      data: { characterName: who, serverName: "아만", rosterCharacters: 6, observedCharacters: titles.length ? 2 : 0, ruleVersion: "title-record-v1", titles },
    });
  }
  // Ranking list (backend #100): 1,234 synthetic characters; 직업=환수사 → none.
  if (url.pathname === "/api/v1/rankings") {
    const q = url.searchParams;
    const metric = q.get("metric") || "COMBAT_POWER";
    const page = Number(q.get("page") || 1);
    const size = Number(q.get("size") || 50);
    const population = q.get("className") === "환수사" ? 0 : q.get("server") ? 312 : 1234;
    const servers = ["루페온", "실리안", "아만", "아브렐슈드", "카단", "카마인", "카제로스", "니나브"];
    const classes = ["바드", "블래스터", "소울이터", "홀리나이트", "슬레이어", "기상술사", "도화가", "버서커"];
    const rows = [];
    for (let rank = (page - 1) * size + 1; rank <= Math.min(population, page * size); rank++) {
      const top = Math.round((rank / population) * 10000) / 100;
      const tier = top <= 1 ? "TOP1" : top <= 5 ? "TOP5" : top <= 10 ? "TOP10" : top <= 25 ? "TOP25" : top <= 50 ? "TOP50" : "REST";
      const cls = q.get("className") || classes[rank % classes.length];
      // 디스트로이어: values as long as real data has them (QA 10-17 20시: five-digit
      // combat power, long ark passive, small top percent with a tier, long names).
      const real = cls === "디스트로이어";
      rows.push({
        imageUrl: rank === 2 ? null : "https://cdn-lostark.game.onstove.com/armory/5/1f61ab26ba20544608685989f1c415e19ae64e362888e9766b76dd2cb54540d5.jpg",
        rank, characterName: real ? `무라타Himek0${rank}` : `랭커${rank}`, serverName: q.get("server") || servers[rank % servers.length], className: cls,
        position: cls === "바드" || cls === "홀리나이트" || cls === "도화가" ? "SUPPORT" : "DEALER",
        itemLevel: real ? 1805 : Math.round((1790 - rank * 0.05) * 100) / 100,
        combatPower: Math.round(((real ? 11170.05 : 4800) - rank * 1.3) * 100) / 100,
        topPercent: real ? Math.round(rank * 0.11 * 100) / 100 : top, tier: real ? "TOP1" : tier,
        bestCombatPower: real ? Math.round((11170.05 - rank * 1.21) * 100) / 100 : rank % 3 === 0 ? null : Math.round((4810 - rank * 1.2) * 100) / 100,
        arkPassivePoints: real ? { evolution: 140, enlightenment: 101, leap: 70 } : rank % 3 === 0 ? null : { evolution: 140, enlightenment: 101 - (rank % 4), leap: 70 },
        classEngraving: real ? "분노의 망치" : rank % 3 === 0 ? null : ["광기", "버스트", "절정", "잔재된 기운"][rank % 4],
        estherWeapon: real ? { refineLevel: 10, ellaStage: 3 } : rank % 5 === 0 ? { refineLevel: 25, ellaStage: 2 } : rank % 5 === 1 ? { refineLevel: 8, ellaStage: null } : null,
      });
    }
    return send({
      code: "RANKING_SUCCESS",
      message: "성공",
      data: {
        meta: {
          population, conditions: { server: q.get("server"), role: q.get("role"), className: q.get("className"), activeDays: Number(q.get("activeDays") || 30), itemLevelMin: Number(q.get("itemLevelMin") || 1640), itemLevelMax: null, combatPowerMin: null, combatPowerMax: null, representativeOnly: false },
          aggregatedAt: new Date(Date.now() - 600_000).toISOString(), snapshot: "latest", ruleVersion: "stats-v1", minSample: 30,
          sampleStatus: population >= 30 ? "READY" : "COLLECTING", coverage: { observedCharacters: population, knownCharacters: population * 3, discoveredAccounts: 100 },
        },
        metric, page, size, rows,
      },
    });
  }
  if (url.pathname === "/api/v1/rankings/bracelets" || url.pathname === "/api/v1/rankings/ark-grid-gems") {
    const q = url.searchParams;
    const bracelet = url.pathname.endsWith("bracelets");
    const page = Number(q.get("page") || 1);
    const size = Number(q.get("size") || 50);
    // 환수사: none yet; 리퍼: a fresh ranking on the real definition (api #647), 3 rows still collecting.
    const fresh = q.get("className") === "리퍼";
    const population = q.get("className") === "환수사" ? 0 : fresh ? 3 : q.get("server") ? 64 : 230;
    const servers = ["루페온", "실리안", "아만", "아브렐슈드", "카단", "카마인", "카제로스", "니나브"];
    const classes = ["블래스터", "소울이터", "슬레이어", "기상술사", "버서커", "블레이드"];
    const rows = [];
    for (let rank = (page - 1) * size + 1; rank <= Math.min(population, page * size); rank++) {
      const top = Math.round((rank / population) * 10000) / 100;
      const tier = top <= 1 ? "TOP1" : top <= 5 ? "TOP5" : top <= 10 ? "TOP10" : top <= 25 ? "TOP25" : top <= 50 ? "TOP50" : "REST";
      const real = q.get("className") === "디스트로이어"; // real-data lengths, as above
      rows.push({
        imageUrl: "https://cdn-lostark.game.onstove.com/armory/5/1f61ab26ba20544608685989f1c415e19ae64e362888e9766b76dd2cb54540d5.jpg",
        rank, characterName: real ? `무라타Himek0${rank}` : `효율${rank}`, serverName: q.get("server") || servers[rank % servers.length],
        className: q.get("className") || classes[rank % classes.length], position: "DEALER",
        itemLevel: real ? 1805 : Math.round((1785 - rank * 0.1) * 100) / 100,
        combatPower: Math.round(((real ? 11170.05 : 4700) - rank * 2.1) * 100) / 100,
        valuePercent: Math.round(((bracelet ? 16 : 6.5) - rank * 0.03) * 100) / 100,
        observedAt: new Date(Date.now() - rank * 3_600_000).toISOString(), topPercent: top, tier,
      });
    }
    return send({
      code: "RANKING_SUCCESS",
      message: "성공",
      data: {
        meta: {
          population, conditions: { server: q.get("server"), role: "DEALER", className: q.get("className"), activeDays: Number(q.get("activeDays") || 30), itemLevelMin: Number(q.get("itemLevelMin") || 1640), itemLevelMax: null, combatPowerMin: null, combatPowerMax: null, representativeOnly: false },
          aggregatedAt: new Date(Date.now() - 600_000).toISOString(), snapshot: "latest", ruleVersion: "stats-v1", minSample: 30,
          sampleStatus: population >= 30 ? "READY" : "COLLECTING", coverage: { observedCharacters: population, knownCharacters: population * 3, discoveredAccounts: 100 },
        },
        kind: bracelet ? "BRACELET" : "ARK_GRID_GEM", ruleVersion: fresh ? (bracelet ? "bracelet-real-v1" : "ark-grid-real-v1") : "efficiency-v1",
        populationNote: "캐릭터 검색으로 장비를 관측해 효율을 계산한 캐릭터만 순위에 들어갑니다.",
        page, size, rows,
      },
    });
  }
  // Statistics (B-3, backend #100): synthetic but shaped like the real thing.
  // server=니나브 → small sample (COLLECTING everywhere).
  // Class builds (api #468·#470, M12): 블레이드 has a sample, every other class
  // is still collecting. Each section has a hidden part; engravings and
  // bracelet stats count a character in several cells.
  // One character's cells (api #498, M26): 대세블레이드 is the 블레이드 the
  // comparison is drawn against (its cells as the backend reads the character
  // below); 표본밖블레이드 is one under the statistics' item level (outside the
  // sample, no bracelet compared); 상세 is another class; any other name is not cached.
  {
    const cellsPath = /^\/api\/v1\/stats\/classes\/([^/]+)\/builds\/character$/.exec(url.pathname);
    if (cellsPath) {
      const className = decodeURIComponent(cellsPath[1]);
      const who = url.searchParams.get("characterName") ?? "";
      const days = Number(url.searchParams.get("activeDays") || 30);
      const own = { 대세블레이드: ["블레이드", 1700], 표본밖블레이드: ["블레이드", 1660], 상세: ["블래스터", 1780.83] }[who];
      if (!own) return send({ code: "CHARACTER_NOT_CACHED", message: "", data: null }, 404);
      const [characterClass, itemLevel] = own;
      const key = (name) => ({ name });
      const reasons = [
        ...(characterClass !== className ? ["OTHER_CLASS"] : []),
        ...(itemLevel < 1680 ? ["ITEM_LEVEL_OUT_OF_RANGE"] : []),
      ];
      const combo = ["돌격대장", "아드레날린", "원한", "잔재된 기운", "질량 증가"];
      return send({
        code: "STATS_CLASS_BUILDS_SUCCESS",
        message: "ok",
        data: {
          characterName: who, serverName: "아만", className: characterClass, itemLevel,
          observedAt: new Date(Date.now() - 3_600_000).toISOString(), source: "LIVE_CACHE",
          inSample: reasons.length === 0, reasons,
          conditions: { itemLevelMin: 1680, itemLevelMax: null, activeDays: days, braceletItemLevelMin: 1680 },
          cells: {
            classEngravings: key("잔재된 기운"),
            engravingCombos: { engravings: combo },
            engravings: combo.map(key),
            arkPassivePoints: { evolution: { value: 140 }, enlightenment: { value: 98 }, leap: { value: 70 } },
            gems: { damage: [{ value: 9 }], cooldown: [{ value: 10 }] },
            cardSets: { set: "세상을 구하는 빛", pieces: 6, awakening: 30 },
            topStats: { name: "특화", tie: false },
            braceletEligible: itemLevel >= 1680,
            braceletStats: itemLevel >= 1680 ? [key("특화"), key("신속")] : null,
          },
          ruleVersion: "class-builds-v1",
        },
      });
    }
  }
  // 고정 (api #503, M26 stage 2) on the class builds below and their top list:
  // each fix keeps 40% of the sample (3 fixes on 블레이드 still ≥ 30, so the
  // sections stay), an engraving or card set the builds do not list is
  // 400 STATS_UNKNOWN_FIX, more than three fixes 400 INVALID_REQUEST.
  const fixesOf = (q) => {
    const list = [
      ...q.getAll("fixEngraving").map((v) => ["engraving", v]),
      ...["fixCardSet", "fixTopStat", "fixEvolution", "fixEnlightenment", "fixLeap"].flatMap((k) => (q.get(k) ? [[k, q.get(k)]] : [])),
      ...q.getAll("fixBracelet").map((v) => ["bracelet", v]),
    ];
    const known = ["원한", "아드레날린", "돌격대장"];
    const unknown = list.some(([k, v]) => (k === "engraving" && !known.includes(v)) || (k === "fixCardSet" && !["세상을 구하는 빛", "카제로스의 군단장"].includes(v)));
    return { count: list.length, unknown };
  };
  {
    const top = /^\/api\/v1\/stats\/classes\/([^/]+)\/builds\/top$/.exec(url.pathname);
    if (top) {
      const className = decodeURIComponent(top[1]);
      const q = url.searchParams;
      const fixes = fixesOf(q);
      if (fixes.count > 3) return send({ code: "INVALID_REQUEST", message: "", data: null }, 400);
      if (fixes.unknown) return send({ code: "STATS_UNKNOWN_FIX", message: "", data: null }, 400);
      const days = Number(q.get("activeDays") || 30);
      const engraving = q.get("classEngraving");
      const short = className !== "블레이드" || (engraving === "버스트" && days === 7);
      const population = short ? 12 : Math.round(880 * 0.4 ** fixes.count);
      return send({
        code: "STATS_CLASS_BUILDS_SUCCESS",
        message: "ok",
        data: {
          meta: {
            population,
            conditions: { server: null, role: null, className, activeDays: days, itemLevelMin: 1680, itemLevelMax: null, combatPowerMin: null, combatPowerMax: null, representativeOnly: false },
            aggregatedAt: new Date(Date.now() - 600_000).toISOString(),
            snapshot: "latest", ruleVersion: "class-builds-v1", minSample: 30, populationUnit: "CHARACTER",
            sampleStatus: short ? "COLLECTING" : "READY",
            coverage: { observedCharacters: 4200, knownCharacters: 5100, discoveredAccounts: 900 },
          },
          className,
          classEngraving: engraving,
          braceletItemLevelMin: 1680,
          rows: short
            ? []
            : Array.from({ length: 30 }, (_, i) => ({
                rank: i + 1,
                characterName: `상위블레이드${String(i + 1).padStart(2, "0")}`,
                serverName: ["아만", "루페온", "카단"][i % 3],
                itemLevel: 1780 - i * 1.25 - fixes.count,
                combatPower: Math.round((5200 - i * 37.5 - fixes.count * 3) * 100) / 100,
                observedAt: new Date(Date.now() - (i + 1) * 3_600_000).toISOString(),
              })),
        },
      });
    }
  }
  {
    const builds = /^\/api\/v1\/stats\/classes\/([^/]+)\/builds$/.exec(url.pathname);
    if (builds) {
      const className = decodeURIComponent(builds[1]);
      const q = url.searchParams;
      const engraving = q.get("classEngraving");
      const days = Number(q.get("activeDays") || 30);
      const fixes = fixesOf(q);
      if (fixes.count > 3) return send({ code: "INVALID_REQUEST", message: "", data: null }, 400);
      if (fixes.unknown) return send({ code: "STATS_UNKNOWN_FIX", message: "", data: null }, 400);
      const ready = className === "블레이드";
      // 블레이드 · 버스트 · 7일: the chosen engraving is short of 30 (every section empty),
      // the class engravings still come from the whole class sample.
      const small = ready && engraving === "버스트" && days === 7;
      const full = ready && !small;
      const sample = Math.round(
        (small ? 20 : ready ? (engraving === "잔재된 기운" ? 640 : engraving ? 240 : 880) * (days === 7 ? 0.5 : 1) : 12) *
          0.4 ** fixes.count,
      );
      const cell = (name, n, known) => ({ name, count: n, share: Math.round((n / known) * 10000) / 100 });
      const value = (v, n, known) => ({ value: v, count: n, share: Math.round((n / known) * 10000) / 100 });
      const hidden = (count, known) => ({ count, share: count ? Math.round((count / known) * 10000) / 100 : null });
      const empty = { known: 0, hidden: hidden(0, 1), cells: [] };
      const known = sample;
      const data = {
        meta: {
          population: sample,
          conditions: { server: null, role: null, className, activeDays: days, itemLevelMin: 1680, itemLevelMax: null, combatPowerMin: null, combatPowerMax: null, representativeOnly: false },
          aggregatedAt: new Date(Date.now() - 600_000).toISOString(),
          snapshot: "latest", ruleVersion: "class-builds-v1", minSample: 30, populationUnit: "CHARACTER",
          sampleStatus: full ? "READY" : "COLLECTING",
          coverage: { observedCharacters: 4200, knownCharacters: 5100, discoveredAccounts: 900 },
        },
        className,
        classEngraving: engraving,
        classPopulation: ready ? 2480 : 25,
        minCell: 5,
        braceletItemLevelMin: 1680,
        classEngravingStatus: ready ? "READY" : "COLLECTING",
        definitions: {
          classEngravings: "직업 각인별 인원. 직업 각인 필터와 무관하게 직업 전체 표본",
          engravingCombos: "각인 이름 집합이 같은 캐릭터 수",
          engravings: "그 각인을 가진 캐릭터 수 / 각인을 읽은 캐릭터 수(여러 각인에 셈)",
          arkPassivePoints: "진화·깨달음·도약 포인트 값별 인원",
          gems: "4티어 보석(겁화·작열·광휘) 1개 단위, 효과 종류(피해·재사용 대기시간)별 레벨 분포",
          cardSets: "가장 큰 카드 세트의 이름·단계·각성 합계",
          topStats: "전투 특성 6종 중 가장 큰 값(주력 특성)",
          braceletStats: "팔찌에 그 전투 특성 줄이 있는 캐릭터 수(여러 특성에 셈)",
        },
        classEngravings: ready
          ? { known: 880, hidden: hidden(0, 880), cells: [cell("잔재된 기운", 640, 880), cell("버스트", 240, 880)] }
          : empty,
        engravingCombos: full
          ? { known, hidden: hidden(31, known), cells: [
              { engravings: ["돌격대장", "아드레날린", "원한", "잔재된 기운", "질량 증가"], count: Math.round(known * 0.42), share: 42 },
              { engravings: ["기습의 대가", "아드레날린", "원한", "잔재된 기운", "타격의 대가"], count: Math.round(known * 0.21), share: 21 },
            ] }
          : empty,
        engravings: full
          ? { known, hidden: hidden(12, known), cells: [cell("원한", Math.round(known * 0.94), known), cell("아드레날린", Math.round(known * 0.9), known), cell("돌격대장", Math.round(known * 0.5), known)] }
          : empty,
        arkPassivePoints: full
          ? {
              evolution: { known, hidden: hidden(3, known), cells: [value(140, Math.round(known * 0.7), known), value(130, Math.round(known * 0.2), known)] },
              enlightenment: { known, hidden: hidden(0, known), cells: [value(101, Math.round(known * 0.6), known), value(98, Math.round(known * 0.3), known)] },
              leap: { known, hidden: hidden(0, known), cells: [value(70, Math.round(known * 0.8), known)] },
            }
          : { evolution: empty, enlightenment: empty, leap: empty },
        gems: full
          ? {
              damage: { known: known * 6, hidden: hidden(4, known * 6), cells: [value(10, known * 3, known * 6), value(9, known * 2, known * 6)] },
              cooldown: { known: known * 5, hidden: hidden(2, known * 5), cells: [value(10, known * 2, known * 5), value(8, known * 2, known * 5)] },
            }
          : { damage: empty, cooldown: empty },
        cardSets: full
          ? { known, hidden: hidden(9, known), cells: [{ set: "세상을 구하는 빛", pieces: 6, awakening: 30, count: Math.round(known * 0.55), share: 55 }, { set: "카제로스의 군단장", pieces: 6, awakening: null, count: Math.round(known * 0.2), share: 20 }] }
          : empty,
        topStats: full ? { known, ties: 4, hidden: hidden(6, known), cells: [cell("특화", Math.round(known * 0.62), known), cell("치명", Math.round(known * 0.37), known)] } : { known: 0, ties: 0, hidden: hidden(0, 1), cells: [] },
        braceletStats: full ? { known, unread: 7, hidden: hidden(15, known), cells: [cell("특화", Math.round(known * 0.6), known), cell("치명", Math.round(known * 0.5), known)] } : { known: 0, unread: 0, hidden: hidden(0, 1), cells: [] },
      };
      return send({ code: "STATS_CLASS_BUILDS_SUCCESS", message: "ok", data });
    }
  }
  // 전체 인구 (api #788): the weekly snapshot; ?server= scopes classes and levels.
  if (url.pathname === "/api/v1/stats/population") {
    const server = url.searchParams.get("server");
    const servers = [["루페온", 41230], ["카마인", 30210], ["아브렐슈드", 28870], ["카제로스", 26140], ["실리안", 24980], ["카단", 22310], ["아만", 21460], ["니나브", 9820]]
      .map(([name, count]) => ({ name, count }));
    // The scope's people, split over classes and over levels so both sum to it (as the api does).
    const total = server ? (servers.find((s) => s.name === server)?.count ?? 0) : servers.reduce((a, s) => a + s.count, 0);
    const spread = (weights) => {
      const sum = weights.reduce((a, w) => a + w, 0);
      const counts = weights.map((w) => Math.floor((total * w) / sum));
      counts[0] += total - counts.reduce((a, c) => a + c, 0);
      return counts;
    };
    const classNames = ["바드", "버서커", "블래스터", "홀리나이트", "도화가", "소울이터", "슬레이어", "기상술사", "아르카나", "리퍼", "발키리", "창술사", "가디언나이트", "차원술사"];
    const classCounts = spread([213, 152, 148, 139, 128, 121, 116, 99, 91, 88, 84, 76, 61, 33]);
    const classes = classNames.map((name, i) => ({ name, count: classCounts[i] }));
    // 10-level buckets from 1100 (roster-only characters) to 1780, a gap at 1300~1400.
    const froms = [];
    for (let from = 1100; from < 1780; from += 10) if (from < 1300 || from >= 1400) froms.push(from);
    const levelCounts = spread(froms.map((from) => (from >= 1640 ? 2600 - Math.abs(from - 1710) * 30 : 120)));
    const levels = froms.map((from, i) => ({ from, to: from + 10, count: levelCounts[i] }));
    return send({ code: "STATS_POPULATION_SUCCESS", message: "성공", data: { snapshotDate: "2026-10-31", server, total, servers, classes, levels } });
  }
  if (url.pathname.startsWith("/api/v1/stats/")) {
    const q = url.searchParams;
    const small = q.get("server") === "니나브";
    const scale = small ? 0.001 : q.get("activeDays") === "7" ? 0.4 : q.get("activeDays") === "90" ? 1.6 : 1;
    const minLevel = Number(q.get("itemLevelMin") || 1640);
    const conditions = {
      server: q.get("server"), role: q.get("role"), className: null, activeDays: Number(q.get("activeDays") || 30),
      itemLevelMin: minLevel, itemLevelMax: q.get("itemLevelMax") ? Number(q.get("itemLevelMax")) : null,
      combatPowerMin: null, combatPowerMax: null, representativeOnly: q.get("representativeOnly") === "true",
    };
    const classes = [
      ["바드", 9120, 0.82], ["홀리나이트", 6210, 0.74], ["도화가", 5880, 0.79], ["발키리", 4120, 0.68],
      ["블래스터", 6120, 0], ["소울이터", 5410, 0], ["버서커", 5230, 0], ["슬레이어", 4980, 0], ["기상술사", 4710, 0],
      ["스카우터", 4400, 0], ["아르카나", 4210, 0], ["데빌헌터", 3990, 0], ["리퍼", 3870, 0], ["창술사", 3720, 0],
      ["워로드", 3610, 0], ["인파이터", 3400, 0], ["건슬링어", 3310, 0], ["디스트로이어", 3010, 0], ["소서리스", 2950, 0],
      ["배틀마스터", 2890, 0], ["서머너", 2610, 0], ["블레이드", 2480, 0], ["데모닉", 2360, 0], ["호크아이", 2210, 0],
      ["스트라이커", 2080, 0], ["브레이커", 1720, 0], ["환수사", 25, 0],
    ].map(([className, n, sup], i) => {
      const count = Math.max(small ? 3 : 25, Math.round(n * scale));
      const ready = count >= 30;
      const base = 3000 + (i % 7) * 40 - (sup ? 300 : 0);
      return {
        className, count, share: 0, dealers: Math.round(count * (1 - sup)), supports: Math.round(count * sup), unknownRole: 0,
        supportShare: sup ? Math.round(sup * 10000) / 100 : null,
        itemLevelMean: ready ? Math.round((1712 + (i % 5) * 3.1) * 100) / 100 : null,
        gemMeanLevel: ready ? Math.round((8.2 + (i % 4) * 0.2) * 10) / 10 : null,
        combatPower: ready ? { p10: base - 520, p25: base - 260, p50: base, p75: base + 280, p90: base + 610 } : null,
        sampleStatus: ready ? "READY" : "COLLECTING",
      };
    });
    const population = classes.reduce((a, c) => a + c.count, 0);
    for (const c of classes) c.share = Math.round((c.count / population) * 10000) / 100;
    const meta = {
      population, conditions, aggregatedAt: new Date(Date.now() - 600_000).toISOString(), snapshot: "latest", ruleVersion: "stats-v1",
      minSample: 30, sampleStatus: population >= 30 ? "READY" : "COLLECTING", populationUnit: "CHARACTER",
      coverage: { observedCharacters: population + 120, knownCharacters: population + 4000, discoveredAccounts: Math.round(population / 4) },
    };
    const view = url.pathname.slice("/api/v1/stats/".length);
    const ok = (code, data) => send({ code, message: "성공", data: { meta, ...data } });
    // 보석 레벨 분포 (api #782): 12 fixed bins summing to gemSample (93% of the sample, as the summary says).
    if (view === "gem-levels") {
      const gemSample = Math.round(population * 0.93);
      const weights = [1, 1, 1, 2, 3, 5, 8, 12, 16, 20, 18, 13];
      const sum = weights.reduce((a, w) => a + w, 0);
      const counts = weights.map((w) => Math.floor((gemSample * w) / sum));
      counts[9] += gemSample - counts.reduce((a, c) => a + c, 0);
      const bins = counts.map((count, i) => ({ from: i === 0 ? null : 4.5 + i * 0.5, to: i === 11 ? null : 5 + i * 0.5, count }));
      return ok("STATS_GEM_LEVELS_SUCCESS", { gemSample, bins });
    }
    // 레벨별 전투력 (api #784): 5-level buckets with people, ascending; under 30 → no median. Counts sum to population.
    if (view === "level-combat-power") {
      // The ends are a handful of people (no median there), the rest share the sample.
      const weights = [0, 3, 8, 14, 20, 24, 22, 17, 11, 6, 3, 0];
      const sum = weights.reduce((a, w) => a + w, 0);
      const ends = Math.min(17, population);
      const counts = weights.map((w) => Math.floor(((population - ends) * w) / sum));
      counts[0] = Math.min(12, ends);
      counts[11] = ends - counts[0];
      counts[5] += population - counts.reduce((a, c) => a + c, 0);
      const buckets = counts
        .map((count, i) => ({ from: 1660 + i * 5, to: 1665 + i * 5, count, median: count >= 30 ? 2400 + i * 95 : null }))
        .filter((b) => b.count > 0);
      return send({ code: "STATS_LEVEL_COMBAT_POWER_SUCCESS", message: "성공", data: { meta: { ...meta, population }, buckets } });
    }
    if (view === "summary") {
      const supports = classes.reduce((a, c) => a + c.supports, 0);
      const dealers = population - supports;
      return ok("STATS_SUMMARY_SUCCESS", {
        itemLevelMean: small ? 1688.4 : 1714.52, itemLevelMedian: small ? 1684.5 : 1712.5, combatPowerMedian: small ? 2610 : 3058, combatPowerP90: small ? 2990 : 3712,
        dealers, supports, unknownRole: 0, supportShare: Math.round((supports / Math.max(1, dealers + supports)) * 10000) / 100,
        gemMeanLevel: small ? 7.6 : 8.4, gemSample: Math.round(population * 0.93),
      });
    }
    if (view === "classes") {
      // 구성 (api #779): support-capable classes split by role, every other class a dealer; sums to population.
      const supportClasses = classes.filter((c) => c.supportShare != null);
      const composition = {
        dealer: classes.filter((c) => c.supportShare == null).reduce((a, c) => a + c.count, 0),
        supportClassDealer: supportClasses.reduce((a, c) => a + c.dealers, 0),
        support: supportClasses.reduce((a, c) => a + c.supports, 0),
        unknownRole: supportClasses.reduce((a, c) => a + c.unknownRole, 0),
      };
      return ok("STATS_CLASSES_SUCCESS", { rows: classes, composition });
    }
    // Best combat power (api #477, L5): the classes' spread lifted a little
    // (best ≥ current), 95% of each class has a best seen; 니나브 all short.
    if (view === "best-combat-power") {
      const best = (count, p) => {
        const ready = count >= 30 && p;
        const lift = (v) => Math.round((v + 140) * 100) / 100;
        return {
          count,
          mean: ready ? lift(p.p50 + 20) : null,
          max: ready ? lift(p.p90 + 900) : null,
          percentiles: ready ? { p10: lift(p.p10), p25: lift(p.p25), p50: lift(p.p50), p75: lift(p.p75), p90: lift(p.p90) } : null,
          sampleStatus: ready ? "READY" : "COLLECTING",
        };
      };
      const rows = classes.map((c) => ({ className: c.className, value: best(Math.round(c.count * 0.95), c.combatPower) }));
      const counted = rows.reduce((a, r) => a + r.value.count, 0);
      return ok("STATS_BEST_COMBAT_POWER_SUCCESS", {
        overall: small ? best(24, null) : best(counted, { p10: 2480, p25: 2760, p50: 3058, p75: 3340, p90: 3712 }),
        classes: rows.sort((a, b) => b.value.count - a.value.count || a.className.localeCompare(b.className, "ko")),
      });
    }
    if (view === "servers") {
      const names = ["루페온", "실리안", "아만", "아브렐슈드", "카단", "카마인", "카제로스", "니나브"];
      const weights = [0.24, 0.12, 0.14, 0.11, 0.1, 0.1, 0.13, 0.06];
      return ok("STATS_SERVERS_SUCCESS", {
        rows: names.map((serverName, i) => {
          // 니나브 stays under the sample floor so the "표본 부족" state shows.
          const count = serverName === "니나브" ? 24 : Math.round(population * weights[i]);
          return { serverName, count, share: weights[i] * 100, itemLevelMedian: 1709 + i * 1.5, combatPowerMedian: 3010 + i * 12, knownCharacters: count * 3, rosters: Math.round(count / 5), sampleStatus: count >= 30 ? "READY" : "COLLECTING" };
        }),
      });
    }
    if (view === "distribution") {
      const metric = q.get("metric");
      if (metric !== "ITEM_LEVEL" && metric !== "COMBAT_POWER") return send({ code: "INVALID_REQUEST", message: "x" }, 400);
      const width = Number(q.get("width") || (metric === "ITEM_LEVEL" ? 10 : 100));
      // 카제로스 is a wide sample (A5): 전투력 1,200 ~ 10,700 in 100s, past 40 bars.
      const wide = metric === "COMBAT_POWER" && q.get("server") === "카제로스";
      const [lo, hi, mid, sd] = metric === "ITEM_LEVEL" ? [minLevel, 1780, 1712, 25] : wide ? [1200, 10700, 5000, 1800] : [2000, 4600, 3060, 420];
      const bins = [];
      for (let from = Math.floor(lo / width) * width; from < hi; from += width) {
        const x = from + width / 2;
        bins.push({ from, to: from + width, count: Math.round(population * (width / (sd * 2.5066)) * Math.exp(-((x - mid) ** 2) / (2 * sd * sd))) });
      }
      const total = bins.reduce((a, b) => a + b.count, 0);
      let percentileOf = null;
      if (q.get("percentileOf")) {
        const value = Number(q.get("percentileOf"));
        const above = bins.filter((b) => b.from >= value).reduce((a, b) => a + b.count, 0);
        const rank = Math.max(1, above);
        const top = Math.round((rank / total) * 10000) / 100;
        const tier = top <= 1 ? "TOP1" : top <= 5 ? "TOP5" : top <= 10 ? "TOP10" : top <= 25 ? "TOP25" : top <= 50 ? "TOP50" : "REST";
        percentileOf = { value, rank, total, topPercent: top, tier };
      }
      return ok("STATS_DISTRIBUTION_SUCCESS", { metric, width, bins: bins.filter((b) => b.count > 0), percentileOf });
    }
    return send({ code: "INVALID_REQUEST", message: "x" }, 400);
  }
  // Card record refill (backend #138): POST, ~2 s; 쿨다운 → 429 cooldown.
  if (url.pathname === "/api/v1/characters/card-collection/refresh" && req.method === "POST") {
    const who = url.searchParams.get("characterName") ?? "";
    if (who === "쿨다운")
      return send({ code: "CARD_COLLECTION_REFRESH_COOLDOWN", message: "private" }, 429, { "Retry-After": "420" });
    await new Promise((resolve) => setTimeout(resolve, 2000));
    return send({
      code: "CHARACTER_CARD_COLLECTION_REFRESH_SUCCESS",
      message: "성공",
      data: { rosterCharacters: 14, refreshed: 11, skipped: 1, failed: 1, remaining: 1, nextAvailableAt: new Date(Date.now() + 600_000).toISOString() },
    });
  }
  if (url.pathname === "/api/v1/characters/views") {
    const who = url.searchParams.get("characterName");
    if (who === "기록끔") return send({ code: "CHARACTER_VIEWS_DISABLED" }, 503);
    const length = Number(url.searchParams.get("days") || 112);
    const today = new Date(Date.now() + 9 * 3_600_000);
    const days = Array.from({ length }, (_, i) => {
      const date = new Date(today.getTime() - (length - 1 - i) * 86_400_000).toISOString().slice(0, 10);
      // Deterministic, weekly-ish pattern with quiet stretches.
      const count = i % 9 === 0 ? 0 : ((i * 37) % 11) * (i > length - 30 ? 2 : 1) % 9;
      return { date, count };
    });
    const rangeTotal = days.reduce((sum, d) => sum + d.count, 0);
    return send({
      code: "CHARACTER_VIEWS_SUCCESS",
      message: "성공",
      data: { characterName: who, timezone: "Asia/Seoul", from: days[0].date, to: days.at(-1).date, days, rangeTotal, total: rangeTotal + 184 },
    });
  }
  // Remaining official tooltip lines (backend #227), keyed to the search
  // response's equipment order. "툴팁캐시없음" has no cache (404).
  // Official armory page details (backend draft 19:58): on for 상세 (the
  // mock skills' tripods with levels and a skill code), off (200, all null)
  // for everyone else, as the backend answers with its flag off.
  if (url.pathname === "/api/v1/characters/armory-page") {
    const who = url.searchParams.get("characterName") ?? "";
    if (who === "툴팁캐시없음") return send({ code: "CHARACTER_NOT_CACHED", message: "no cache" }, 404);
    const on = who === "상세";
    // api #545's shape: no skills and no skillCode (the skill code has its own route).
    if (who === "상세서포터")
      return send({
        code: "CHARACTER_ARMORY_PAGE_SUCCESS",
        message: "성공",
        data: { characterName: who, enabled: true, source: "공식 전투정보실 페이지", fetchedAt: "2026-10-18T03:00:00Z", lifeSkills: [{ name: "채집", level: 70 }] },
      });
    return send({
      code: "CHARACTER_ARMORY_PAGE_SUCCESS",
      message: "성공",
      data: on
        ? {
            characterName: who,
            enabled: true,
            source: "공식 전투정보실 페이지",
            fetchedAt: "2026-10-11T10:00:00Z",
            skills: [
              { name: "합성 포격", tripods: [{ tier: 0, slot: 1, name: "기동 포격", level: 5 }, { tier: 1, slot: 2, name: "연발 포격", level: 4 }, { tier: 2, slot: 1, name: "화약 추가", level: 1 }] },
              { name: "합성 화염", tripods: [{ tier: 0, slot: 2, name: "장전", level: 5 }] },
            ],
            skillCode: "MOCK-SKILL-CODE-1234",
            lifeSkills: [{ name: "채집", level: 70, grade: null }],
          }
        : { characterName: who, enabled: false, source: null, fetchedAt: null, skills: null, skillCode: null, lifeSkills: null },
    });
  }
  // Roster ranking (backend #298): three rosters, the last one short of six
  // characters (usedCharacters 4 of 4), values by basis and aggregate.
  // Guild tab (api #472, L36·K28·M10): 합성길드 has 12 members seen in 30 days
  // (7 days 6, 90 days 14, the 상세 character among them), 작은길드 is SMALL
  // (3), any other guild has none seen (404).
  {
    const guildPath = /^\/api\/v1\/guilds\/([^/]+)\/([^/]+)$/.exec(url.pathname);
    if (guildPath && guildPath[1] !== "popular") {
      const serverName = decodeURIComponent(guildPath[1]);
      const guildName = decodeURIComponent(guildPath[2]);
      const days = Number(url.searchParams.get("activeDays") || 30);
      const size = guildName === "합성길드" ? (days === 7 ? 6 : days === 90 ? 14 : 12) : guildName === "작은길드" ? 3 : 0;
      if (!size) return send({ code: "STATS_GUILD_NOT_OBSERVED", message: "", data: null }, 404);
      const classes = ["바드", "블레이드", "버서커", "소서리스", "건슬링어", "홀리나이트"];
      const grades = ["길드장", "부길드장", "길드원"];
      const members = Array.from({ length: size }, (_, i) => ({
        characterName: i === 0 ? "상세" : `합성길드원${i}`,
        className: classes[i % classes.length],
        itemLevel: Math.round((1745 - i * 7.5) * 100) / 100,
        combatPower: i % 4 === 3 ? null : Math.round((2420 - i * 61.3) * 100) / 100,
        guildMemberGrade: i === 0 ? "길드장" : i < 3 ? "부길드장" : i === size - 1 ? null : grades[2],
        observedAt: new Date(Date.UTC(2026, 9, 13 - (i % 5), 3, 0)).toISOString(),
        // api #494: one roster of three (the 상세 character's), one of two, the
        // rest alone; the last one's roster is not known.
        rosterGroup: i < 3 ? 1 : i < 5 ? 2 : i === size - 1 ? null : i - 2,
      }));
      const levels = members.map((m) => m.itemLevel).sort((a, b) => a - b);
      const powers = members.map((m) => m.combatPower).filter((v) => v != null).sort((a, b) => a - b);
      const avg = (list) => Math.round((list.reduce((a, b) => a + b, 0) / list.length) * 100) / 100;
      const median = (list) => {
        const mid = Math.floor(list.length / 2);
        return Math.round((list.length % 2 ? list[mid] : (list[mid - 1] + list[mid]) / 2) * 100) / 100;
      };
      const bins = (list, width) => {
        const out = new Map();
        for (const v of list) {
          const from = Math.floor(v / width) * width;
          out.set(from, (out.get(from) ?? 0) + 1);
        }
        return [...out.entries()].sort((a, b) => a[0] - b[0]).map(([from, count]) => ({ from, count }));
      };
      const counts = new Map();
      for (const m of members) counts.set(m.className, (counts.get(m.className) ?? 0) + 1);
      return send({
        code: "GUILD_DETAIL_SUCCESS",
        message: "ok",
        data: {
          meta: {
            memberCount: size, sampleStatus: size < 5 ? "SMALL" : "READY", minMembers: 5, activeDays: days,
            aggregatedAt: new Date(Date.now() - 600_000).toISOString(), ruleVersion: "guild-detail-v1",
          },
          serverName,
          guildName,
          summary: {
            itemLevelAvg: avg(levels), itemLevelMedian: median(levels), itemLevelMax: levels.at(-1), itemLevelMin: levels[0],
            combatPowerAvg: powers.length ? avg(powers) : null, combatPowerMedian: powers.length ? median(powers) : null,
            combatPowerCount: powers.length,
          },
          classes: [...counts.entries()]
            .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "ko"))
            .map(([className, count]) => ({ className, count, share: Math.round((count / size) * 10000) / 100 })),
          itemLevelBins: bins(levels, 10),
          combatPowerBins: bins(powers, 100),
          members,
        },
      });
    }
  }
  // Guild ranking (api #302): guilds of observed members; 아만 differs so a
  // server change brings other rows (A7 table widths).
  if (url.pathname === "/api/v1/rankings/guilds") {
    const server = url.searchParams.get("server");
    // Name search (api #466): matching rows keep their overall rank; "빠진" matches
    // two guilds left out for too few members seen.
    const guild = url.searchParams.get("guild");
    // CP_AVG (api #589): the item level 1750+ members' combat power average; a
    // guild with none of them (작은길드, 짧은길드) is null, last, sharing the last rank.
    const sort = url.searchParams.get("sort") ?? "AVG";
    const guilds = (server === "아만"
      ? [["합성길드아만", "아만", 9, 1702.35, 8, 3010.5, 4, 3105.2], ["짧은길드", "아만", 6, 1688, 0, null, 0, null]]
      : [["합성길드", "루페온", 24, 1731.12, 20, 3180.29, 15, 3402.18], ["두번째길드", "루페온", 12, 1712.5, 12, 3050.4, 8, 3221.6], ["작은길드", "카단", 5, 1690.4, 2, 2890.75, 0, null]]
    ).map(([guildName, serverName, memberCount, avg, cpCount, cpAvg, topCount, topAvg]) => ({
      serverName, guildName, memberCount,
      itemLevelAvg: avg,
      itemLevelSum: Math.round(avg * memberCount * 100) / 100,
      combatPowerAvg: cpAvg, combatPowerCount: cpCount,
      combatPowerAvgTop: topAvg, combatPowerTopCount: topCount,
      combatPowerTotal: cpAvg == null ? null : Math.round(cpAvg * cpCount * 100) / 100,
    }));
    const value = (row) =>
      ({ AVG: row.itemLevelAvg, SUM: row.itemLevelSum, CP_AVG: row.combatPowerAvgTop, CP_SUM: row.combatPowerTotal })[sort] ?? null;
    guilds.sort((a, b) => (value(b) ?? -Infinity) - (value(a) ?? -Infinity));
    const valued = guilds.filter((row) => value(row) != null).length;
    return send({
      code: "GUILD_RANKING_SUCCESS",
      message: "ok",
      data: {
        meta: {
          population: server === "아만" ? 12 : 318,
          conditions: { server, role: null, className: null, activeDays: 30, itemLevelMin: 1640, itemLevelMax: null, combatPowerMin: null, combatPowerMax: null, representativeOnly: false },
          aggregatedAt: "2026-10-11T07:00:00Z",
          snapshot: "latest",
          ruleVersion: "stats-v1",
          minSample: 30,
          sampleStatus: server === "아만" ? "COLLECTING" : "READY",
          coverage: { observedCharacters: 4200, knownCharacters: 5100, discoveredAccounts: 900 },
          populationUnit: "GUILD",
        },
        sort, page: 1, size: 50, minMembers: 5, excludedGuilds: server === "아만" ? 3 : 41,
        ...(guild
          ? {
              matchCount: guilds.filter((row) => row.guildName.toLowerCase().includes(guild.toLowerCase())).length,
              excludedMatches: guild === "빠진" ? 2 : 0,
            }
          : { matchCount: null, excludedMatches: null }),
        rows: guilds
          .map((row, i) => ({ rank: value(row) == null ? valued + 1 : i + 1, ...row }))
          .filter((row) => !guild || row.guildName.toLowerCase().includes(guild.toLowerCase()))
          // One page holds every guild here: a later page is empty.
          .filter(() => Number(url.searchParams.get("page") ?? 1) <= 1),
      },
    });
  }
  // Title equip shares (api #314): the roster title names of the 상세 mock,
  // fewer rosters on 아만 (a small sample there).
  // Stored days of the title shares (칭호 contract v1.1): newest first.
  if (url.pathname === "/api/v1/titles/equipped/dates")
    return send({ code: "TITLE_EQUIP_DATES_SUCCESS", message: "ok", data: { dates: ["2026-11-09", "2026-11-08", "2026-11-07"] } });
  if (url.pathname === "/api/v1/titles/equipped") {
    const server = url.searchParams.get("server");
    const date = url.searchParams.get("date");
    // v1.2: a stored day is per server (or all) and 30 days only; a day with no record is 404.
    if (date && (url.searchParams.get("activeDays") ?? "30") !== "30")
      return send({ code: "INVALID_REQUEST", message: "date goes with 30 days only", data: null }, 400);
    if (date && !["2026-11-09", "2026-11-08", "2026-11-07"].includes(date))
      return send({ code: "TITLE_SNAPSHOT_NOT_FOUND", message: "no snapshot", data: null }, 404);
    const population = server === "아만" ? 24 : 1240;
    // Older days hold fewer rosters (a small, steady rise to today).
    const back = date ? ["2026-11-09", "2026-11-08", "2026-11-07"].indexOf(date) + 1 : 0;
    // Grade, variant parent and 획득 조건 as in the title table's public draft (11-08,
    // text copied exactly); null = not in it. The table names variants only by a
    // sub-row label, so the variant here carries no 획득 조건 of its own.
    const catalog = {
      "빛을 꺼트리는 자": ["희귀", null, "카멘을 처치한다"],
      "별을 제패한 자": ["전설", null, "카멘을 처치한다"],
      "뇌전의 군주": ["전설", null, "카제로스 레이드 익스트림 3막을 나이트메어 난이도로 처음 클리어한다"],
      "뇌전의 군주 (첫 주 클리어)": ["전설", "뇌전의 군주", null],
      "심연의 끝을 마주한 자": ["유물", null, "익스트림 3막과 종막을 나이트메어 난이도로 모두 클리어한다(업적 보상)"],
      "카제로스 The 1st": ["고대", null, "카제로스 The FIRST 이벤트 1위 공격대"],
    };
    const rows = [
      ["빛을 꺼트리는 자", 400],
      ["에키드나를 쓰러뜨린 자", 310],
      ["뇌전의 군주", 96],
      ["뇌전의 군주 (첫 주 클리어)", 18],
      ["심연의 끝을 마주한 자", 41],
      ["별을 제패한 자", 12],
      ["카제로스 The 1st", 8],
      ["합성 칭호", 0],
    ]
      .map(([title, n]) => ({ title, equippedRosters: Math.max(0, (server === "아만" ? Math.round(n / 50) : n) - back * Math.round(n / 20)) }))
      .map((row) => ({ ...row, equippedPercent: Math.round((row.equippedRosters / population) * 10000) / 100 }))
      .map((row) => {
        const [grade, parentTitle, condition] = catalog[row.title] ?? [null, null, null];
        return { ...row, grade, parentTitle, condition };
      })
      // api #697: ever seen wearing it (a lower bound of owning it); under 30
      // characters the sample is not ready (별을 제패한 자 here).
      .map((row) => {
        const observedRosters = Math.round(row.equippedRosters * 1.2);
        return {
          ...row,
          observedRosters,
          observedPercent: Math.round((observedRosters / population) * 10000) / 100,
          newRosters30d: Math.round(observedRosters / 10),
          observedCharacters: observedRosters,
          sampleReady: observedRosters >= 30,
        };
      })
      .filter((row) => row.equippedRosters > 0);
    return send({
      code: "TITLE_EQUIP_SUCCESS",
      message: "ok",
      data: {
        meta: {
          population,
          conditions: { server, role: null, className: null, activeDays: Number(url.searchParams.get("activeDays") ?? 30), itemLevelMin: 0, itemLevelMax: null, combatPowerMin: null, combatPowerMax: null, representativeOnly: false },
          aggregatedAt: "2026-10-11T07:00:00Z",
          snapshot: "latest",
          ruleVersion: "stats-v1",
          minSample: 30,
          sampleStatus: population < 30 ? "COLLECTING" : "READY",
          coverage: { observedCharacters: 5200, knownCharacters: 6100, discoveredAccounts: population },
          populationUnit: "ROSTER",
        },
        title: url.searchParams.get("title"),
        snapshotDate: date,
        titles: rows,
      },
    });
  }
  if (url.pathname === "/api/v1/rankings/rosters") {
    const basis = url.searchParams.get("basis") ?? "ITEM_LEVEL";
    const aggregate = url.searchParams.get("aggregate") ?? "TOP6_AVG";
    const base = basis === "COMBAT_POWER" ? 3200 : 1720;
    const rosters = [
      ["합성원정대", "루페온", "바드", 8, 0],
      ["상세", "루페온", "블래스터", 7, -40],
      ["작은원정대", "아만", "블레이드", 4, -90],
    ];
    const rows = rosters.map(([name, server, cls, count, delta], i) => {
      const members = Array.from({ length: count }, (_, k) => ({
        characterName: k === 0 ? name : `${name}${k + 1}`,
        className: k === 0 ? cls : "버서커",
        value: Math.round((base + delta - k * 12) * 100) / 100,
      }));
      const used = aggregate === "ALL_AVG" ? count : Math.min(6, count);
      const top = members.slice(0, used).map((m) => m.value);
      const sum = top.reduce((a, b) => a + b, 0);
      return {
        rank: i + 1,
        serverName: server,
        characterName: name,
        imageUrl: "https://cdn-lostark.game.onstove.com/armory/5/1f61ab26ba20544608685989f1c415e19ae64e362888e9766b76dd2cb54540d5.jpg",
        className: cls,
        itemLevel: 1720 + delta,
        combatPower: 3200 + delta,
        characterCount: count,
        usedCharacters: used,
        value: Math.round((aggregate === "TOP6_SUM" ? sum : sum / used) * 100) / 100,
        composition: members.slice(0, used),
      };
    });
    return send({
      code: "ROSTER_RANKING_SUCCESS",
      message: "ok",
      data: {
        meta: {
          population: 1240,
          conditions: { server: url.searchParams.get("server"), role: null, className: null, activeDays: 30, itemLevelMin: 1640, itemLevelMax: null, combatPowerMin: null, combatPowerMax: null, representativeOnly: false },
          aggregatedAt: "2026-10-11T07:00:00Z",
          snapshot: "latest",
          ruleVersion: "stats-v1",
          minSample: 30,
          sampleStatus: "READY",
          coverage: { observedCharacters: 6200, knownCharacters: 7400, discoveredAccounts: 1240 },
          populationUnit: "ROSTER",
        },
        basis,
        aggregate,
        page: 1,
        size: 50,
        excludedRosters: 2,
        rows,
      },
    });
  }
  // Collectible ranking (backend #295/#304, K33): three rosters; unit=CHARACTER
  // lists each 상세 roster character with the roster value.
  if (url.pathname === "/api/v1/rankings/collectibles") {
    const unit = url.searchParams.get("unit") ?? "ROSTER";
    const kinds = (done) => [
      { type: "모코코 씨앗", point: done ? 1569 : 1402, maxPoint: 1569 },
      { type: "섬의 마음", point: done ? 100 : 87, maxPoint: 100 },
      { type: "거인의 심장", point: 15, maxPoint: 15 },
    ];
    const roster = (rank, characterName, serverName, className, itemLevel, characterCount, done) => {
      const types = kinds(done);
      const point = types.reduce((a, t) => a + t.point, 0);
      const maxPoint = types.reduce((a, t) => a + t.maxPoint, 0);
      return { rank, serverName, characterName, className, imageUrl: "https://cdn-lostark.game.onstove.com/armory/5/1f61ab26ba20544608685989f1c415e19ae64e362888e9766b76dd2cb54540d5.jpg", itemLevel, characterCount, progressPercent: Math.round((point / maxPoint) * 10000) / 100, point, maxPoint, observedAt: "2026-10-11T07:00:00Z", types };
    };
    const rosters = [roster(1, "합성원정대", "루페온", "바드", 1740, 8, true), roster(2, "상세", "아만", "블래스터", 1780.83, 7, false), roster(3, "작은원정대", "아만", "블레이드", 1690, 4, false)];
    const rows = unit === "CHARACTER" ? [rosters[1], { ...rosters[1], characterName: "상세서포터", className: "바드", itemLevel: 1712.5 }] : rosters;
    return send({
      code: "COLLECTIBLE_RANKING_SUCCESS",
      message: "ok",
      data: {
        meta: {
          population: unit === "CHARACTER" ? 4210 : 1240,
          conditions: { server: url.searchParams.get("server"), role: null, className: null, activeDays: Number(url.searchParams.get("activeDays") ?? 30), itemLevelMin: 1640, itemLevelMax: null, combatPowerMin: null, combatPowerMax: null, representativeOnly: false },
          aggregatedAt: "2026-10-11T07:00:00Z",
          snapshot: "latest",
          ruleVersion: "stats-v1",
          minSample: 30,
          sampleStatus: "READY",
          coverage: { observedCharacters: 6200, knownCharacters: 7400, discoveredAccounts: 1240 },
          populationUnit: unit,
        },
        unit,
        page: 1,
        size: 50,
        rows,
      },
    });
  }
  if (url.pathname === "/api/v1/characters/item-tooltips") {
    const who = url.searchParams.get("characterName") ?? "";
    if (who === "툴팁캐시없음") return send({ code: "CHARACTER_NOT_CACHED", message: "no cache" }, 404);
    const equipment = read("character-full-data.json").loadout.equipment.map((item, index) => ({
      index,
      type: item.type,
      extraLines: ["분해불가", "[제작] 대도시", "내구도 61 / 66"],
    }));
    // 무력화 count (#2111 P3): STAGGER_MANY's 12 skills, 11 with a '무력화' line (a two-digit count); STAGGER_OLD the same
    // skills as an older cache sends them (info lines empty).
    const skills = [STAGGER_MANY, STAGGER_OLD].includes(who)
      ? staggerSkills().map((skill, i) => ({
          name: skill.name,
          titleLines: [],
          runeExtraLines: [],
          tripodOptions: [],
          infoLines: who === STAGGER_OLD ? [] : ["PvE", "스킬 레벨 10", ...(i < 11 ? ["무력화 : 중"] : []), "공격 타입 : 백 어택"],
        }))
      : [];
    return send({
      code: "CHARACTER_ITEM_TOOLTIPS_SUCCESS",
      message: "성공",
      data: { characterName: who, hidden: false, fetchedAt: new Date().toISOString(), equipment, gems: [], cards: [], skills },
    });
  }
  if (url.pathname !== "/api/v1/characters/search") return send({}, 404);
  const name = url.searchParams.get("characterName");
  counts[name] = (counts[name] || 0) + 1;
  // '느린답…' (web #1959): a slow backend, 1.8 s per answer — past the simulator page's 1.2 s server wait and well inside
  // the 2.5 s it had before, so the first HTML alone tells the two apart (no wall-clock bound in the test).
  if (name?.startsWith("느린답")) await new Promise((done) => setTimeout(done, 1800));
  const errors = {
    미존재: [404, "CHARACTER_NOT_FOUND"],
    제한: [429, "LOST_ARK_RATE_LIMITED"],
    과다: [429, "CLIENT_RATE_LIMITED"],
    오류: [502, "LOST_ARK_API_ERROR"],
    설정: [503, "LOST_ARK_NOT_CONFIGURED"],
    시간초과: [504, "LOST_ARK_API_TIMEOUT"],
  };
  const error =
    name === "갱신실패" && counts[name] > 1
      ? [502, "LOST_ARK_API_ERROR"]
      : errors[name];
  if (error)
    return send(
      { code: error[1], message: "private upstream detail" },
      error[0],
      error[0] === 429 ? { "Retry-After": name === "과다" ? "30" : "2" } : {},
    );
  if (name === "잘못된응답") return send({ data: "wrong" });
  if (name === "로딩")
    await new Promise((resolve) => setTimeout(resolve, 1500));
  // The loading-screen cut sweep waits for hydration, then cuts for a while: 1.5 s could end the screen
  // under it (codex #1622 P2), so its own name answers much later.
  if (name === "로딩긴")
    await new Promise((resolve) => setTimeout(resolve, 8000));
  let envelope = {
    code: "CHARACTER_SEARCH_SUCCESS",
    message: "성공",
    data: read("character-full-data.json"),
  };
  if (name === "부분") envelope = read("character-partial.json");
  if (name === "빈목록") envelope = read("observation-gems-items-empty.json");
  if (name === "미제공") envelope = read("observation-gems-items-null.json");
  envelope.data.characterName = name;
  // Multi-search (web #611): 비교1…비교6 differ in level, power, class and
  // gear so the comparison has a best value and a sort to show.
  const compare = /^비교([1-6])$/.exec(name);
  if (compare) {
    const n = Number(compare[1]);
    const d = envelope.data;
    d.itemLevel = 1680 + n * 12.5;
    d.combatPower = n === 4 ? null : 2000 + n * 350.25;
    d.className = ["바드", "블래스터", "버서커", "소서리스", "도화가", "슬레이어"][n - 1];
    d.analysis.position = n === 1 || n === 5 ? "SUPPORT" : "DEALER";
    d.analysis.equipment.minRefineLevel = 17 + n;
    d.analysis.equipment.maxRefineLevel = 19 + n;
    d.analysis.equipment.averageQuality = 70 + n * 4.5;
    d.analysis.gems.averageLevel = 6 + n * 0.5;
    d.analysis.gems.count = 11;
    d.loadout.engravings.arkPassiveEffects = ["원한", "아드레날린", "예리한 둔기", "돌격대장", "질량 증가"]
      .slice(0, 3 + (n % 3))
      .map((engraving, i) => ({ name: engraving, grade: "유물", level: (n + i) % 5, abilityStoneLevel: null, description: null }));
    d.loadout.arkPassive.points = [
      { name: "진화", value: 100 + n * 4, description: null },
      { name: "깨달음", value: 80 + n * 4, description: null },
      { name: "도약", value: 50 + n * 4, description: null },
    ];
  }
  if (["전투력계산", ARM_GUARD_UNREAD, "전투력계산저재련", "스펙업무기재련", "스펙순서연마", ...ARMOR_GATE_NAMES, UPGRADE_WEAPON, ESTHER_WEAPON].includes(name)) withSimulatorGear(envelope.data);
  if ([UPGRADE_WEAPON, ESTHER_WEAPON].includes(name)) withUpgradeWeapon(envelope.data, name);
  if (name === "전투력코어도약") withArkSimulator(envelope.data);
  if (name === GEM_SWAP || name === GUARDED) withGemSwap(envelope.data);
  if (name === AVATAR_NAME) envelope.data.avatarGrades = AVATAR_ROWS.map((row) => ({ ...row }));
  if (name === AVATAR_ONE_PIECE) envelope.data.avatarGrades = AVATAR_ONE_PIECE_ROWS.map((row) => ({ ...row }));
  if (name === AVATAR_UNREAD) envelope.data.avatarGrades = AVATAR_UNREAD_ROWS.map((row) => ({ ...row }));
  // The guard holds the grid's real efficiency too (the simulator's '지금 아크 그리드 효율' line).
  if (name === GUARDED) envelope.data.arkGridEfficiency.real = guardedArkReal();
  if (name === MANY_GEMS) withManyGems(envelope.data);
  if (name === STAGGER_MANY || name === STAGGER_OLD) envelope.data.loadout.skills = staggerSkills();
  if (name.startsWith("실표본")) withSampleGear(envelope.data, name.slice(3));
  if (name === "재련상급") withAdvancedGear(envelope.data);
  if (KARMA_NAMES.includes(name)) withKarma(envelope.data);
  // A weapon below options refineMin (10): the refine select still shows 8, not an empty box (#1555).
  if (name === "전투력계산저재련") envelope.data.loadout.equipment.find((item) => item.type === "무기").detail.refineLevel = 8;
  // 그 외 장착 보석 (L34): a second gem set on a skill the skill list does not
  // have (an identity skill in the official gem effects).
  if (name === "그외보석") {
    const { gems } = envelope.data.loadout;
    // The fixture's own gem goes on a listed skill, so only the second one is "other".
    gems.effects.skills[0].name = "테스트 스킬";
    gems.items.push({ slot: 1, name: "10레벨 작열의 보석", icon: "gem.png", level: 10, grade: "고대" });
    gems.effects.skills.push({
      gemSlot: 1,
      name: "테스트 아이덴티티",
      description: ["재사용 대기시간 24.00% 감소"],
      option: null,
      icon: "identity.png",
    });
  }
  // 겁/작 labels: radiance (광휘) gems take 겁 or 작 from their official effect.
  if (name === "광휘보석") {
    const { gems } = envelope.data.loadout;
    const gem = (slot, level, kind) => ({ ...gems.items[0], slot, name: `${level}레벨 ${kind}의 보석`, level, grade: "고대" });
    const effect = (gemSlot, line) => ({ ...gems.effects.skills[0], gemSlot, name: "테스트 스킬", description: [line] });
    gems.items = [gem(0, 10, "겁화"), gem(1, 8, "작열"), gem(2, 6, "광휘"), gem(3, 7, "광휘")];
    gems.effects.skills = [
      effect(0, "피해 40.00% 증가"),
      effect(1, "재사용 대기시간 20.00% 감소"),
      effect(2, "피해 28.00% 증가"),
      effect(3, "재사용 대기시간 18.00% 감소"),
    ];
    envelope.data.analysis.gems = {
      ...envelope.data.analysis.gems,
      count: 4,
      minLevel: 6,
      maxLevel: 10,
      averageLevel: 7.75,
      levelDistribution: [6, 7, 8, 10].map((level) => ({ level, count: 1 })),
      damageEffectCount: 2,
      cooldownEffectCount: 2,
      unknownEffectCount: 0,
    };
  }
  // 특성 자세히 (§14.1 ④): stats with synthetic official-style tooltip lines.
  if (name === "특성상세") {
    const line = (type, effect, bonus) => [effect, `${type}은(는) 물약 및 원정대 레벨 보상으로 ${bonus}만큼 영구 증가되었습니다.`];
    envelope.data.stats = [
      { type: "치명", value: "646", tooltip: line("치명", "치명타 적중률이 23.12% 증가합니다.", 50) },
      { type: "특화", value: "1832", tooltip: line("특화", "고유 능력의 효과가 65.43% 증가합니다.", 50) },
      { type: "신속", value: "88", tooltip: line("신속", "공격 속도와 이동 속도가 1.51% 증가합니다.", 50) },
      { type: "제압", value: "60", tooltip: [] },
      { type: "인내", value: "61", tooltip: [] },
      { type: "숙련", value: "62", tooltip: [] },
      { type: "공격력", value: "142077", tooltip: ["공격력은 힘, 민첩, 지능과 무기 공격력을 기반으로 증가합니다."] },
      { type: "최대 생명력", value: "377857", tooltip: ["최대 생명력은 체력과 생명 활성력을 기반으로 증가합니다."] },
    ];
  }
  if (name === "마크업") {
    // Synthetic copy of the official Tooltip markup shape seen in live responses.
    const { engravings, arkPassive } = envelope.data.loadout;
    engravings.arkPassiveEffects[0].description =
      "피해량이 <FONT COLOR='#99ff99'>27.00%</FONT> 증가하지만, 받는 피해가 <FONT COLOR='#ff9999'>20.00%</FONT> 증가한다.";
    arkPassive.effects[0].description =
      "<FONT color='#83E9FF'>깨달음</FONT> 1티어 <FONT color='#83E9FF'>합성 패시브 Lv.1</FONT><BR>둘째 줄";
    envelope.data.stats = [
      { type: "치명", value: "646" },
      { type: "최대 생명력", value: "377857" },
    ];
  }
  if (name === "긴카드") {
    // The longest card names in the game (A37: the whole name shows, wrapped).
    envelope.data.loadout.cards.items = [
      "라제니스를 이끄는 니나브", "악몽의 아브렐슈드", "춤추는 쿠크세이튼", "부활하는 카제로스", "광기를 떨쳐낸 쿠크세이튼", "세상을 구하는 빛",
    ].map((cardName, slot) => ({ slot, name: cardName, icon: null, awakeCount: 5, awakeTotal: 5, grade: "전설" }));
  }
  if (name === "이미지" || name === "이미지실패") {
    // Generic official icon-atlas assets (not character data). The portrait is
    // per character, so it is only used when supplied locally via MOCK_PORTRAIT_URL.
    const cdn = "https://cdn-lostark.game.onstove.com/efui_iconatlas";
    const broken = name === "이미지실패";
    const icon = (path) => (broken ? `${cdn}/missing/${path}` : `${cdn}/${path}`);
    const { loadout } = envelope.data;
    envelope.data.imageUrl = broken
      ? "https://cdn-lostark.game.onstove.com/armory/missing.jpg"
      : (process.env.MOCK_PORTRAIT_URL ?? null);
    loadout.equipment = [
      ["무기", "+25 합성 무기", "gbs_item/gbs_item_01_175.png", "고대"],
      ["투구", "+20 합성 투구", "gbs_item/gbs_item_01_169.png", "고대"],
      ["어빌리티 스톤", "합성 어빌리티 스톤", null, "유물"],
    ].map(([type, itemName, path, grade]) => ({
      type,
      name: itemName,
      icon: path ? icon(path) : null,
      grade,
      detail: null,
    }));
    loadout.cards.items = [
      ["합성 카드 하나", "card_legend/card_legend_00_4.png", 5],
      ["합성 카드 둘", "card_legend/card_legend_02_0.png", 3],
      ["합성 카드 셋", null, null],
    ].map(([cardName, path, awake], slot) => ({
      slot,
      name: cardName,
      icon: path ? icon(path) : null,
      awakeCount: awake,
      awakeTotal: 5,
      grade: "전설",
    }));
    loadout.arkGrid.slots[0].icon = icon("use/use_13_96.png");
    loadout.arkGrid.slots[0].gems = [
      { index: 0, icon: icon("use/use_13_202.png"), active: true, grade: "전설" },
      { index: 1, icon: icon("use/use_13_202.png"), active: false, grade: "영웅" },
    ];
    loadout.arkPassive.effects[0].icon = icon("ark_passive_bs/ark_passive_bs_1.png");
  }
  if (name === "재련") {
    // Refining-page mock: T4 업화/전율 parts plus one unreadable non-T4 part.
    const parts = [
      ["무기", "+21 운명의 전율 합성검", 21],
      ["투구", "+19 운명의 업화 모자", 19],
      ["상의", "+19 운명의 업화 상의", 19],
      ["하의", "+18 운명의 업화 하의", 18],
      ["장갑", "+20 운명의 전율 장갑", 20],
      ["어깨", "+15 고대 합성 견갑", 15],
    ];
    envelope.data.itemLevel = 1738.33;
    envelope.data.loadout.equipment = parts.map(([type, itemName, refineLevel]) => ({
      type, name: itemName, icon: null, grade: "고대",
      detail: { parserVersion: "equipment-tooltip-v3", refineLevel, quality: 90, itemLevel: 1640 + refineLevel * 5, tier: 4, arkPassivePoint: null, effects: [], stoneEngravings: [], polishEffects: [], braceletEffects: [] },
    }));
  }
  if (name === "상세" || name === "아바타옛응답" || name === "상세서포터" || name === "서포터옛응답" || name === "점수순서서폿" || name === "대세블레이드" || name === "가려짐긴값캐릭터" || name === "순위다섯자리긴값" || name === "아크없음" || name === "효율준비중" || name === ARK_UNREAD || name === "팔찌못읽음" || name === "초상화" || name === "젬레벨모름" || name === GUARDED_EFFICIENCY) {
    // Detail-page mock: a locally supplied character file (never committed) or
    // the synthetic fixture, enriched with synthetic Tooltip detail and skills.
    if (process.env.MOCK_CHARACTER_FILE)
      envelope.data = JSON.parse(
        readFileSync(process.env.MOCK_CHARACTER_FILE, "utf8"),
      ).envelope.data;
    const d = envelope.data;
    // An older local file may predate newer contract fields; fill them from the fixture.
    const fixture = read("character-full-data.json");
    const fill = (target, source) => {
      for (const [key, value] of Object.entries(source))
        if (!(key in target)) target[key] = value;
        else if (value && typeof value === "object" && !Array.isArray(value) && target[key] && typeof target[key] === "object" && !Array.isArray(target[key]))
          fill(target[key], value);
    };
    fill(d, fixture);
    d.characterName = name;
    const now = Date.now();
    d.fetchedAt = new Date(now - 90_000).toISOString();
    d.refreshAvailableAt = new Date(now + 210_000).toISOString();
    if (process.env.MOCK_PORTRAIT_URL) d.imageUrl = process.env.MOCK_PORTRAIT_URL;
    // A character with a render for the banner and avatar tab (portrait specs): an official-CDN-shaped
    // address that belongs to no real character; the e2e network answers it with a 1x1 PNG.
    if (name === "초상화") d.imageUrl = "https://cdn-lostark.game.onstove.com/armory/0/E2E-PORTRAIT.jpg";
    // Official line names (as the armory gives them), so the role colours
    // (#1108) read them: 상세 is a dealer, 상세서포터 a supporter.
    const polish = [
      [["적에게 주는 피해 증가", "+2.00%", "HIGH"], ["추가 피해", "+1.60%", "MID"], ["전투 중 생명력 회복량", "+50", "HIGH"]],
      [["공격력", "+1.55%", "HIGH"], ["무기 공격력", "+0.80%", "LOW"], ["상태이상 공격 지속시간", "+0.20%", "LOW"]],
    ];
    // The synthetic fixture has no accessories: one of each, so the polish
    // lines below (and their role colours) show on the detail page.
    const accessoryTypes = ["목걸이", "귀걸이", "반지"];
    if (!d.loadout.equipment.some((item) => accessoryTypes.includes(item.type))) {
      const base = d.loadout.equipment[d.loadout.equipment.length - 1];
      for (const type of accessoryTypes) d.loadout.equipment.push({ ...base, type, name: `합성 ${type}`, grade: "고대" });
    }
    // 기본 효과 range % against each slot's 연마 3단계 range (api #868 @6b00e070, the baseline site's rule;
    // readings from 레퍼런스's check of that site, recorded internally): necklace 15178-17857, earring
    // 11806-13889. A high roll passes 100; a T3 relic sits far below 0 (the widest badge).
    const accessoryStats = [
      { polishStage: 3, mainStat: 16009, mainStatMin: 15178, mainStatMax: 17857, mainStatRangePct: 31.02 },
      { polishStage: 3, mainStat: 18000, mainStatMin: 15178, mainStatMax: 17857, mainStatRangePct: 105.34 },
      { polishStage: 0, mainStat: 6031, mainStatMin: 11806, mainStatMax: 13889, mainStatRangePct: -277.24 },
    ];
    let acc = 0;
    for (const item of d.loadout.equipment) {
      const refine = /^\+(\d+)/.exec(item.name ?? "")?.[1];
      const isAcc = ["목걸이", "귀걸이", "반지"].includes(item.type);
      item.detail = {
        parserVersion: "equipment-tooltip-v3",
        refineLevel: refine ? Number(refine) : null,
        quality: isAcc ? [86, 91, 82, 81, 75][acc] ?? 70 : item.type === "팔찌" ? null : 100,
        itemLevel: refine ? 1755 + Number(refine) : null,
        tier: 4,
        arkPassivePoint: null,
        effects: [],
        stoneEngravings:
          item.type === "어빌리티 스톤"
            ? [{ name: "원한", level: 4 }, { name: "아드레날린", level: 1 }, { name: "공격속도 감소", level: 0 }]
            : [],
        polishEffects: isAcc
          ? polish[acc % 2].map(([n, value, grade]) => ({ name: n, value, grade }))
          : [],
        // 기본 효과 range % (gap #6): the samples above.
        ...(isAcc && accessoryStats[acc] && {
          effects: [{ title: "기본 효과", lines: [`민첩 +${accessoryStats[acc].mainStat}`, "체력 +3200"] }],
          accessoryStats: accessoryStats[acc],
        }),
        braceletEffects:
          item.type === "팔찌"
            ? [
                { text: "특화 +111", grade: null },
                { text: "치명타 피해 +2.5%", grade: "MID" },
                { text: "공격력 +1.7%\n무기 공격력 +1.4%", grade: "LOW" },
              ]
            : [],
      };
      if (isAcc) acc++;
    }
    // Synthetic gems: four damage, seven cooldown (names follow the game's pattern).
    const gemIcon = (n) => `https://cdn-lostark.game.onstove.com/efui_iconatlas/use/use_9_${n}.png`;
    d.loadout.gems = {
      items: [
        ...[6, 6, 6, 6].map((level, i) => ({ slot: i, name: `${level}레벨 겁화의 보석`, icon: gemIcon(55), level, grade: "전설" })),
        ...[6, 6, 6, 6, 6, 6, 6].map((level, i) => ({ slot: 4 + i, name: `${level}레벨 작열의 보석`, icon: gemIcon(65), level, grade: "전설" })),
      ],
      effects: { description: "<FONT COLOR='#FFD200'>기본 공격력</FONT> +4.95%", skills: [] },
    };
    d.coverage.gems = { state: "PROVIDED", collections: { items: "PROVIDED" } };
    d.analysis.gems = { count: 11, unknownLevelCount: 0, minLevel: 6, maxLevel: 6, averageLevel: 6, levelDistribution: [{ level: 6, count: 11 }], damageEffectCount: 4, cooldownEffectCount: 7, unknownEffectCount: 0 };
    // Synthetic 내실·아바타 data (counts are invented). Five official type
    // names draw the armory sprite icons (#17); "합성 잎" is not an official
    // type, so it keeps the API badge (none here).
    const kinds = [
      ["거인의 심장", 15, 15],
      ["섬의 마음", 69, 104],
      ["모코코 씨앗", 976, 1480],
      ["위대한 미술품", 57, 60],
      ["항해 모험물", 41, 50],
      ["합성 잎", 37, 120],
      // The longest official names (narrow-grid check, user 11-01).
      ["크림스네일의 해도", 2, 2],
      ["누크만의 환영석", 10, 12],
    ];
    d.collectibles = kinds.map(([type, point, maxPoint], k) => ({
      type,
      icon: null,
      point,
      maxPoint,
      items: Array.from({ length: Math.min(12, maxPoint) }, (_, i) => ({
        name: `${type} ${i + 1}`,
        point: k === 2 ? (i % 3 === 0 ? 40 : 51) : i < Math.round((point / maxPoint) * 12) ? 1 : 0,
        maxPoint: k === 2 ? 51 : 1,
      })),
    }));
    d.tendencies = [["지성", 590], ["담력", 593], ["매력", 478], ["친절", 508]].map(([type, point]) => ({ type, point, maxPoint: 1000 }));
    // Official answers send image addresses for both (the 문장 row draws them).
    const deco = "https://cdn-lostark.game.onstove.com/efui_iconatlas";
    d.decorations = {
      symbol: `${deco}/playerinfodecoclassdeco_default/playerinfodecoclassdeco_default_3.png`,
      emblems: [`${deco}/playerinfodecobrooch/playerinfodecobrooch_97.png`, `${deco}/playerinfodecobrooch/playerinfodecobrooch_98.png`],
    };
    d.townName = "합성 영지";
    d.townLevel = 70;
    d.honorPoint = 183;
    d.guildName = "합성길드";
    d.guildMemberGrade = "길드장";
    // 성향 per avatar as the real tooltips give it (backend #833): 이동 효과 none. As the official answer has them
    // (11-12): both avatars of a layered slot read "무기 아바타"; IsInner true = the base, false = its 덧입기 A lone avatar can be false
    // too and is still the base (머리 here, as in real raws; PM 총괄 11-15).
    const t = (...pairs) => pairs.map(([type, point]) => ({ type, point }));
    d.avatars = [
      ["무기 아바타", "합성 무기 아바타", "전설", true, ["민첩 +2.00%"], t(["지성", 5], ["담력", 5], ["매력", 5], ["친절", 5])],
      ["무기 아바타", "합성 무기 덧입기", "영웅", false, ["민첩 +1.00%"], t(["지성", 5])],
      ["상의 아바타", "합성 상의 (패스)", "전설", true, ["민첩 +2.00%"], t(["지성", 10], ["담력", 5], ["매력", 5], ["친절", 5])],
      ["상의 아바타", "합성 상의 덧입기", "영웅", false, ["민첩 +1.00%"], t(["담력", 5])],
      ["하의 아바타", "합성 하의 (패스)", "전설", true, ["민첩 +2.00%"], t(["담력", 5], ["매력", 15])],
      ["머리 아바타", "합성 머리", "전설", false, ["민첩 +1.00%"], t(["매력", 10], ["친절", 5])],
      ["얼굴1 아바타", "합성 얼굴1", "영웅", false, [], t(["지성", 5])],
      ["이동 효과", "합성 이동 효과", "영웅", false, [], []],
    ].map(([type, name, grade, isInner, effects, tendencies]) => ({ type, name, icon: null, grade, isSet: false, isInner, effects, tendencies }));
    // api #941's mark from the official tooltip: true on the two 덧입기 (their 민첩 +1% does not apply, QA RC P0-1).
    for (const avatar of d.avatars) avatar.overlay = avatar.name.endsWith("덧입기");
    // An api before #941: no overlay field at all, so the slot pairing decides. tendencies is required
    // (api #1167): an avatar without 성향 lines sends an empty list, so every avatar here sends one.
    if (name === "아바타옛응답")
      for (const avatar of d.avatars) {
        avatar.tendencies = [];
        delete avatar.overlay;
      }
    d.coverage.avatars = "PROVIDED";
    d.coverage.collectibles = "PROVIDED";
    for (const stat of d.stats) if (!stat.tooltip?.length) stat.tooltip = [`${stat.type} 효과가 적용됩니다. (합성 문구)`];
    d.skillPoints = { used: 480, total: 480 };
    const skill = (skillName, lvl, extra = {}) => ({
      name: skillName, icon: null, level: lvl, type: "일반", partBreakLevel: null, counter: false,
      tripods: [], rune: null, gemEffects: [], ...extra,
    });
    d.loadout.skills = [
      skill("합성 포격", 14, { tripods: [{ tier: 0, slot: 1, name: "기동 포격", icon: null, effect: "이동하며 포격할 수 있다. (합성 문구)" }, { tier: 1, slot: 2, name: "연발 포격", icon: null, effect: "포격이 2회 연속 발사된다. (합성 문구)" }, { tier: 2, slot: 1, name: "화약 추가", icon: null, effect: "포격 피해가 30.0% 증가한다. (합성 문구)" }], skillType: 0, rune: { name: "풍요", icon: null, grade: "전설" }, gemEffects: [{ text: "합성 포격 피해 28.00% 증가", kind: "DAMAGE" }], cooldown: { cooldownSec: 18, gemCooldownReductionPct: 0, cooldownWithGemsSec: 18, basis: "공식 재사용 대기시간과 장착 보석의 재사용 대기시간 감소만 반영했어요." } }),
      skill("합성 화염", 14, { skillType: 1, partBreakLevel: 1, tripods: [{ tier: 0, slot: 2, name: "장전", icon: null, effect: null }], rune: { name: "풍요", icon: null, grade: "전설" } }),
      skill("합성 중력", 10, { skillType: 0, counter: true, rune: { name: "속행", icon: null, grade: "영웅" }, gemEffects: [{ text: "합성 중력 재사용 대기시간 20.00% 감소", kind: "COOLDOWN" }], cooldown: { cooldownSec: 24, gemCooldownReductionPct: 20, cooldownWithGemsSec: 19.2, basis: "공식 재사용 대기시간과 장착 보석의 재사용 대기시간 감소만 반영했어요." } }),
      // A real 각성기: Lv.1, no tripods, rune or gems — still in the default list (QA 11-01).
      skill("합성 각성", 1, { skillType: 100 }),
      skill("합성 초각성기", 1, { skillType: 101 }),
      skill("기본 스킬", 1, { partBreakLevel: 1, counter: true }),
    ];
    d.coverage.skills = "PROVIDED";
    // 서포터옛응답: the same supporter against a backend from before api #722.
    const supportRole = name === "상세서포터" || name === "서포터옛응답" || name === "점수순서서폿";
    d.analysis.position = supportRole ? "SUPPORT" : "DEALER";
    d.analysis.positionEvidence = supportRole ? "절실한 구원" : d.className;
    d.analysis.positionRuleVersion = "position-v1";
    // #1862: a support class whose role is not settled — no position from the api and no 깨달음 node (positionOf null).
    if (name === "역할모름바드") {
      d.className = "바드";
      d.analysis.position = null;
      d.analysis.positionEvidence = null;
      if (d.loadout.arkPassive) d.loadout.arkPassive.effects = [];
    }
    // Ark grid detail (F-4): six cores with options, gems and willpower.
    const icon = (path) => `https://cdn-lostark.game.onstove.com/efui_iconatlas/${path}`;
    const cores = [
      ["질서", "해", "살상연희", "use/use_13_96.png", 18, 4],
      ["질서", "달", "쌍검난무", "use/use_13_97.png", 17, 3],
      ["질서", "별", "쾌도난마", "use/use_13_98.png", 18, 4],
      ["혼돈", "해", "현란한 공격", "use/use_13_99.png", 17, 3],
      ["혼돈", "달", "불타는 일격", "use/use_13_100.png", 17, 3],
      ["혼돈", "별", "공격", "use/use_13_101.png", 17, 3],
    ];
    const thresholds = [10, 14, 17, 18, 19, 20];
    d.loadout.arkGrid = {
      willpower: { used: 91, supply: 92 },
      effects: [
        ["공격력", 28, 1.02], ["아군 피해 강화", 25, 1.31], ["추가 피해", 51, 4.12],
        ["낙인력", 32, 5.33], ["보스 피해", 4, 0.33],
      ].map(([effectName, level, percent]) => ({ name: effectName, level, value: `${effectName} +${percent}%`, percent })),
      slots: cores.map(([kind, body, coreName, path, point, active], index) => ({
        index, icon: icon(path), name: `${kind}의 ${body} 코어 : ${coreName}`, point, grade: "유물",
        coreType: `${kind} - ${body}`, supplyWillpower: 15 + (index % 2), usedWillpower: 15,
        options: thresholds.map((threshold, i) => ({ threshold, text: `${coreName} ${threshold}P 효과 — 피해 ${(i + 1) * 1.5}% 증가`, active: i < active })),
        activeOptionCount: active, optionCount: thresholds.length,
        conditions: index < 3 ? ["질서 포인트 합 10 이상"] : [],
        gems: [0, 1, 2, 3].map((g) => ({
          index: g, icon: icon(kind === "질서" ? "use/use_13_202.png" : "use/use_13_205.png"), active: g < 3, grade: g === 0 ? "고대" : "유물",
          name: `${kind}의 젬 : ${["안정", "견고", "불변", "침식"][g]}`, gemType: kind, gemPoint: 17 - 3 * (g % 2), corePoint: 5 - (g % 2),
          requiredWillpower: 4 + (g % 2), baseWillpower: 8, willpowerEfficiency: 4,
          options: [{ name: "공격력", level: 3 + g, effect: `공격력 +0.0${3 + g}%`, percent: (3 + g) / 100 }, { name: "보스 피해", level: 2, effect: "보스 피해 +0.08%", percent: 0.08 }],
        })),
      })),
    };
    const stone = d.loadout.equipment.find((item) => item.type === "어빌리티 스톤");
    if (stone?.detail) stone.detail.effects = [...stone.detail.effects, { title: "무작위 각인 효과", lines: ["[레벨 보너스] 기본 공격력 +1.50%"] }];
    d.analysis.arkGrid = { coreCount: 6, activeGemCount: 18, inactiveGemCount: 6, unknownGemCount: 0, orderPoints: 53, chaosPoints: 51 };
    // 젬레벨모름 (api #1156): the first gem's first option came without a readable level (level null).
    if (name === "젬레벨모름") d.loadout.arkGrid.slots[0].gems[0].options[0].level = null;
    // A bracelet to carry the efficiency (the fixture has weapon and helmet only).
    if (!d.loadout.equipment.some((item) => item.type === "팔찌"))
      d.loadout.equipment.push({
        type: "팔찌", name: "찬란한 구원자의 팔찌", icon: null, grade: "고대",
        detail: {
          parserVersion: "equipment-tooltip-v5", refineLevel: null, quality: null, itemLevel: null, tier: 4, arkPassivePoint: null,
          effects: [], stoneEngravings: [], polishEffects: [],
          braceletEffects: [
            { text: "치명타 피해 +8.40%", grade: "HIGH" },
            { text: "공격 및 이동 속도 +4%", grade: "MID" },
          ],
          titleLine: null, tradeLines: [], refineExp: null, advancedRefineLevel: 0,
        },
      });
    // Bracelet efficiency (backend #350): the reference sample for 상세, the
    // support reason for 상세서포터.
    d.braceletEfficiency = name === "상세서포터"
      ? { percent: null, status: "UNSUPPORTED", reasonCode: "SUPPORT_POSITION", reason: "서포터는 전투력이 딜러와 다르게 계산돼 팔찌 효율을 매기지 않아요.", lines: [], ruleVersion: "combat-power-v3" }
      : {
          percent: 14.42, status: "OK", reasonCode: null, reason: "팔찌를 뺀 전투력과 비교했어요.", ruleVersion: "combat-power-v3",
          lines: [
            { text: "치명타 피해 +8.40%", percent: 4.12, status: "OK", reasonCode: null, reason: null },
            { text: "공격 및 이동 속도 +4%", percent: null, status: "UNSUPPORTED", reasonCode: "SPEED", reason: "속도는 전투력에 들어가지 않아요." },
            { text: "팔찌 도약 +18", percent: 2.05, status: "OK", reasonCode: null, reason: null },
          ],
        };
    // Ark grid efficiency (backend #424): one line per core by slot index, a
    // core that moves nothing, one not worked out, and the gem options last.
    d.arkGridEfficiency = name === "상세서포터"
      ? { percent: null, coresPercent: null, status: "UNSUPPORTED", reasonCode: "SUPPORT_POSITION", reason: "서포터는 전투력이 딜러와 다르게 계산돼 아크 그리드 효율을 매기지 않아요.", lines: [], ruleVersion: "ark-grid-efficiency-v1" }
      : {
          percent: 37.36, coresPercent: 31.74, status: "OK", reasonCode: null, ruleVersion: "ark-grid-efficiency-v1",
          reason: "아크 그리드 코어와 젬 옵션을 모두 뺀 전투력보다 지금 전투력이 몇 % 높은지입니다.",
          lines: [
            { slotIndex: 0, text: "질서의 해 코어 : 살상연희 유물 18P", percent: 7.67, status: "OK", reasonCode: null, reason: null },
            { slotIndex: 1, text: "질서의 달 코어 : 쌍검난무 유물 17P", percent: 7.5, status: "OK", reasonCode: null, reason: null },
            { slotIndex: 2, text: "질서의 별 코어 : 쾌도난마 유물 18P", percent: 4.67, status: "OK", reasonCode: null, reason: null },
            { slotIndex: 3, text: "혼돈의 해 코어 : 현란한 공격 유물 17P", percent: 0, status: "OK", reasonCode: null, reason: null },
            { slotIndex: 4, text: "혼돈의 달 코어 : 불타는 일격 유물 17P", percent: null, status: "UNSUPPORTED", reasonCode: "UNKNOWN_CORE", reason: "아직 계산식이 없는 코어예요." },
            { slotIndex: 5, text: "혼돈의 별 코어 : 공격 유물 17P", percent: 2.5, status: "OK", reasonCode: null, reason: null },
            { slotIndex: null, text: "젬 옵션(공격력 Lv.28 · 추가 피해 Lv.51 · 보스 피해 Lv.4)", percent: 4.27, status: "OK", reasonCode: null, reason: null },
          ],
        };
    // Real efficiency (backend #570·#571): the contract's example values for
    // 상세; 상세서포터's bracelet as a supporter (grades only on screen).
    const realSupport = name === "상세서포터";
    d.braceletEfficiency.real = realSupport
      ? { status: "OK", reasonCode: null, reason: null, role: "SUPPORT", percent: 13.47857142857143, devilDamagePercent: null, ruleVersion: "bracelet-real-v1" }
      : name === "팔찌못읽음"
        ? // api #706: an option the engine cannot read.
          { status: "UNAVAILABLE", reasonCode: "UNKNOWN_OPTION", reason: "로그용 문장", role: "DEALER", percent: null, devilDamagePercent: null, ruleVersion: "bracelet-real-v1" }
        : { status: "OK", reasonCode: null, reason: null, role: "DEALER", percent: 11.3, devilDamagePercent: 14.08, ruleVersion: "bracelet-real-v1" };
    d.arkGridEfficiency.real = {
      status: "OK", reasonCode: null, reason: null, percent: 4.67, optionsPercent: 3.21, pointsPercent: 1.41, ruleVersion: "ark-grid-real-v1",
      options: [
        { name: "공격력", level: 28, inGamePercent: 1.02, percent: 0.99 },
        { name: "추가 피해", level: 51, inGamePercent: 2.2, percent: 2.1 },
        { name: "보스 피해", level: 4, inGamePercent: null, percent: null },
        // As the api answers a dealer: a support option counts 0 % (real output for the 11-29 raws, row 6).
        { name: "낙인력", level: 3, inGamePercent: 0.4, percent: 0 },
      ],
      series: [
        { series: "질서", percent: 2.66, optionsPercent: 1.8, pointsPercent: 0.85, options: [] },
        { series: "혼돈", percent: 1.97, optionsPercent: 1.39, pointsPercent: 0.56, options: [] },
      ],
    };
    // As the api answers a supporter (real output for the 11-29 raws, row 6): its percent is on the supporter score,
    // the damage options count 0 % and the support options carry it.
    if (realSupport)
      d.arkGridEfficiency.real = {
        ...d.arkGridEfficiency.real, percent: 2.78, optionsPercent: 2.37, pointsPercent: 0.39,
        options: [
          { name: "추가 피해", level: 12, inGamePercent: 0.5, percent: 0 },
          { name: "낙인력", level: 30, inGamePercent: 1.1, percent: 0.7 },
          { name: "아군 피해 강화", level: 18, inGamePercent: 0.6, percent: 0.38 },
          { name: "아군 공격 강화", level: 40, inGamePercent: 1.9, percent: 1.27 },
        ],
      };
    // 대세 빌드 비교 (M26): a 블레이드 against the mock class builds above —
    // the most chosen engraving set, enlightenment 98 (second), 특화 on top,
    // no 치명 on the bracelet, damage gems without the most chosen level.
    if (name === "대세블레이드") {
      d.className = "블레이드";
      d.loadout.arkPassive.title = "잔재된 기운";
      d.loadout.arkPassive.points = [
        { name: "진화", value: 140, description: null },
        { name: "깨달음", value: 98, description: null },
        { name: "도약", value: 70, description: null },
      ];
      // Stone levels on two (the engraving card's stone marker, user 11-01).
      const stone = { 아드레날린: 3, 원한: 2 };
      d.loadout.engravings.arkPassiveEffects = ["돌격대장", "아드레날린", "원한", "잔재된 기운", "질량 증가"].map((engraving) => ({
        abilityStoneLevel: stone[engraving] ?? null, grade: "유물", level: 4, name: engraving, description: null,
      }));
      d.stats = ["치명", "특화", "신속", "제압", "인내", "숙련"].map((type, i) => ({ type, value: ["612", "1,812", "88", "71", "70", "69"][i], tooltip: [] }));
      const braceletEffects = [{ text: "특화 +100", grade: null }, { text: "신속 +81", grade: null }];
      const bracelet = d.loadout.equipment.find((item) => item.type === "팔찌");
      if (bracelet) bracelet.detail = { ...bracelet.detail, braceletEffects };
      else
        d.loadout.equipment.push({
          type: "팔찌", name: "찬란한 구원자의 팔찌", icon: null, grade: "고대",
          detail: { parserVersion: "equipment-tooltip-v3", refineLevel: null, quality: null, itemLevel: null, tier: 4, arkPassivePoint: null, effects: [], stoneEngravings: [], polishEffects: [], braceletEffects, titleLine: null, tradeLines: [], refineExp: null, advancedRefineLevel: null },
        });
      d.loadout.gems = {
        items: [
          { slot: 0, name: "9레벨 겁화의 보석", icon: null, level: 9, grade: null, titleLine: null, itemLevel: null, tier: 4, tradeLines: [] },
          { slot: 1, name: "10레벨 작열의 보석", icon: null, level: 10, grade: null, titleLine: null, itemLevel: null, tier: 4, tradeLines: [] },
        ],
        effects: {
          description: null,
          skills: [
            { gemSlot: 0, name: "버스트", description: ["피해 36.00% 증가"], option: null, icon: null },
            { gemSlot: 1, name: "버스트", description: ["재사용 대기시간 20.00% 감소"], option: null, icon: null },
          ],
        },
      };
      d.loadout.cards = {
        items: [],
        effects: [{ index: 0, cardSlots: [], items: [{ name: "세상을 구하는 빛 6세트 (30각성합계)", description: null }] }],
      };
    }
    // A37: the longest values the banner shows (name, title, server and class, combat power, levels).
    // 순위다섯자리긴값: the same long banner with the longest one-line rank (5 digits, two-decimal share).
    if (name === "가려짐긴값캐릭터" || name === "순위다섯자리긴값") {
      d.characterName = name;
      d.serverName = "아브렐슈드";
      d.className = "데모닉";
      d.title = "어둠 속에서 끝까지 버틴 자";
      d.itemLevel = 1789.17;
      d.combatPower = 12345.67;
      d.characterLevel = 70;
      d.expeditionLevel = 300;
    }
    if (name === "상세서포터") {
      d.className = "바드";
      d.loadout.arkPassive.effects = [
        { name: "깨달음", description: "<FONT color='#83E9FF'>깨달음</FONT> 1티어 <FONT color='#83E9FF'>완벽한 화음 Lv.3</FONT>", icon: null },
        { name: "깨달음", description: "<FONT color='#83E9FF'>깨달음</FONT> 2티어 <FONT color='#83E9FF'>절실한 구원 Lv.3</FONT>", icon: null },
      ];
    }
  }
  // Backend #54: includeSiblings=false searches do not embed siblings.
  if (url.searchParams.get("includeSiblings") === "false" && envelope.data) {
    envelope.data.siblings = null;
    envelope.data.coverage.siblings = null;
  }
  // api #1201: each roster character's role. 역할원정대: two dealers, one support, one not observed yet (null).
  if (name === "역할원정대" && envelope.data?.siblings)
    envelope.data.siblings = ROLE_ROSTER(name);
  // 역할딜러만 (web #2093 P3): everyone a dealer, one bar row.
  if (name === "역할딜러만" && envelope.data?.siblings)
    envelope.data.siblings = ROLE_ROSTER(name).map((s) => ({ ...s, position: "DEALER" }));
  if (name === "문자열")
    envelope.data.guildName ='<img src=x onerror="window.injected=true">';
  // 크라켄 점수 (backend #561): the contract's example for 상세, the other
  // states by name. Everyone else gets none (a backend before it: no item).
  const krakenTier = (code, min, nextCode, nextMin, remaining, progressPercent) => ({ code, min, nextCode, nextMin, remaining, progressPercent });
  const kraken = (status, score, tier, extra = {}) => ({
    status, reasonCode: null, reason: null, role: "DEALER", score, tier, factors: [], ruleVersion: "kraken-score-v1", ...extra,
  });
  const KRAKEN = {
    상세: kraken("OK", 5658.62, krakenTier("DIAMOND", 5000, "MASTER", 6700, 1041.38, 38)),
    상세서포터: kraken("OK", 2761.59, krakenTier("SILVER", 2000, "GOLD", 3800, 1038.41, 42), { role: "SUPPORT" }),
    크라켄에스더: kraken("OK", 10183.94, krakenTier("ESTHER", 9500, null, null, null, 100)),
    // The longest line: 그랜드마스터 as the next tier, five-digit points left.
    크라켄긴줄: kraken("OK", 8654.33, krakenTier("MASTER", 6700, "GRANDMASTER", 21000, 12345.67, 13)),
    크라켄준비중: kraken("UNSUPPORTED", null, null, { reasonCode: "INPUT_PENDING", reason: "이전 조회 결과", role: null }),
    크라켄꺼짐: kraken("DISABLED", null, null, { role: null, ruleVersion: null }),
    // api #604: on, but the calculation failed.
    크라켄실패: kraken("UNSUPPORTED", null, null, { reasonCode: "CALC_FAILED", reason: "로그용 문장", role: null }),
    // 2부 guard (api #1127): held, the api's sentence as its reason.
    [GUARDED]: kraken("UNSUPPORTED", null, null, { reasonCode: GUARD_CODE, reason: GUARD_TEXT, role: null }),
    [GUARDED_EFFICIENCY]: kraken("UNSUPPORTED", null, null, { reasonCode: GUARD_CODE, reason: GUARD_TEXT, role: null }),
  };
  if (envelope.data && Object.hasOwn(KRAKEN, name)) envelope.data.krakenScore = KRAKEN[name];
  // Real efficiency states (backend #570·#571): no ark grid at all, and a
  // grid not worked out yet (an older search, worked out on the next).
  const unsupportedReal = (reasonCode) => ({ status: "UNSUPPORTED", reasonCode, reason: "로그용 문장", percent: null, optionsPercent: null, pointsPercent: null, options: [], series: [], ruleVersion: "ark-grid-real-v1" });
  if (name === "아크없음" || name === "효율준비중" || name === ARK_UNREAD) {
    const efficiency = (real) => ({ percent: null, coresPercent: null, status: "UNSUPPORTED", reasonCode: "UNAVAILABLE", reason: "계산하지 않았어요.", lines: [], ruleVersion: "ark-grid-efficiency-v1", real });
    if (name === "아크없음") {
      envelope.data.loadout.arkGrid = null;
      envelope.data.arkGridEfficiency = efficiency(unsupportedReal("UNAVAILABLE"));
    } else if (name === ARK_UNREAD)
      // api #1183: under this code the reason names the part it could not read (the card never shows it).
      envelope.data.arkGridEfficiency = efficiency({ ...unsupportedReal("CHARACTER_DATA_UNREADABLE"), reason: "젬 효과 수치를 읽지 못해 계산하지 않았어요." });
    else envelope.data.arkGridEfficiency = efficiency(unsupportedReal("INPUT_PENDING"));
    envelope.data.braceletEfficiency = {
      percent: null, status: "UNSUPPORTED", reasonCode: "UNAVAILABLE", reason: "계산하지 않았어요.", lines: [], ruleVersion: "combat-power-v3",
      real: name === ARK_UNREAD
        // api #1183: the code can come from another part than the cell's own; the reason names it (the card never shows it).
        ? { status: "UNSUPPORTED", reasonCode: "CHARACTER_DATA_UNREADABLE", reason: "무기와 팔 보호구 정보를 읽지 못해 계산하지 않았어요.", role: "DEALER", percent: null, devilDamagePercent: null, ruleVersion: "bracelet-real-v1" }
        : { status: "UNSUPPORTED", reasonCode: "INPUT_PENDING", reason: "로그용 문장", role: null, percent: null, devilDamagePercent: null, ruleVersion: "bracelet-real-v1" },
    };
  }
  // 2부 guard on 상세's gear: the bracelet and the grid are there, their real efficiency held.
  if (name === GUARDED_EFFICIENCY) {
    envelope.data.braceletEfficiency.real = {
      status: "UNSUPPORTED", reasonCode: GUARD_CODE, reason: GUARD_TEXT, role: null, percent: null, devilDamagePercent: null, ruleVersion: "bracelet-real-v1",
    };
    envelope.data.arkGridEfficiency.real = guardedArkReal();
  }
  send(envelope);
}).listen(port, "127.0.0.1", () =>
  console.log(`Synthetic backend: http://127.0.0.1:${port}`),
);
