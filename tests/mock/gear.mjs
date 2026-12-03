// Synthetic backend for e2e: gear (split from tests/mock-backend.mjs, web mock split 12-01).

export function withSimulatorGear(data) {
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
export function withAdvancedGear(data) {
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
export function withSampleGear(data, n) {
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
export function withArkSimulator(data) {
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
export const GEM_SWAP = "전투력젬바꿈";
// Roster roles (api #1201, '역할원정대'): the same four in the search answer's siblings and the siblings answer.
export const ROLE_ROSTER = (who) => [
  [who, "블래스터", 1780.83, "DEALER"],
  ["역할바드", "바드", 1750, "SUPPORT"],
  ["역할버서커", "버서커", 1720, "DEALER"],
  ["역할새캐릭터", "소서리스", 1640, null],
].map(([characterName, className, itemLevel, position]) => ({ characterName, serverName: "아만", className, characterLevel: 70, itemLevel, position }));
// 2부 raw-shape guard (api contract draft 11-28, web #1977): every surface this character reaches answers as the api does
// with the guard enforcing (GAME_UPDATE_UNSUPPORTED + its sentence). Gem-swap gear, so the gem cards show too.
export const GUARDED = "업데이트가드";
export const GUARD_CODE = "GAME_UPDATE_UNSUPPORTED";
export const GUARD_TEXT = "게임 업데이트로 바뀐 캐릭터 정보라 아직 계산하지 않아요";
// 아바타 등급 (api #1169, switch combat-power-sim.avatar-grade.enabled): the api answers avatarGrades for every character
// once its switch is on; here only '아바타등급' has rows (everyone else: no field, as an api before #1169). The options'
// avatarParts / avatarTargetGrades stay empty here (switch off): the switch-on specs add them on the options answer.
// Rows: 무기 덧입기만 (NONE, overlay), 머리 a grade the web does not know yet, 상의 전설, 하의 희귀 (not a target).
export const AVATAR_NAME = "아바타등급";
export const AVATAR_ROWS = [
  { part: "WEAPON", grade: "NONE", overlay: true, onePiece: false },
  { part: "HEAD", grade: "MYTHIC", overlay: false, onePiece: false },
  { part: "TOP", grade: "LEGENDARY", overlay: false, onePiece: false },
  { part: "BOTTOM", grade: "RARE", overlay: false, onePiece: false },
];
// '아바타한벌': a one-piece 영웅 avatar (상의 · 하의 together). TOP changes both (one row, target '한벌 아바타(상의·하의)');
// a 전설 one-piece target is the api's UNSUPPORTED (MODEL_UNCONFIRMED) with its sentence.
export const AVATAR_ONE_PIECE = "아바타한벌";
export const AVATAR_ONE_PIECE_ROWS = [
  { part: "WEAPON", grade: "HERO", overlay: false, onePiece: false },
  { part: "HEAD", grade: "HERO", overlay: false, onePiece: false },
  { part: "TOP", grade: "HERO", overlay: false, onePiece: true },
  { part: "BOTTOM", grade: "HERO", overlay: false, onePiece: true },
];
export const AVATAR_ONE_PIECE_BASIS = "전설 한벌 아바타는 계산식을 확인하고 있어 아직 계산하지 않습니다.";
// '아바타읽지못함': the 상의 % odd or missing (api #1169's final rule): TOP and BOTTOM UNKNOWN, not one-piece. The api
// then refuses every avatar edit for the character; the web shows the card read-only and sends none.
export const AVATAR_UNREAD = "아바타읽지못함";
export const AVATAR_UNREAD_ROWS = [
  { part: "WEAPON", grade: "HERO", overlay: false, onePiece: false },
  { part: "HEAD", grade: "LEGENDARY", overlay: false, onePiece: false },
  { part: "TOP", grade: "UNKNOWN", overlay: false, onePiece: false },
  { part: "BOTTOM", grade: "UNKNOWN", overlay: false, onePiece: false },
];
export const AVATAR_PERCENT = { LEGENDARY: "2%", HERO: "1%", RARE: "0.5%", NONE: "0%" };
export const AVATAR_TARGET = { WEAPON: "무기 아바타", HEAD: "머리 아바타", TOP: "상의 아바타", BOTTOM: "하의 아바타", ALL: "아바타 전체" };
// The character page with the guard on: 상세's gear, the bracelet's and the grid's real
// efficiency and the 크라켄 점수 held.
export const GUARDED_EFFICIENCY = "효율업데이트가드";
export const guardedArkReal = () => ({
  status: "UNSUPPORTED", reasonCode: GUARD_CODE, reason: GUARD_TEXT, percent: null, optionsPercent: null, pointsPercent: null,
  options: [], series: [], ruleVersion: "ark-grid-real-v1",
});
export const WILL_SHORT_BASIS = "젬을 바꾸면 그 코어의 의지력이 모자라 어느 젬이 꺼질지 알 수 없어 계산하지 않았어요.";
export function withGemSwap(data) {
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
export const MANY_GEMS = "전투력젬많음";
export function withManyGems(data) {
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
export const gemSwapDelta = (change) =>
  Math.round(((change.effects ?? []).reduce((sum, e) => sum + e.level * 40, 0) + change.point * 25 - 300) * 100) / 100;
/**
 * 깨달음 카르마 레벨 (api #1004, web #1781): the ark rows with a 깨달음 point whose description carries the karma
 * level ("6랭크 29레벨", as the official armory writes it), and since api #1023 the same level as karmaLevel.
 * '전투력카르마' opens the simulator with it; '스펙순서카르마' is the spec-up path with a KARMA_LEVEL step on the
 * same character.
 */
export const KARMA_NAMES = ["전투력카르마", "스펙순서카르마"];
/**
 * The armour CP gate (api PR3, spec-up.armor-cp-gate.enabled on; web ARMOR_CP_SIM). '방어구문열림' is a dealer inside
 * the gate (item-built CP = official): armour 재련 · 상급 재련 · 완갑 are computed like any row. '방어구문닫힘' is
 * outside (official CP 1% above): those rows come back ARMOR_CP_RESIDUAL_HIGH with the agreed sentence; the rest is
 * computed. Names and sentence as in the backend's PR3 samples.
 */
export const ARMOR_OPEN = "방어구문열림";
export const ARMOR_CLOSED = "방어구문닫힘";
export const ARMOR_GATE_NAMES = [ARMOR_OPEN, ARMOR_CLOSED];
export const ARMOR_RESIDUAL_CODE = "ARMOR_CP_RESIDUAL_HIGH";
export const ARMOR_RESIDUAL_TEXT = "장비로 계산한 전투력이 공식 전투력과 맞지 않아 방어구 재련 · 상급 재련 · 완갑 전투력은 계산하지 않았어요.";
/** QA v0.3.17 P2-2 on the card: the api could not read the ark grid gems' effects (real efficiency, 백엔드 11-30). */
export const ARK_UNREAD = "아크효율못읽음";
/** QA v0.3.17 P2-2: the api could not read the arm guard's 기본 공격력(+N) (its own code, agreed with 백엔드 11-30). */
export const ARM_GUARD_UNREAD = "완갑읽지못함";
export const ARM_GUARD_UNREAD_TEXT = "팔 보호구의 기본 공격력(+N)을 읽지 못해 계산하지 않았어요.";
/**
 * An 업화 weapon with 상급 재련 21 (PM 총괄 11-21: the weapon's 상급 재련 opens for 업화 only; 계산 검증 04:36 PASS).
 * Other mock weapons ("테스트 무기") are not 업화, so their field stays hidden.
 */
export const UPGRADE_WEAPON = "무기상재업화";
/** An 에스더 weapon that reads a 상급 재련 step (10): no model there, so the field is hidden all the same. */
export const ESTHER_WEAPON = "무기상재에스더";
export function withUpgradeWeapon(data, name = UPGRADE_WEAPON) {
  const weapon = data.loadout.equipment.find((item) => item.type === "무기");
  weapon.name = name === ESTHER_WEAPON ? "+8 에스더 테스트 무기" : "+16 업화 테스트 무기";
  weapon.detail = { ...weapon.detail, refineLevel: name === ESTHER_WEAPON ? 8 : 16, advancedRefineLevel: name === ESTHER_WEAPON ? 10 : 21 };
  return data;
}
/** Armour (not the weapon) 재련 · 상급 재련: what the api's armour switch holds while it is off (MODEL_UNCONFIRMED). */
export const armourRefine = (search, change) =>
  (change.kind === "EQUIPMENT_REFINE" || change.kind === "EQUIPMENT_ADVANCED_REFINE") &&
  search.loadout.equipment[change.index]?.type !== "무기";
/** A change the gate holds: armour (not the weapon) 재련 · 상급 재련, or 완갑. */
export const armourGated = (search, change) =>
  change.kind === "ARM_GUARD" ||
  ((change.kind === "EQUIPMENT_REFINE" || change.kind === "EQUIPMENT_ADVANCED_REFINE") &&
    search.loadout.equipment[change.index]?.type !== "무기");
/**
 * 2부 day on the character screen (screen list item 4): the official raw may lose 품질, 연마, the ability stone, 카르마
 * and the 진화 / 도약 trees. The api's answer for each shape (its parsers, origin/develop 12-01): never a 500, and the keys
 * stay in its JSON. TWO_PART_ABSENT is the raw without those keys: quality null, polishEffects [], no stone item,
 * abilityStoneLevel / karmaLevel null, the trees' points and nodes gone, the quality summary counted 0 with no average.
 * TWO_PART_EMPTY is the raw keeping them empty or zero: quality 0 (the api keeps 0, so the average is 0), the stone item
 * with no detail, 진화 / 도약 points at 0. Same character (full gear, three trees with nodes, a karma level) before
 * either; neutral values only. 깨달음 stays in both.
 */
export const TWO_PART_ABSENT = "이부필드없음";
export const TWO_PART_EMPTY = "이부필드빈값";
export const TWO_PART_NAMES = [TWO_PART_ABSENT, TWO_PART_EMPTY];
/** Two trees in the data (진화 gone, 깨달음 · 도약 kept): the ark passive grids at two tracks (and one on a phone). */
export const TWO_TREES = "이부두트리";
export function withTwoTrees(data) {
  withKarma(data);
  const ark = data.loadout.arkPassive;
  ark.points = ark.points.filter((point) => point.name !== "진화");
  ark.effects = [
    { name: "테스트 깨달음 노드", description: "깨달음 1티어 테스트 깨달음 노드 Lv.3", icon: "passive.png", effect: null },
    { name: "테스트 도약 노드", description: "도약 1티어 테스트 도약 노드 Lv.1", icon: "passive.png", effect: null },
  ];
  return data;
}
const GONE_TREES = ["진화", "도약"];
const treeOf = (effect) => /^(진화|깨달음|도약)\s*\d+티어/.exec(effect.description ?? "")?.[1] ?? null;
export function withTwoPart(data, name) {
  withKarma(data);
  const ark = data.loadout.arkPassive;
  ark.effects = [
    { name: "치명", description: "진화 1티어 치명 Lv.2", icon: "passive.png", effect: null },
    { name: "테스트 깨달음 노드", description: "깨달음 1티어 테스트 깨달음 노드 Lv.3", icon: "passive.png", effect: null },
    { name: "테스트 도약 노드", description: "도약 1티어 테스트 도약 노드 Lv.1", icon: "passive.png", effect: null },
  ];
  ark.effects = ark.effects.filter((effect) => !GONE_TREES.includes(treeOf(effect)));
  const enlightenment = ark.points.find((point) => point.name === "깨달음");
  // No "N랭크 M레벨" any more: the api reads no karma.
  Object.assign(enlightenment, { karmaLevel: null, description: "포인트 설명" });
  for (const effect of data.loadout.engravings.arkPassiveEffects ?? []) effect.abilityStoneLevel = null;
  const eq = data.analysis.equipment;
  const pieces = data.loadout.equipment.filter((item) => item.detail && item.detail.quality != null);
  if (name === TWO_PART_ABSENT) {
    for (const item of data.loadout.equipment)
      if (item.detail) Object.assign(item.detail, { quality: null, polishEffects: [], stoneEngravings: [] });
    data.loadout.equipment = data.loadout.equipment.filter((item) => item.type !== "어빌리티 스톤");
    ark.points = ark.points.filter((point) => !GONE_TREES.includes(point.name));
    Object.assign(eq, { qualityCount: 0, minQuality: null, maxQuality: null, averageQuality: null });
    eq.qualityGroups = (eq.qualityGroups ?? []).map((group) => ({ ...group, count: 0, min: null, max: null, average: null }));
    eq.arkPassivePoints = (eq.arkPassivePoints ?? []).filter((point) => !GONE_TREES.includes(point.name));
    data.analysis.arkPassive.points = (data.analysis.arkPassive.points ?? []).filter((point) => !GONE_TREES.includes(point.name));
  } else {
    for (const item of pieces) item.detail.quality = 0;
    for (const item of data.loadout.equipment) if (item.detail) Object.assign(item.detail, { polishEffects: [], stoneEngravings: [] });
    const stone = data.loadout.equipment.find((item) => item.type === "어빌리티 스톤");
    if (stone) stone.detail = null;
    for (const point of ark.points) if (GONE_TREES.includes(point.name)) Object.assign(point, { value: 0, description: "" });
    Object.assign(eq, { qualityCount: pieces.length, minQuality: 0, maxQuality: 0, averageQuality: 0 });
    eq.qualityGroups = (eq.qualityGroups ?? []).map((group) => (group.count ? { ...group, min: 0, max: 0, average: 0 } : group));
    for (const list of [eq.arkPassivePoints, data.analysis.arkPassive.points])
      for (const point of list ?? []) if (GONE_TREES.includes(point.name)) point.value = 0;
  }
  return data;
}
export function withKarma(data) {
  withArkSimulator(data);
  const point = data.loadout.arkPassive.points.find((item) => item.name === "깨달음");
  point.description = "6랭크 29레벨";
  point.karmaLevel = 29;
  return data;
}
