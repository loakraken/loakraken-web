import assert from "node:assert/strict";
import test from "node:test";
import { breakEvenRate, SHOP_DATA, UNTRADEABLE, checkShopData, filterBySaleKind, formatExclusions, formatPurchases, lineGold, marketNames, onSale, packageValue, parseRate, purchaseChoices, purchaseLabel, purchasePlan, readExclusions, readPurchases, toggleExcluded, saleKindLabel, saleKindOf, saleResultCopy, shopEmptyCopy, splitBySale, staleShopData, type SaleKind, type ShopData } from "../lib/tools/loa-shop";
import { goldText, signedGold } from "../lib/tools/format";

const pkg = (id: string) => SHOP_DATA.packages.find((p) => p.id === id)!;

test("shop data comes from official notices and is consistent", () => {
  assert.deepEqual(checkShopData(SHOP_DATA), []);
  // 크리스탈 [200개] = 5,500 로열 크리스탈 → 100개 = 2,750.
  assert.equal(SHOP_DATA.crystal.royalPer100, 2750);
  const broken = structuredClone(SHOP_DATA) as ShopData;
  broken.packages[0].source = "nowhere";
  broken.packages[1].items[0].qty = 0;
  const problems = checkShopData(broken);
  assert.ok(problems.some((p) => p.includes("unknown source")));
  assert.ok(problems.some((p) => p.includes("bad qty")));
});

test("the 3+1 package reproduces the calc verification sample (L45, 2026-10-12)", () => {
  // Fixture prices: 파괴석 결정 8.8, 수호석 결정 1.97, 상급 아비도스 271, 용암 508, 빙하 455; 100 크리스탈 = 27,300G.
  const prices: Record<string, number> = {
    "운명의 파괴석 결정": 8.8,
    "운명의 수호석 결정": 1.97,
    "상급 아비도스 융화 재료": 271,
    "용암의 숨결": 508,
    "빙하의 숨결": 455,
  };
  const value = packageValue(pkg("monthly-growth-plus"), (n) => prices[n] ?? null, 27300);
  assert.deepEqual(purchasePlan(pkg("monthly-growth-plus")), { purchases: 3, sets: 4, priceRoyal: 99000 });
  assert.deepEqual(
    value.items.map((i) => i.total),
    [60000, 180000, 2000, 560, 560],
  );
  assert.equal(Math.round(value.gold), 1963880);
  assert.equal(Math.round(value.gain!), 98827);
});

// Backlog row 15 (PR2): the purchase count and the lines the player leaves out. With neither chosen, every figure is
// the one above (the calc verification sample); the samples below go to 계산 검증 with this PR.
const growthPrices: Record<string, number> = {
  "운명의 파괴석 결정": 8.8,
  "운명의 수호석 결정": 1.97,
  "상급 아비도스 융화 재료": 271,
  "용암의 숨결": 508,
  "빙하의 숨결": 455,
};
const growthPrice = (n: string) => growthPrices[n] ?? null;

test("maxPurchases is the notice's limit as a number (the words are never parsed; this only checks they agree)", () => {
  for (const p of SHOP_DATA.packages) assert.ok(p.limit.includes(`${p.maxPurchases}회`), `${p.id}: ${p.maxPurchases} in '${p.limit}'`);
  assert.deepEqual(
    SHOP_DATA.packages.map((p) => [p.id, p.maxPurchases]),
    [
      ["monthly-growth-plus", 3],
      ["item-level-1700", 1],
      ["region-clear-kadarum", 1],
      ["hangawi-battle", 5],
      ["hangawi-life", 3],
      ["hangawi-card", 1],
      ["hangawi-peon", 3],
    ],
  );
  const broken = structuredClone(SHOP_DATA) as ShopData;
  broken.packages[0].maxPurchases = 2; // the 3+1 bonus could not be bought
  broken.packages[1].maxPurchases = 0;
  const problems = checkShopData(broken);
  assert.ok(problems.some((p) => p.includes("monthly-growth-plus: bonus beyond maxPurchases")));
  assert.ok(problems.some((p) => p.includes("item-level-1700: bad maxPurchases")));
});

test("purchase count: sets = n + ⌊n / every⌋, price = n × the price, held to 1..maxPurchases", () => {
  const growth = pkg("monthly-growth-plus");
  assert.deepEqual(purchaseChoices(growth), [1, 2, 3]);
  assert.deepEqual([1, 2, 3].map((n) => purchaseLabel(growth, n)), ["1회", "2회", "3+1"]);
  assert.deepEqual(purchasePlan(growth, 1), { purchases: 1, sets: 1, priceRoyal: 33000 });
  assert.deepEqual(purchasePlan(growth, 2), { purchases: 2, sets: 2, priceRoyal: 66000 });
  assert.deepEqual(purchasePlan(growth, 3), { purchases: 3, sets: 4, priceRoyal: 99000 });
  // The default is the full bonus round, as before; out of range is held to the range, a non-integer is the default.
  assert.deepEqual(purchasePlan(growth), purchasePlan(growth, 3));
  assert.deepEqual(purchasePlan(growth, 9), purchasePlan(growth, 3));
  assert.deepEqual(purchasePlan(growth, 0), purchasePlan(growth, 1));
  assert.deepEqual(purchasePlan(growth, 1.5), purchasePlan(growth, 3));
  const battle = pkg("hangawi-battle");
  assert.deepEqual(purchaseChoices(battle), [1, 2, 3, 4, 5]);
  assert.equal(purchaseLabel(battle, 5), "5회");
  assert.deepEqual(purchasePlan(battle), { purchases: 1, sets: 1, priceRoyal: 3300 });
  assert.deepEqual(purchasePlan(battle, 5), { purchases: 5, sets: 5, priceRoyal: 16500 });
  assert.deepEqual(purchaseChoices(pkg("item-level-1700")), [1]);
});

test("the 3+1 sample by purchase count (계산 검증): one set 490,970G, the bonus round is the better buy", () => {
  const growth = pkg("monthly-growth-plus");
  const at = (purchases: number) => packageValue(growth, growthPrice, 27300, undefined, { purchases });
  // Per set: 132,000 + 88,650 + 135,500 + 71,120 + 63,700 = 490,970G.
  assert.deepEqual([1, 2, 3].map((n) => at(n).gold), [490970, 981940, 1963880]);
  assert.deepEqual([1, 2, 3].map((n) => Math.round(at(n).gain!)), [16457, 32913, 98827]);
  // Break-even rate: the same for 1 and 2 (no bonus yet), higher with the bonus set.
  const rate = (purchases: number) => breakEvenRate(growth, growthPrice, undefined, { purchases });
  assert.deepEqual([1, 2, 3].map(rate), [
    { kind: "rate", rate: 40914 },
    { kind: "rate", rate: 40914 },
    { kind: "rate", rate: 54552 },
  ]);
  // No bonus: n purchases are n sets at n × the price.
  const battle = (purchases: number) => packageValue(pkg("hangawi-battle"), () => 100, 27300, undefined, { purchases });
  assert.deepEqual([1, 2, 5].map((n) => [battle(n).sets, battle(n).priceRoyal, battle(n).gold]), [
    [1, 3300, 35000],
    [2, 6600, 70000],
    [5, 16500, 175000],
  ]);
});

test("a line the player leaves out (계산 검증): out of the gold and the crystals, never blocks the gain", () => {
  const growth = pkg("monthly-growth-plus");
  const value = packageValue(growth, growthPrice, 27300, undefined, { excluded: [0] });
  assert.deepEqual(value.items.map((i) => i.excluded), [true, false, false, false, false]);
  assert.equal(value.items[0].gold, null);
  assert.equal(value.gold, 1963880 - 528000);
  assert.equal(Math.round(value.gain!), 45640);
  assert.deepEqual(breakEvenRate(growth, growthPrice, undefined, { excluded: [0] }), { kind: "rate", rate: 39885 });
  // With a count too: one purchase, 파괴석 and 빙하 out.
  const both = packageValue(growth, growthPrice, 27300, undefined, { purchases: 1, excluded: [0, 4] });
  assert.equal(both.gold, 295270);
  assert.equal(Math.round(both.gain!), -3257);
  assert.deepEqual(breakEvenRate(growth, growthPrice, undefined, { purchases: 1, excluded: [0, 4] }), { kind: "rate", rate: 24605 });
  // An unpriced line left out no longer blocks the gain.
  const noLava = (n: string) => (n === "용암의 숨결" ? null : growthPrice(n));
  assert.equal(packageValue(growth, noLava, 27300).gain, null);
  const lavaOut = packageValue(growth, noLava, 27300, undefined, { excluded: [3] });
  assert.deepEqual(lavaOut.unknown, []);
  assert.equal(Math.round(lavaOut.gain!), 70170);
  // 계산 검증 11-29 confirmed every sample here independently, and gave this break-even and the one above.
  assert.deepEqual(breakEvenRate(growth, noLava, undefined, { excluded: [3] }), { kind: "rate", rate: 46650 });
  // Everything left out: nothing to value, no gain and no break-even (never a loss of the whole price).
  const none = packageValue(growth, growthPrice, 27300, undefined, { excluded: [0, 1, 2, 3, 4] });
  assert.equal(none.nothingLeft, true);
  assert.equal(none.gain, null);
  assert.equal(breakEvenRate(growth, growthPrice, undefined, { excluded: [0, 1, 2, 3, 4] }), null);
  // A crystal line left out: out of the crystals too.
  const crystal = packageValue(pkg("item-level-1700"), () => null, 27300, undefined, { excluded: [0] });
  assert.equal(crystal.crystals, 0);
  assert.equal(crystal.nothingLeft, true);
  // An untradeable line stays '거래 불가' even when the address asks to leave it out (#2039 P2-1): same gold either way.
  const life = pkg("hangawi-life");
  const untradeable = (n: string) => (n === "고급 생명의 기운 회복물약" ? UNTRADEABLE : 50);
  const asked = packageValue(life, untradeable, 27300, undefined, { excluded: [0] });
  assert.deepEqual(asked.items.map((i) => [i.untradeable, i.excluded]), [[true, false], [false, false]]);
  assert.deepEqual([asked.excluded.length, asked.untradeable.length, asked.nothingLeft], [0, 1, false]);
  assert.equal(asked.gold, packageValue(life, untradeable, 27300).gold);
  // 페온 cannot be left out (it is always out); an unknown line number is ignored.
  const peon = packageValue(pkg("hangawi-peon"), () => null, 27300, undefined, { excluded: [0, 7] });
  assert.deepEqual([peon.excluded.length, peon.onlyPheon], [0, true]);
});

test("the address forms of the choices: canonical order, the defaults and anything unknown left out", () => {
  assert.deepEqual(readPurchases("hangawi-battle:5,monthly-growth-plus:1"), { "monthly-growth-plus": 1, "hangawi-battle": 5 });
  assert.equal(formatPurchases(readPurchases("hangawi-battle:5,monthly-growth-plus:1")), "monthly-growth-plus:1,hangawi-battle:5");
  // The default count, out of range, not a number, an unknown package, a repeat (first wins): left out.
  assert.deepEqual(readPurchases("monthly-growth-plus:3,hangawi-battle:6,hangawi-life:x,nowhere:2,hangawi-life:2,hangawi-life:3"), {
    "hangawi-life": 2,
  });
  assert.deepEqual(readPurchases(""), {});
  assert.deepEqual(readPurchases(null), {});
  assert.deepEqual(readExclusions("monthly-growth-plus:4_0_4,item-level-1700:0"), {
    "monthly-growth-plus": [0, 4],
    "item-level-1700": [0],
  });
  assert.equal(formatExclusions(readExclusions("item-level-1700:0,monthly-growth-plus:4_0")), "monthly-growth-plus:0_4,item-level-1700:0");
  // A line past the end, 페온, junk, an empty list: left out.
  assert.deepEqual(readExclusions("monthly-growth-plus:9_a,hangawi-peon:0,hangawi-battle:"), {});
  assert.deepEqual(toggleExcluded([0, 4], 4), [0]);
  assert.deepEqual(toggleExcluded([4], 1), [1, 4]);
  assert.deepEqual(toggleExcluded(undefined, 2), [2]);
});

test("no exchange rate or an unpriced content: shown side by side, never a gain", () => {
  const prices = (n: string) => (n === "용암의 숨결" ? null : 100);
  const noRate = packageValue(pkg("monthly-growth-plus"), () => 1, null);
  assert.equal(noRate.gain, null);
  assert.ok(noRate.gold > 0);
  const missing = packageValue(pkg("monthly-growth-plus"), prices, 27300);
  assert.deepEqual(
    missing.unknown.map((i) => i.name),
    ["용암의 숨결"],
  );
  assert.equal(missing.gain, null, "an unknown content is not counted as 0");
});

test("crystal packages: crystals the same price buys at the shop, valued only with the rate", () => {
  const value = packageValue(pkg("item-level-1700"), () => null, null);
  assert.equal(value.crystals, 2600);
  // 55,000 로열 크리스탈 = 크리스탈 2,000개(공식 상점 비율).
  assert.equal(value.crystalsForPrice, 2000);
  assert.equal(value.gain, null);
  const rated = packageValue(pkg("item-level-1700"), () => null, 27300);
  assert.equal(Math.round(rated.gain!), 71500 - 55000);
});

test("the exchange rate field takes a positive whole number only", () => {
  assert.equal(parseRate(""), null);
  assert.equal(parseRate("0"), null);
  assert.equal(parseRate("27,300"), 27300);
  assert.equal(parseRate("abc"), null);
});

test("a package past its last day is no longer on sale", () => {
  const kst = (iso: string) => Date.parse(`${iso}+09:00`);
  assert.equal(onSale(pkg("hangawi-battle"), kst("2026-10-13T12:00:00")), true);
  // "10월 21일(수) 정기 점검 전": still on sale at 05:59, over when maintenance starts at 06:00 (PM-프론트 #744 P3).
  assert.equal(onSale(pkg("hangawi-battle"), kst("2026-10-21T00:30:00")), true);
  assert.equal(onSale(pkg("hangawi-battle"), kst("2026-10-21T05:59:59")), true);
  assert.equal(onSale(pkg("hangawi-battle"), kst("2026-10-21T06:00:00")), false);
  assert.equal(onSale(pkg("monthly-growth-plus"), kst("2027-01-01T00:00:00")), true);
});

test("each content line rounds up to whole gold, as on the comparison basis (calc verification 2026-10-14)", () => {
  assert.equal(lineGold(274.3), 275);
  assert.equal(lineGold(274.0001), 275);
  assert.equal(lineGold(0.01), 1);
  // Within float error of a whole number: that number, not one more.
  assert.equal(1.1 * 100 === 110, false);
  assert.equal(lineGold(1.1 * 100), 110);
  assert.equal(lineGold(60000 * 8.8), 528000);
  assert.equal(lineGold(3 * 0.1), 1);
  assert.equal(lineGold(Infinity), null);
  assert.equal(lineGold(NaN), null);
  // Per line, not on the sum: two lines of 0.4 make 2, not 1.
  const p = structuredClone(SHOP_DATA.packages[0]);
  p.bonus = null;
  p.items = [
    { kind: "market", name: "가", qty: 1, detail: null },
    { kind: "market", name: "나", qty: 1, detail: null },
  ];
  const value = packageValue(p, () => 0.4, 27300);
  assert.deepEqual(value.items.map((i) => i.gold), [1, 1]);
  assert.equal(value.gold, 2);
  // A price of 0 is unknown, never counted as 0.
  const zero = packageValue(p, (n) => (n === "가" ? 0 : 0.4), 27300);
  assert.deepEqual(zero.unknown.map((i) => i.name), ["가"]);
  assert.equal(zero.gain, null);
});

test("로아샵 figures round the absolute value away from zero (its comparison basis)", () => {
  assert.equal(signedGold(-1087.5, "awayFromZero"), "−1,088");
  assert.equal(signedGold(1087.5, "awayFromZero"), "+1,088");
  assert.equal(signedGold(-1087.49, "awayFromZero"), "−1,087");
  assert.equal(goldText(-1087.5, "awayFromZero"), "-1,088");
  // The sign follows the value; a value that rounds to 0 has none (PM 총괄, unlike the basis' "−0").
  assert.equal(signedGold(-0.3, "awayFromZero"), "0");
  assert.equal(signedGold(-0.5, "awayFromZero"), "−1");
  assert.equal(signedGold(0, "awayFromZero"), "0");
  assert.equal(signedGold(1e-12, "awayFromZero"), "0");
  // The other tools keep .5 up.
  assert.equal(signedGold(-1087.5), "−1,087");
});

test("ended sales are split off from those on sale (folded on screen), by the KST end time in the data", () => {
  const kst = (iso: string) => Date.parse(`${iso}+09:00`);
  // Every end time is a KST timestamp; "정기 점검 전" is Wednesday 06:00.
  for (const p of SHOP_DATA.packages) if (p.endsAt) assert.match(p.endsAt, /T06:00:00\+09:00$/);
  const before = splitBySale(SHOP_DATA.packages, kst("2026-10-21T05:59:59"));
  assert.equal(before.past.length, 0);
  const after = splitBySale(SHOP_DATA.packages, kst("2026-10-21T06:00:00"));
  assert.deepEqual(after.past.map((p) => p.id), ["hangawi-battle", "hangawi-life", "hangawi-card", "hangawi-peon"]);
  assert.deepEqual(after.current.map((p) => p.id), ["item-level-1700", "region-clear-kadarum"]);
  // Not on the official shop screen and no end notice: its own group, never listed as on sale (11-19 recheck).
  assert.deepEqual(after.unconfirmed.map((p) => p.id), ["monthly-growth-plus"]);
  // A malformed end time is reported.
  const broken = structuredClone(SHOP_DATA) as ShopData;
  broken.packages[3].endsAt = "2026-10-21";
  assert.ok(checkShopData(broken).some((p) => p.includes("bad endsAt")));
});

test("stale-data guard: the file is stale once every package has ended and nobody re-checked the notices since", () => {
  // The real file, on the real clock: fails when a weekly update was forgotten.
  assert.equal(staleShopData(SHOP_DATA, Date.now()), null);
  const kst = (iso: string) => Date.parse(`${iso}+09:00`);
  const allEnded = structuredClone(SHOP_DATA) as ShopData;
  for (const p of allEnded.packages) p.endsAt ??= "2026-11-04T06:00:00+09:00";
  // Not yet ended, or re-checked on/after the last end: fine.
  assert.equal(staleShopData(allEnded, kst("2026-11-04T05:59:59")), null);
  allEnded.checkedAt = "2026-11-04";
  assert.equal(staleShopData(allEnded, kst("2026-11-10T00:00:00")), null);
  // Every package ended and the last check is before the last end: stale.
  allEnded.checkedAt = "2026-10-22";
  assert.match(staleShopData(allEnded, kst("2026-11-04T06:00:00")) ?? "", /re-check the official shop notices/);
  // Nothing on sale: said plainly, pointing to the folded past items only when there are some.
  assert.equal(shopEmptyCopy(4), "지금 판매 중인 패키지가 없어요. 지난 상품은 아래에서 볼 수 있어요.");
  assert.equal(shopEmptyCopy(0), "지금 판매 중인 패키지가 없어요.");
});

test("기간 판매 / 상시 판매 (backlog row 15): by the notice's end, the same split for on sale, unconfirmed and past", () => {
  // 상시 = '별도 안내 시' (no end date); 기간 = an end in the notice.
  for (const p of SHOP_DATA.packages) assert.equal(saleKindOf(p), p.period.includes("별도 안내 시") ? "ALWAYS" : "LIMITED", p.id);
  assert.equal(saleKindLabel(pkg("item-level-1700")), "상시 판매");
  assert.equal(saleKindLabel(pkg("hangawi-battle")), "기간 판매");
  const ids = (kind: SaleKind) => filterBySaleKind(SHOP_DATA.packages, kind).map((p) => p.id);
  assert.deepEqual(ids("ALL"), SHOP_DATA.packages.map((p) => p.id));
  assert.deepEqual(ids("ALWAYS"), ["monthly-growth-plus", "item-level-1700", "region-clear-kadarum"]);
  assert.deepEqual(ids("LIMITED"), ["hangawi-battle", "hangawi-life", "hangawi-card", "hangawi-peon"]);
  // Every package is one kind or the other, never both or neither.
  assert.equal(ids("ALWAYS").length + ids("LIMITED").length, SHOP_DATA.packages.length);
  // Filtered first, then split: the groups keep their meaning.
  const kst = (iso: string) => Date.parse(`${iso}+09:00`);
  const limited = splitBySale(filterBySaleKind(SHOP_DATA.packages, "LIMITED"), kst("2026-11-29T21:00:00"));
  assert.deepEqual([limited.current.length, limited.unconfirmed.length, limited.past.length], [0, 0, 4]);
  // The empty line says which kind has nothing on sale.
  assert.equal(shopEmptyCopy(4, "LIMITED"), "지금 판매 중인 기간 판매 패키지가 없어요. 지난 상품은 아래에서 볼 수 있어요.");
  assert.equal(shopEmptyCopy(0, "ALWAYS"), "지금 판매 중인 상시 판매 패키지가 없어요.");
  assert.equal(shopEmptyCopy(0, "ALL"), "지금 판매 중인 패키지가 없어요.");
});

test("판매 방식 rule on made-up packages (#2035 P3): no end = 상시, any end = 기간, whatever today's data holds", () => {
  const base = pkg("item-level-1700");
  const made = (id: string, endsAt: string | null, saleUnconfirmed?: string) =>
    ({ ...structuredClone(base), id, endsAt, ...(saleUnconfirmed ? { saleUnconfirmed } : {}) }) as typeof base;
  const kst = (iso: string) => Date.parse(`${iso}+09:00`);
  const now = kst("2026-11-29T21:00:00");
  const packages = [
    made("open", null),
    made("open-unconfirmed", null, "2026-11-29"),
    made("far", "2099-01-07T06:00:00+09:00"),
    made("ended", "2026-01-07T06:00:00+09:00"),
    made("ends-now", "2026-11-29T21:00:00+09:00"),
  ];
  assert.deepEqual(packages.map(saleKindOf), ["ALWAYS", "ALWAYS", "LIMITED", "LIMITED", "LIMITED"]);
  const split = (kind: SaleKind) => {
    const s = splitBySale(filterBySaleKind(packages, kind), now);
    return [s.current, s.unconfirmed, s.past].map((g) => g.map((p) => p.id));
  };
  assert.deepEqual(split("ALL"), [["open", "far"], ["open-unconfirmed"], ["ended", "ends-now"]]);
  assert.deepEqual(split("ALWAYS"), [["open"], ["open-unconfirmed"], []]);
  // A far-off end is still 기간 판매 and on sale; an end at this very moment is past.
  assert.deepEqual(split("LIMITED"), [["far"], [], ["ended", "ends-now"]]);
});

test("the read-out result after a 판매 방식 press (#2035 P2): every choice, also when nothing is on sale", () => {
  assert.equal(saleResultCopy("ALL", { current: 2, unconfirmed: 1, past: 4 }), "전체 패키지: 판매 중 2개, 판매 확인 안 됨 1개, 지난 상품 4개");
  assert.equal(saleResultCopy("LIMITED", { current: 0, unconfirmed: 0, past: 4 }), "기간 판매 패키지: 판매 중 0개, 지난 상품 4개");
  assert.equal(saleResultCopy("ALWAYS", { current: 2, unconfirmed: 1, past: 0 }), "상시 판매 패키지: 판매 중 2개, 판매 확인 안 됨 1개");
  assert.equal(saleResultCopy("LIMITED", { current: 0, unconfirmed: 0, past: 0 }), "기간 판매 패키지: 판매 중 0개");
});

test("untradeable contents are left out of the gold and the gain is still computed; a tradeable one without a price blocks it (PM 총괄 2026-10-14)", () => {
  const p = structuredClone(SHOP_DATA.packages[0]);
  p.bonus = null;
  p.priceRoyal = 1000;
  p.items = [
    { kind: "market", name: "가", qty: 10, detail: null },
    { kind: "market", name: "불가", qty: 5, detail: null },
  ];
  // Untradeable: out of the gold, listed, and the gain is computed from the rest.
  const out = packageValue(p, (n) => (n === "불가" ? UNTRADEABLE : 27.5), 27500);
  assert.deepEqual(out.untradeable.map((i) => i.name), ["불가"]);
  assert.deepEqual(out.unknown, []);
  assert.equal(out.gold, 275);
  assert.equal(out.items[1].gold, null);
  assert.equal(out.items[1].untradeable, true);
  // 275G × 2,750 ÷ 27,500 = 27.5 royal, gain 27.5 − 1,000.
  assert.equal(out.royalValue, 27.5);
  assert.equal(out.gain, 27.5 - 1000);
  // Tradeable but no price now: 미확인, and no gain.
  const missing = packageValue(p, (n) => (n === "불가" ? null : 27.5), 27500);
  assert.deepEqual(missing.unknown.map((i) => i.name), ["불가"]);
  assert.deepEqual(missing.untradeable, []);
  assert.equal(missing.gain, null);
  // Both at once: the unknown one still blocks the gain.
  p.items.push({ kind: "market", name: "없음", qty: 1, detail: null });
  const both = packageValue(p, (n) => (n === "불가" ? UNTRADEABLE : n === "없음" ? null : 27.5), 27500);
  assert.deepEqual([both.untradeable.length, both.unknown.length, both.gain], [1, 1, null]);
  // A package of untradeable contents only: 0 tradeable gold, the gain is −price.
  const life = packageValue(pkg("hangawi-life"), () => UNTRADEABLE, 27500);
  assert.equal(life.gold, 0);
  assert.equal(life.untradeable.length, 2);
  assert.equal(life.gain, -SHOP_DATA.packages.find((x) => x.id === "hangawi-life")!.priceRoyal);
});

test("페온 is left out of the gold like an untradeable content; a package of nothing but 페온 is not valued (PM 총괄 2026-10-14)", () => {
  const p = structuredClone(SHOP_DATA.packages[0]);
  p.bonus = null;
  p.priceRoyal = 1000;
  p.items = [
    { kind: "market", name: "가", qty: 10, detail: null },
    { kind: "pheon", name: "페온", qty: 30, detail: null },
  ];
  // 페온 is never asked for a price.
  assert.deepEqual(marketNames([p]), ["가"]);
  const asked: string[] = [];
  const mixed = packageValue(p, (n) => (asked.push(n), 27.5), 27500);
  assert.deepEqual(asked, ["가"]);
  assert.deepEqual(mixed.pheon.map((i) => i.name), ["페온"]);
  assert.deepEqual(mixed.unknown, []);
  assert.equal(mixed.onlyPheon, false);
  assert.equal(mixed.gold, 275);
  assert.equal(mixed.gain, 27.5 - 1000);
  // Nothing but 페온: no gold, no gain, and it is not 미확인 either.
  const only = packageValue(pkg("hangawi-peon"), () => 100, 27500);
  assert.equal(only.onlyPheon, true);
  assert.deepEqual(only.unknown, []);
  assert.equal(only.gold, 0);
  assert.equal(only.royalValue, null);
  assert.equal(only.gain, null);
  // 페온 with an unpriced tradeable content: the unknown one still blocks the gain.
  p.items.push({ kind: "market", name: "없음", qty: 1, detail: null });
  const blocked = packageValue(p, (n) => (n === "없음" ? null : 27.5), 27500);
  assert.deepEqual([blocked.pheon.length, blocked.unknown.length, blocked.gain], [1, 1, null]);
});

test("without a typed rate, the break-even exchange rate: a gain at it, a loss one gold above (A23, PM 총괄 2026-10-17)", () => {
  const prices: Record<string, number> = {
    "운명의 파괴석 결정": 8.8,
    "운명의 수호석 결정": 1.97,
    "상급 아비도스 융화 재료": 271,
    "용암의 숨결": 508,
    "빙하의 숨결": 455,
  };
  const unit = (n: string) => prices[n] ?? null;
  const growth = pkg("monthly-growth-plus");
  const be = breakEvenRate(growth, unit);
  assert.equal(be?.kind, "rate");
  const rate = (be as { rate: number }).rate;
  // gold × 2,750 ÷ 99,000, rounded down to whole gold.
  const gold = packageValue(growth, unit, 1).gold;
  assert.equal(rate, Math.floor((gold * 2750) / 99000));
  assert.ok(packageValue(growth, unit, rate).gain! >= 0);
  assert.ok(packageValue(growth, unit, rate + 1).gain! < 0);
  // Crystals alone worth more than the price: a gain at any rate.
  assert.deepEqual(breakEvenRate(pkg("item-level-1700"), () => null), { kind: "always" });
  // A market content without a price: not known yet.
  assert.equal(breakEvenRate(growth, (n) => (n === "용암의 숨결" ? null : unit(n))), null);
  // 페온 only: nothing to value.
  assert.equal(breakEvenRate(pkg("hangawi-peon"), () => 1), null);
});

test("an open-ended package missing from the official shop screen is marked, not claimed on sale (PM 총괄 2026-11-15)", () => {
  const growth = SHOP_DATA.packages.find((p) => p.id === "monthly-growth-plus");
  assert.equal(growth?.saleUnconfirmed, "2026-11-19");
  // The others are on the official shop screen (11-15, again 11-19) or end by date.
  assert.deepEqual(
    SHOP_DATA.packages.filter((p) => p.saleUnconfirmed).map((p) => p.id),
    ["monthly-growth-plus"],
  );
  const bad: ShopData = structuredClone(SHOP_DATA);
  bad.packages[0].saleUnconfirmed = "11-15";
  assert.ok(checkShopData(bad).includes("monthly-growth-plus: bad saleUnconfirmed"));
  const dated: ShopData = structuredClone(SHOP_DATA);
  const hangawi = dated.packages.find((p) => p.endsAt !== null)!;
  hangawi.saleUnconfirmed = "2026-11-15";
  assert.ok(checkShopData(dated).includes(`${hangawi.id}: saleUnconfirmed on a dated sale`));
});
