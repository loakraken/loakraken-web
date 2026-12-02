import assert from "node:assert/strict";
import test from "node:test";
import {
  AVATAR_SLOTS,
  avatarSlots,
  avatarTendencyText,
  isOverlay,
  avatarTendencyTotals,
  decorationParts,
  rarestOwned,
} from "../lib/character/inner";

test("avatar slots: twelve in the game's order, worn items placed, empty ones null, others after", () => {
  // The official answer as it is: both avatars of a layered slot read "무기 아바타"; IsInner is true for the
  // base one (worn underneath) and false for the 덧입기. Slots without a 덧입기 (이동 효과, 얼굴, 악기) are false.
  const avatar = (type: string, name: string, isInner: boolean | null = false) =>
    ({ type, name, icon: null, grade: "영웅", isSet: false, isInner, effects: [], tendencies: [] }) as Parameters<typeof avatarSlots>[0][number];
  const rows = avatarSlots([
    avatar("무기 아바타", "검", true),
    avatar("무기 아바타", "검 덧입기", false),
    avatar("이동 효과", "폭풍우", false),
    avatar("머리 덧입기 아바타", "모자"),
    avatar("특수 아바타", "기타 장식"),
  ]);
  assert.deepEqual(rows.slice(0, 12).map((row) => row.slot), [...AVATAR_SLOTS]);
  assert.equal(rows[0].avatar?.name, "검");
  assert.equal(rows[1].avatar?.name, "검 덧입기");
  assert.equal(rows[7].avatar?.name, "모자");
  assert.equal(rows[11].avatar?.name, "폭풍우");
  assert.equal(rows[2].avatar, null);
  assert.deepEqual(rows.slice(12).map((row) => [row.slot, row.avatar?.name]), [["특수", "기타 장식"]]);
});

test("기본 vs 덧입기 follows IsInner as the game shows it (user 11-12, in game): true = 기본, false = 덧입기", () => {
  const avatar = (type: string, name: string, isInner: boolean | null) =>
    ({ type, name, icon: null, grade: "전설", isSet: false, isInner, effects: [], tendencies: [] }) as Parameters<typeof avatarSlots>[0][number];
  // A real character: 속삭이는 영원 (귀속, 전설) in the base slots, 7주년 궤적 (이벤트, 영웅) in the 덧입기 slots.
  const worn = [
    avatar("상의 아바타", "7주년 궤적 상의", false),
    avatar("상의 아바타", "속삭이는 영원 상의", true),
    avatar("하의 아바타", "속삭이는 영원 하의", true),
    avatar("하의 아바타", "7주년 궤적 하의", false),
  ];
  const slot = (name: string) => avatarSlots(worn).find((row) => row.slot === name)?.avatar?.name;
  assert.equal(slot("상의"), "속삭이는 영원 상의");
  assert.equal(slot("상의 덧입기"), "7주년 궤적 상의");
  assert.equal(slot("하의"), "속삭이는 영원 하의");
  assert.equal(slot("하의 덧입기"), "7주년 궤적 하의");
  // A base alone stays the base; a slot with no 덧입기 is never one; an unknown flag reads as the base.
  const base = avatar("하의 아바타", "속삭이는 영원 하의", true);
  const over = avatar("하의 아바타", "7주년 궤적 하의", false);
  assert.equal(isOverlay(base, [base, over]), false);
  assert.equal(isOverlay(over, [base, over]), true);
  assert.equal(isOverlay(avatar("이동 효과", "폭풍우", false), worn), false);
  assert.equal(isOverlay(avatar("얼굴1 아바타", "눈", false), worn), false);
  assert.equal(isOverlay(avatar("상의 아바타", "옛 답", null), []), false);
  assert.equal(isOverlay(avatar("머리 덧입기 아바타", "모자", null), []), true);
});

test("IsInner false worn alone in its slot is the base, not a 덧입기 (PM 총괄 11-15, saved raws)", () => {
  const avatar = (type: string, name: string, isInner: boolean | null) =>
    ({ type, name, icon: null, grade: "영웅", isSet: false, isInner, effects: [], tendencies: [] }) as Parameters<typeof avatarSlots>[0][number];
  // As the official answer has it: a lone 영웅 avatar can read IsInner=false and has no "(덧입기 슬롯에 착용 중)" line;
  // the real 덧입기 always sits next to an IsInner=true avatar in the same slot.
  const lone = avatar("머리 아바타", "혼자 쓴 모자", false);
  const worn = [
    lone,
    avatar("상의 아바타", "기본 상의", true),
    avatar("상의 아바타", "덧입은 상의", false),
    avatar("하의 아바타", "혼자 입은 하의", false),
  ];
  assert.equal(isOverlay(lone, worn), false);
  const slot = (name: string) => avatarSlots(worn).find((row) => row.slot === name)?.avatar?.name;
  assert.equal(slot("머리"), "혼자 쓴 모자");
  assert.equal(slot("머리 덧입기"), undefined);
  assert.equal(slot("하의"), "혼자 입은 하의");
  assert.equal(slot("하의 덧입기"), undefined);
  assert.equal(slot("상의"), "기본 상의");
  assert.equal(slot("상의 덧입기"), "덧입은 상의");
});

test("One-piece (상의&하의) avatars come as 상의 아바타 and pair in 상의 (PM 총괄 11-15, saved raws)", () => {
  const avatar = (type: string, name: string, isInner: boolean | null) =>
    ({ type, name, icon: null, grade: "영웅", isSet: false, isInner, effects: [], tendencies: [] }) as Parameters<typeof avatarSlots>[0][number];
  // The two shapes in the saved raws: a one-piece 덧입기 over a separate 상의 and 하의 base, and a one-piece worn alone.
  const over = [avatar("상의 아바타", "기본 상의", true), avatar("하의 아바타", "기본 하의", true), avatar("상의 아바타", "덧입은 상하의", false)];
  const slotOf = (worn: ReturnType<typeof avatar>[], name: string) => avatarSlots(worn).find((row) => row.slot === name)?.avatar?.name;
  assert.equal(slotOf(over, "상의"), "기본 상의");
  assert.equal(slotOf(over, "하의"), "기본 하의");
  assert.equal(slotOf(over, "상의 덧입기"), "덧입은 상하의");
  assert.equal(slotOf(over, "하의 덧입기"), undefined);
  const alone = [avatar("상의 아바타", "혼자 입은 상하의", false)];
  assert.equal(slotOf(alone, "상의"), "혼자 입은 상하의");
  assert.equal(slotOf(alone, "상의 덧입기"), undefined);
  assert.equal(avatarSlots(alone).length, AVATAR_SLOTS.length);
});

test("api overlay (api #941) decides when it is true or false; null and absent fall back to pairing (PM 총괄 11-15)", () => {
  type Avatar = Parameters<typeof avatarSlots>[0][number];
  const avatar = (type: string, name: string, isInner: boolean | null, overlay?: boolean | null) =>
    ({
      type,
      name,
      icon: null,
      grade: "영웅",
      isSet: false,
      isInner,
      effects: [],
      tendencies: [],
      ...(overlay === undefined ? {} : { overlay }),
    }) as Avatar;
  const slotOf = (worn: Avatar[], name: string) => avatarSlots(worn).find((row) => row.slot === name)?.avatar?.name;

  // true: a 덧입기 even over an empty base (the pairing rule's known gap).
  const lone = avatar("머리 아바타", "덧입은 모자", false, true);
  assert.equal(isOverlay(lone, [lone]), true);
  assert.equal(slotOf([lone], "머리 덧입기"), "덧입은 모자");
  assert.equal(slotOf([lone], "머리"), undefined);
  // true in a slot with no 덧입기 one stays in its own slot (no made-up "얼굴1 덧입기").
  const face = avatar("얼굴1 아바타", "얼굴", false, true);
  assert.equal(isOverlay(face, [face]), false);

  // false: the base, even when IsInner is false next to a true one (the mark says it is not worn as a 덧입기).
  const base = avatar("상의 아바타", "기본 상의", true, false);
  const notMarked = avatar("상의 아바타", "표시 없는 상의", false, false);
  assert.equal(isOverlay(notMarked, [base, notMarked]), false);
  // The mark wins over the type's words too (codex #1682): a type naming 덧입기 with overlay false is the base.
  const namedOverlay = avatar("상의 덧입기 아바타", "이름만 덧입기", false, false);
  assert.equal(isOverlay(namedOverlay, [base, namedOverlay]), false);
  // With no mark (null / older api) the type's words still count, as before.
  assert.equal(isOverlay(avatar("상의 덧입기 아바타", "표시 모름", false, null), [base]), true);

  // null (tooltip unreadable) and absent (an api before #941): the pairing rule, as before.
  for (const flag of [null, undefined]) {
    const top = avatar("상의 아바타", "기본 상의", true, flag);
    const over = avatar("상의 아바타", "덧입은 상의", false, flag);
    const alone = avatar("하의 아바타", "혼자 입은 하의", false, flag);
    const worn = [top, over, alone];
    assert.equal(isOverlay(over, worn), true, `${flag}: paired false is the 덧입기`);
    assert.equal(isOverlay(alone, worn), false, `${flag}: lone false is the base`);
    assert.equal(slotOf(worn, "상의 덧입기"), "덧입은 상의");
    assert.equal(slotOf(worn, "하의"), "혼자 입은 하의");
  }
});

test("아바타 성향 (user 11-02): a line per avatar, totals in the game's order, nothing when none", () => {
  type Avatar = Parameters<typeof avatarTendencyTotals>[0][number];
  const avatar = (tendencies: { type: string | null; point: number | null }[] | undefined) =>
    ({ type: "상의 아바타", name: "a", icon: null, grade: "전설", isSet: false, isInner: false, effects: [], tendencies }) as Avatar;
  const coat = avatar([{ type: "지성", point: 10 }, { type: "담력", point: 5 }, { type: "매력", point: 5 }, { type: "친절", point: 5 }]);
  const pants = avatar([{ type: "담력", point: 5 }, { type: "매력", point: 15 }]);
  // The api's order is kept on the line; zero and nameless points are dropped.
  assert.equal(avatarTendencyText(coat), "지성 10 · 담력 5 · 매력 5 · 친절 5");
  assert.equal(avatarTendencyText(avatar([{ type: "친절", point: 0 }, { type: null, point: 5 }])), "");
  assert.equal(avatarTendencyText(avatar([])), "");
  // Totals: 지성·담력·매력·친절, any other type after them.
  assert.deepEqual(avatarTendencyTotals([pants, avatar([{ type: "새 성향", point: 3 }]), coat]), [
    { type: "지성", point: 10 },
    { type: "담력", point: 10 },
    { type: "매력", point: 20 },
    { type: "친절", point: 5 },
    { type: "새 성향", point: 3 },
  ]);
  // An api before the field (missing or empty everywhere): nothing to show, never zeros.
  assert.deepEqual(avatarTendencyTotals([avatar(undefined), avatar([])]), []);
  assert.equal(avatarTendencyText(avatar(undefined)), "");
});

test("아바타 성향 total leaves out 덧입기 avatars, by the same rule as the effect total (PM 총괄 11-15)", () => {
  type Avatar = Parameters<typeof avatarTendencyTotals>[0][number];
  const avatar = (isInner: boolean, overlay: boolean | null | undefined, point: number) =>
    ({
      type: "상의 아바타", name: "a", icon: null, grade: "전설", isSet: false, isInner, effects: [],
      tendencies: [{ type: "지성", point }],
      ...(overlay === undefined ? {} : { overlay }),
    }) as Avatar;
  // The mark decides: the 덧입기's 지성 5 does not apply.
  assert.deepEqual(avatarTendencyTotals([avatar(true, false, 10), avatar(false, true, 5)]), [{ type: "지성", point: 10 }]);
  // No mark (older api) or null: the slot pairing finds the same 덧입기.
  for (const overlay of [undefined, null])
    assert.deepEqual(avatarTendencyTotals([avatar(true, overlay, 10), avatar(false, overlay, 5)]), [
      { type: "지성", point: 10 },
    ]);
  // Never IsInner alone: a lone non-inner avatar's points apply.
  assert.deepEqual(avatarTendencyTotals([avatar(false, false, 5)]), [{ type: "지성", point: 5 }]);
});

test("가장 희귀한 보유: lowest share among finished items, unknown shares left out", () => {
  const item = (name: string, point: number, maxPoint: number) => ({ name, point, maxPoint });
  const items = [item("가", 1, 1), item("나", 1, 1), item("다", 0, 1), item("라", 5, 5), item("마", 1, 1)];
  const shares: Record<string, number> = { 가: 40.2, 나: 3.1, 다: 0.4, 라: 3.1 };
  const shareOf = (name: string | null) => (name ? shares[name] ?? null : null);
  // 다 is rarer but not finished; 라 ties 나 later in the list; 마 has no share.
  assert.deepEqual(rarestOwned(items as never, shareOf), { name: "나", share: 3.1 });
  assert.equal(rarestOwned([item("다", 0, 1)] as never, shareOf), null);
});

test("휘장·문양 장식: official addresses become pictures, names stay text, other addresses are dropped", () => {
  const emblem = "https://cdn-lostark.game.onstove.com/efui_iconatlas/playerinfodecobrooch/playerinfodecobrooch_97.png";
  const symbol = "https://cdn-lostark.game.onstove.com/efui_iconatlas/playerinfodecoclassdeco_default/playerinfodecoclassdeco_default_3.png";
  assert.deepEqual(decorationParts({ emblems: [emblem, ` ${emblem} `], symbol }), {
    emblems: [
      { kind: "image", url: emblem, alt: "휘장 1" },
      { kind: "image", url: emblem, alt: "휘장 2" },
    ],
    symbol: { kind: "image", url: symbol, alt: "문양 장식" },
  });
  // A name (an older answer) is shown as it is.
  assert.deepEqual(decorationParts({ emblems: ["별빛 문장"], symbol: "새벽 심볼" }), {
    emblems: [{ kind: "text", text: "별빛 문장" }],
    symbol: { kind: "text", text: "새벽 심볼" },
  });
  // Any other host, plain http, a script address or a bare file name: neither a picture nor text.
  assert.deepEqual(
    decorationParts({ emblems: ["https://example.com/a.png", "http://cdn-lostark.game.onstove.com/a.png", "javascript:alert(1)", "emblem-1.png", "  "], symbol: "//example.com/s.png" }),
    { emblems: [], symbol: null },
  );
  assert.deepEqual(decorationParts({ emblems: [], symbol: null }), { emblems: [], symbol: null });
});