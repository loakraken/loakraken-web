import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  activeSkills,
  engravingBookString,
  sortEngravings,
  groupEquipment,
  otherSkillGems,
  parsePassiveNode,
  positionOf,
  qualityTier,
  refreshWindow,
  relativeAgo,
  remainingLabel,
  skillSummary,
  splitEffect,
  stoneBonus,
  type Skill,
} from "../lib/character/detail";
import type { Character } from "../lib/character/model";

const base = (): Character =>
  JSON.parse(
    readFileSync(
      new URL("./fixtures/character-full-data.json", import.meta.url),
      "utf8",
    ),
  );
test("position matches backend position-v1: class first, then enlightenment node of any tier", () => {
  const as = (className: string, ...descriptions: string[]) => {
    const data = base();
    data.className = className;
    data.loadout.arkPassive!.effects = descriptions.map((description) => ({
      name: "깨달음",
      description,
      icon: null,
      effect: null,
    }));
    return data;
  };
  assert.equal(
    positionOf(as("블래스터", "깨달음 1티어 포격 강화 Lv.1")),
    "DEALER",
    "non-support class",
  );
  assert.equal(
    positionOf(
      as(
        "바드",
        "깨달음 1티어 완벽한 화음 Lv.3",
        "<FONT color='#83E9FF'>깨달음</FONT> 2티어 <FONT>절실한 구원 Lv.3</FONT>",
      ),
    ),
    "SUPPORT",
    "2nd-tier support node",
  );
  assert.equal(
    positionOf(
      as(
        "홀리나이트",
        "깨달음 1티어 신성 보호 Lv.3",
        "깨달음 2티어 축복의 오라 Lv.3",
      ),
    ),
    "SUPPORT",
  );
  assert.equal(positionOf(as("발키리", "깨달음 1티어 해방자 Lv.3")), "SUPPORT");
  assert.equal(
    positionOf(as("바드", "깨달음 1티어 진실된 용맹 Lv.3")),
    "DEALER",
  );
  assert.equal(
    positionOf(as("도화가", "진화 1티어 치명 Lv.10")),
    null,
    "support class without a deciding node",
  );
  const backend = as("바드");
  (backend.analysis as Record<string, unknown>).position = "SUPPORT";
  assert.equal(positionOf(backend), "SUPPORT", "backend value wins");
});

test("refresh window uses refreshAvailableAt, else fetchedAt + 5 minutes", () => {
  const fetchedAt = "2026-10-05T03:00:00Z";
  const now = Date.parse("2026-10-05T03:02:00Z");
  const declared = refreshWindow(
    { fetchedAt, refreshAvailableAt: "2026-10-05T03:06:00Z" },
    now,
  );
  assert.equal(declared.remainingMs, 4 * 60_000);
  assert.equal(declared.estimated, false);
  const estimated = refreshWindow({ fetchedAt, refreshAvailableAt: null }, now);
  assert.equal(estimated.remainingMs, 3 * 60_000);
  assert.equal(estimated.estimated, true);
  assert.equal(refreshWindow({ fetchedAt }, now + 10 * 60_000).remainingMs, 0);
  assert.equal(relativeAgo(2 * 60_000 + 5), "2분 전");
  assert.equal(relativeAgo(10_000), "방금");
  assert.equal(remainingLabel(125_000), "2분 05초");
});

test("only invested skills count for part break and counter (backend guidance)", () => {
  const skill = (over: Partial<Skill>): Skill => ({
    name: "s",
    icon: null,
    level: 1,
    type: "일반",
    partBreakLevel: null,
    counter: false,
    tripods: [],
    rune: null,
    gemEffects: [],
    attackType: null,
    cooldown: null,
    skillType: null,
    ...over,
  });
  const skills = [
    skill({ name: "기본", partBreakLevel: 1, counter: true }),
    skill({ name: "사용", level: 14, partBreakLevel: 1 }),
    skill({ name: "카운터", level: 10, counter: true }),
    skill({
      name: "트포",
      tripods: [{ tier: 0, slot: 1, name: "t", icon: null, effect: null }],
    }),
    // 각성기·초각성기 (100/101): both of each pair are listed and the equipped
    // one is unknown, so they stay out of the default list, even when levelled.
    skill({ name: "각성", skillType: 100 }),
    skill({ name: "초각성기", skillType: 101, level: 10, rune: { name: "속행", icon: null, grade: "영웅", effect: null } }),
    // SkillType 1 (no name of its own, #1107) follows the normal rule: Lv.1 without anything is out, invested is in.
    skill({ name: "코드1 Lv1", skillType: 1 }),
    skill({ name: "코드1 사용", skillType: 1, level: 12 }),
    skill({ name: "모름", skillType: 7 }),
  ];
  assert.deepEqual(
    activeSkills(skills).map((item) => item.name),
    ["사용", "카운터", "트포", "코드1 사용"],
  );
  const summary = skillSummary(skills);
  assert.equal(summary.partBreakCount, 1);
  assert.equal(summary.partBreakLevel, 1);
  assert.equal(summary.counterCount, 1);
});

test("equipment groups follow the in-game slot order", () => {
  const item = (type: string) => ({
    type,
    name: type,
    icon: null,
    grade: null,
    detail: null,
  });
  const groups = groupEquipment(
    ["완갑", "무기", "반지", "투구", "팔찌", "보주", "어빌리티 스톤", "목걸이", "나침반"].map(
      item,
    ),
  );
  // 완갑 is equipment, right under the weapon (user 10-26), not a leftover.
  assert.deepEqual(
    groups.armor.map((e) => e.type),
    ["투구", "무기", "완갑"],
  );
  assert.deepEqual(
    groups.accessories.map((e) => e.type),
    ["목걸이", "반지"],
  );
  assert.equal(groups.stone?.type, "어빌리티 스톤");
  // The orb has its own place (under the stone), not a leftover.
  assert.equal(groups.orb?.type, "보주");
  assert.equal(groups.bracelet?.type, "팔찌");
  assert.deepEqual(
    groups.others.map((e) => e.type),
    ["나침반"],
  );
});

test("passive nodes, quality tiers and engraving book string", () => {
  assert.deepEqual(
    parsePassiveNode("<FONT>깨달음</FONT> 2티어 <FONT>포격 충전 Lv.3</FONT>"),
    { tree: "깨달음", tier: 2, node: "포격 충전", level: 3 },
  );
  assert.equal(parsePassiveNode("설명만 있음").tree, null);
  assert.equal(qualityTier(100), "max");
  assert.equal(qualityTier(91), "high");
  // Six bands like the game and the other armory sites: 100/90/70/30/10/0.
  assert.deepEqual(
    [100, 95, 75, 45, 15, 5, 0].map(qualityTier),
    ["max", "high", "good", "normal", "low", "poor", "poor"],
  );
  assert.equal(qualityTier(null), "none");
  assert.equal(
    engravingBookString([{ level: 4 }, { level: 4 }, { level: 3 }]),
    "443",
  );
  assert.equal(engravingBookString([{ level: null }]), null);
});

test("engravings sort by relic count, then stone level, then official order (user 10-31)", () => {
  // The capture: 아드레날린 3(스톤 3), 원한 0(스톤 2), 돌격대장 0, 기습의 대가 0, 안정된 상태 4 → "30004".
  const list = [
    { name: "아드레날린", level: 3, abilityStoneLevel: 3 },
    { name: "원한", level: 0, abilityStoneLevel: 2 },
    { name: "돌격대장", level: 0, abilityStoneLevel: null },
    { name: "기습의 대가", level: 0, abilityStoneLevel: null },
    { name: "안정된 상태", level: 4, abilityStoneLevel: null },
  ];
  const sorted = sortEngravings(list);
  assert.deepEqual(
    sorted.map((e) => e.name),
    ["안정된 상태", "아드레날린", "원한", "돌격대장", "기습의 대가"],
  );
  assert.equal(engravingBookString(sorted), "43000");
  // The input is not reordered in place.
  assert.equal(list[0].name, "아드레날린");
});

test("avatars group by slot (overlay shares the base slot) and effect lines sum by stat", async () => {
  const { avatarEffectTotals, avatarSlot } = await import("../lib/character/inner");
  const avatar = (type: string | null, effects: string[] = [], isInner = false) => ({
    type, name: "a", icon: null, grade: "전설", isSet: false, isInner, effects, tendencies: [],
  });
  assert.equal(avatarSlot(avatar("무기 아바타")), "무기");
  assert.equal(avatarSlot(avatar("무기 덧입기 아바타", [], true)), "무기");
  assert.equal(avatarSlot(avatar("이동 효과")), "이동 효과");
  assert.equal(avatarSlot(avatar(null)), "기타");
  assert.deepEqual(
    avatarEffectTotals([
      avatar("상의 아바타", ["민첩 +2.00%"]),
      avatar("하의 아바타", ["민첩 +1.00%", "특수 효과 설명"]),
      avatar("머리 아바타", ["힘 +1.50%"]),
    ]),
    [
      { name: "민첩", value: 3 },
      { name: "힘", value: 1.5 },
    ],
  );
});

test("avatar effect totals leave out 덧입기 avatars: overlay first, slot pairing only when it is absent (QA RC P0-1)", async () => {
  const { avatarEffectTotals } = await import("../lib/character/inner");
  type Overlay = boolean | null | undefined;
  const avatar = (type: string, grade: string, effect: string, isInner: boolean, overlay: Overlay) => ({
    type, name: "a", icon: null, grade, isSet: false, isInner, effects: [effect], tendencies: [],
    ...(overlay === undefined ? {} : { overlay }),
  });
  // The main reference character's shape (QA RC, api f6cc92d5): four 전설 bases at 민첩 +2% and four 영웅 덧입기 at +1% over them, marked.
  const shape = (overlay: (base: boolean) => Overlay) =>
    ["무기", "머리", "상의", "하의"].flatMap((slot) => [
      avatar(`${slot} 아바타`, "전설", "민첩 +2.00%", true, overlay(true)),
      avatar(`${slot} 아바타`, "영웅", "민첩 +1.00%", false, overlay(false)),
    ]);
  // The game applies +8% (계산 검증 11-15 table); develop summed +12%.
  assert.deepEqual(avatarEffectTotals(shape((base) => !base)), [{ name: "민첩", value: 8 }]);
  // No overlay field (an older api) or null (tooltip unreadable): the slot pairing finds the same four.
  assert.deepEqual(avatarEffectTotals(shape(() => undefined)), [{ name: "민첩", value: 8 }]);
  assert.deepEqual(avatarEffectTotals(shape(() => null)), [{ name: "민첩", value: 8 }]);
  // Never IsInner alone: a lone non-inner avatar applies, with or without the field (계산 검증: +6, not +4).
  const lone = [
    avatar("상의 아바타", "전설", "지능 +2.00%", true, false),
    avatar("하의 아바타", "전설", "지능 +2.00%", true, false),
    avatar("머리 아바타", "영웅", "지능 +1.00%", false, false),
    avatar("무기 아바타", "영웅", "지능 +1.00%", false, null),
  ];
  assert.deepEqual(avatarEffectTotals(lone), [{ name: "지능", value: 6 }]);
  // The mark decides over the type's words and the pairing: false counts, true never does.
  assert.deepEqual(
    avatarEffectTotals([
      avatar("상의 덧입기 아바타", "영웅", "힘 +1.00%", false, false),
      avatar("머리 아바타", "영웅", "힘 +1.00%", false, true),
    ]),
    [{ name: "힘", value: 1 }],
  );
});

test("gem kind follows the gem name and the base attack bonus is read from the set text", async () => {
  const { gemBaseAttack, gemKind } = await import("../lib/character/detail");
  assert.equal(gemKind("10레벨 겁화의 보석"), "겁");
  assert.equal(gemKind("8레벨 작열의 보석"), "작");
  assert.equal(gemKind("7레벨 멸화의 보석"), "멸");
  assert.equal(gemKind("5레벨 홍염의 보석"), "홍");
  assert.equal(gemKind("6레벨 광휘의 보석"), "겁");
  assert.equal(gemKind("6레벨 광휘의 보석", ["피해 28.00% 증가"]), "겁");
  assert.equal(gemKind("6레벨 광휘의 보석", ["재사용 대기시간 16.00% 감소"]), "작");
  assert.equal(gemKind(null), null);
  assert.equal(gemBaseAttack("<FONT COLOR='#FFD200'>기본 공격력</FONT> +4.95%"), 4.95);
  assert.equal(gemBaseAttack("효과 없음"), null);
});

test("stone bonus reads the 세공 bonus line and ignores stones without one", () => {
  const stone = (effects: { title: string; lines: string[] }[]) =>
    ({ type: "어빌리티 스톤", detail: { effects } }) as unknown as Parameters<typeof stoneBonus>[0];
  assert.equal(
    stoneBonus(stone([{ title: "세공 단계 보너스", lines: ["<FONT COLOR='#FFD200'>기본 공격력 +1.5%</FONT>"] }])),
    "기본 공격력 +1.50%",
  );
  // Real tooltip shape (backend LostArkEquipmentTooltipTest): the bonus is a line inside 무작위 각인 효과.
  assert.equal(
    stoneBonus(stone([{ title: "무작위 각인 효과", lines: ["[원한] 활성도 +6", "[레벨 보너스] 기본 공격력 +1.50%"] }])),
    "기본 공격력 +1.50%",
  );
  assert.equal(stoneBonus(stone([{ title: "무작위 각인 효과", lines: ["[원한] 활성도 +6"] }])), null);
  assert.equal(stoneBonus(null), null);
});

test("other equipped gems are the ones whose skill is not in the skill list (L34)", () => {
  const data = base();
  const gems = data.loadout.gems!;
  const names = data.loadout.skills!.map((skill) => skill.name);
  // The fixture's only gem sits on a listed skill: nothing else to show.
  gems.effects!.skills[0].name = "테스트 스킬";
  assert.deepEqual(otherSkillGems(gems, names), []);
  gems.items.push({ ...gems.items[0], slot: 1, name: "10레벨 작열의 보석", level: 10, grade: "고대" });
  gems.effects!.skills.push({ gemSlot: 1, name: "아이덴티티", description: ["재사용 대기시간 24.00% 감소"], option: null, icon: null });
  const other = otherSkillGems(gems, names);
  assert.equal(other.length, 1);
  assert.equal(other[0].effect.name, "아이덴티티");
  assert.equal(other[0].label, "10작");
  assert.equal(otherSkillGems(null, names).length, 0);
});

test("splitEffect: a bracelet line's value goes to its end; sentences stay whole", () => {
  assert.deepEqual(splitEffect("치명타 피해 +6.80%"), { name: "치명타 피해", value: "+6.80%" });
  assert.deepEqual(splitEffect("특화 +111"), { name: "특화", value: "+111" });
  assert.deepEqual(splitEffect("전투자원 자연 회복량 +8.00%"), { name: "전투자원 자연 회복량", value: "+8.00%" });
  assert.equal(splitEffect("추가 피해가 2.5% 증가한다.\n악마 및 대악마 계열 피해량이 2.5% 증가한다."), null);
  assert.equal(splitEffect("공격 적중 시 30초 동안 공격력이 증가한다."), null);
});
