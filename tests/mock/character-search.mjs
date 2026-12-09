// Synthetic backend for e2e: character-search (split from tests/mock-backend.mjs, web mock split 12-01).
import { readFileSync } from "node:fs";
import { STAGGER_MANY, STAGGER_MISSING, STAGGER_OLD, counts, read, staggerSkills } from "./state.mjs";
import { ARK_UNREAD, ARMOR_GATE_NAMES, ARM_GUARD_UNREAD, AVATAR_NAME, AVATAR_ONE_PIECE, AVATAR_ONE_PIECE_ROWS, AVATAR_ROWS, AVATAR_UNREAD, AVATAR_UNREAD_ROWS, ESTHER_WEAPON, GEM_SWAP, GUARDED, GUARDED_EFFICIENCY, GUARD_CODE, GUARD_TEXT, KARMA_NAMES, MANY_GEMS, ROLE_ROSTER, TWO_PART_NAMES, TWO_TREES, UPGRADE_WEAPON, guardedArkReal, withAdvancedGear, withArkSimulator, withGemSwap, withKarma, withManyGems, withSampleGear, withSimulatorGear, withTwoPart, withTwoTrees, withUpgradeWeapon } from "./gear.mjs";
/** #2470: 상세 with the ark grid efficiency line at its longest text (a two-digit total, so a three-digit Lv). */
const ARK_LONG_TEXT = "아크효율긴값";

/** Segment 'search' of the mock's handler (moved as is from tests/mock-backend.mjs). */
export async function search({ url, send }) {
  if (url.pathname !== "/api/v1/characters/search") return send({}, 404);
  const name = url.searchParams.get("characterName");
  counts[name] = (counts[name] || 0) + 1;
  // '느린답…' (web #1959): a slow backend, 1.8 s per answer — past the simulator page's 1.2 s server wait and well inside
  // the 2.5 s it had before, so the first HTML alone tells the two apart (no wall-clock bound in the test).
  if (name?.startsWith("느린답")) await new Promise((done) => setTimeout(done, 1800));
  // '나중느림…' (web #2498): the first answer at once (the page opens by the quick path), every later one 1.8 s late
  // (a tab switch is a server render too, and it goes by the loading-screen path).
  if (name?.startsWith("나중느림") && counts[name] > 1) await new Promise((done) => setTimeout(done, 1800));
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
      : // '느린답미존재' (#2437): the not-found answer, 1.8 s late (past the page's 150 ms wait, so it goes by the loading screen).
        errors[name === "느린답미존재" ? "미존재" : name];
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
  if (name === STAGGER_MANY || name === STAGGER_OLD || name === STAGGER_MISSING) envelope.data.loadout.skills = staggerSkills();
  if (name.startsWith("실표본")) withSampleGear(envelope.data, name.slice(3));
  if (name === "재련상급") withAdvancedGear(envelope.data);
  if (KARMA_NAMES.includes(name)) withKarma(envelope.data);
  // 2부 day (screen list item 4): the removed fields dropped, or kept empty / zero.
  if (TWO_PART_NAMES.includes(name)) withTwoPart(envelope.data, name);
  if (name === TWO_TREES) withTwoTrees(envelope.data);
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
  if (name === "상세" || name === "아바타옛응답" || name === "아바타실제모양" || name === "상세서포터" || name === "역할판정불가" || name === "서포터옛응답" || name === "점수순서서폿" || name === "코어단계서폿" || name === "대세블레이드" || name === "가려짐긴값캐릭터" || name === "순위다섯자리긴값" || name === ARK_LONG_TEXT || name === "아크없음" || name === "효율준비중" || name === ARK_UNREAD || name === "팔찌못읽음" || name === "초상화" || name === "젬레벨모름" || name === GUARDED_EFFICIENCY) {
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
    // Specs that press 갱신 at once to get the rank again (web #2501: 갱신 asks for the rank too): no wait.
    if (/^(순위바뀜|순위줄어듦|갱신순위)/.test(name)) d.refreshAvailableAt = new Date(now - 1_000).toISOString();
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
    // #1109: the avatars as the api returned them for one saved real response (12 pieces: 4 base 전설 with one or
    // two-to-three 성향 types each, 3 lone pieces, 4 덧입기 with overlay true, 이동 효과 with none). Only the item names
    // are neutral here; type, grade, isInner, overlay, effects and tendencies are the api's, in its order.
    if (name === "아바타실제모양")
      d.avatars = [
        ["무기 아바타", "실제모양 무기", "전설", true, false, ["민첩 +2.00%"], t(["매력", 20])],
        ["머리 아바타", "실제모양 머리", "전설", true, false, ["민첩 +2.00%"], t(["담력", 20])],
        ["상의 아바타", "실제모양 상의", "전설", true, false, ["민첩 +2.00%"], t(["담력", 10], ["매력", 15])],
        ["하의 아바타", "실제모양 하의", "전설", true, false, ["민첩 +2.00%"], t(["지성", 5], ["담력", 10], ["매력", 10])],
        ["악기 아바타", "실제모양 악기", "영웅", false, false, [], t(["지성", 10])],
        ["얼굴1 아바타", "실제모양 얼굴1", "영웅", false, false, [], t(["매력", 5])],
        ["얼굴2 아바타", "실제모양 얼굴2", "영웅", false, false, [], t(["지성", 5])],
        ["무기 아바타", "실제모양 무기 덧입기", "영웅", false, true, ["민첩 +1.00%"], t(["담력", 10], ["매력", 5])],
        ["머리 아바타", "실제모양 머리 덧입기", "영웅", false, true, ["민첩 +1.00%"], t(["매력", 10], ["친절", 5])],
        ["상의 아바타", "실제모양 상의 덧입기", "영웅", false, true, ["민첩 +1.00%"], t(["담력", 5], ["친절", 15])],
        ["하의 아바타", "실제모양 하의 덧입기", "영웅", false, true, ["민첩 +1.00%"], t(["지성", 5], ["담력", 10], ["매력", 5])],
        ["이동 효과", "실제모양 이동 효과", "영웅", false, false, [], []],
      ].map(([type, name, grade, isInner, overlay, effects, tendencies]) => ({
        type, name, icon: null, grade, isSet: false, isInner, effects, tendencies, overlay,
      }));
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
    const supportRole = name === "상세서포터" || name === "서포터옛응답" || name === "점수순서서폿" || name === "코어단계서폿";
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
    // The longest the line can be for a total under 83.33%: +74.07% (Lv 888.84), 젬 옵션 +68.88% · 코어 포인트 +5.19%.
    if (name === ARK_LONG_TEXT) d.arkGridEfficiency.real = { ...d.arkGridEfficiency.real, percent: 74.07, optionsPercent: 68.88, pointsPercent: 5.19 };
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
    // All three trees' points, as a 1부 armory always lists them: the screen draws the trees the data has (2부 day
    // drops 진화 · 도약, character-2bu-fields.spec), so the detail character carries the three.
    if (name === "상세" && d.loadout.arkPassive && !process.env.MOCK_CHARACTER_FILE)
      d.loadout.arkPassive.points = [
        { name: "진화", value: 120, description: "포인트 설명" },
        { name: "깨달음", value: 95, description: "포인트 설명" },
        { name: "도약", value: 60, description: "포인트 설명" },
      ];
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
  // 희소 (#2435): a sparse character for the deferred panels (no ark grid, one gem and one card, unranked, no card record).
  if (name === "아크없음" || name === "희소" || name === "효율준비중" || name === ARK_UNREAD) {
    const efficiency = (real) => ({ percent: null, coresPercent: null, status: "UNSUPPORTED", reasonCode: "UNAVAILABLE", reason: "계산하지 않았어요.", lines: [], ruleVersion: "ark-grid-efficiency-v1", real });
    if (name === "아크없음" || name === "희소") {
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
  // 팔찌없음 (PM 총괄 12-02): no bracelet worn; the api answers its no-bracelet case (UNAVAILABLE, '팔찌 옵션이 없어…').
  // 팔찌없음서폿: the same for a supporter. 팔찌없음못읽음: a partly read character whose bracelet item is missing too —
  // the api's unreadable answer (PM-프론트 P2 on #2251: never 0% for missing data).
  if (name === "팔찌없음" || name === "팔찌없음서폿" || name === "팔찌없음못읽음") {
    envelope.data.loadout.equipment = envelope.data.loadout.equipment.filter((item) => item.type !== "팔찌");
    const unread = name === "팔찌없음못읽음";
    const real = {
      status: "UNSUPPORTED",
      reasonCode: unread ? "CHARACTER_DATA_UNREADABLE" : "UNAVAILABLE",
      reason: unread ? "팔찌 정보를 읽지 못해 계산하지 않았어요." : "팔찌 옵션이 없어 계산하지 않았어요.",
      role: name === "팔찌없음서폿" ? "SUPPORT" : "DEALER",
      percent: null, devilDamagePercent: null, ruleVersion: "bracelet-real-v1",
    };
    // api #1293 (CharacterResponse): with no bracelet item the outer block is built from `real` — percent null,
    // UNSUPPORTED, real's reasonCode and reason, no lines, the simulator's rule version.
    envelope.data.braceletEfficiency = {
      percent: null, status: "UNSUPPORTED", reasonCode: real.reasonCode, reason: real.reason, lines: [], ruleVersion: "combat-power-sim-v8",
      real,
    };
  }
  send(envelope);
}
