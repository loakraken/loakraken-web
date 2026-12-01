// 로아샵 효율 (checklist L45): an in-game shop package's contents valued at
// today's market prices, against its price in royal crystals. Formula
// confirmed by calc verification (2026-10-12):
//   gold value   = Σ ⌈qty × unit price⌉ per content line (market price ÷
//                  bundle size; a line within float error of a whole number
//                  is rounded instead — the comparison basis, 2026-10-14)
//   royal value  = gold × 2,750 ÷ (gold for 100 crystals at the in-game
//                  crystal exchange)  — 100 crystals = 2,750 royal crystals
//                  at the official shop (크리스탈 [200개] = 5,500)
//   gain         = royal value − package price
// Only the official path (royal → crystal → in-game exchange gold) is used;
// no off-game rate exists here (PM 총괄 2026-10-13). The exchange rate is
// typed by the player from the game and stays in this browser. Contents
// without a market price are "미확인", never 0, and block the gain; contents
// that cannot be traded at all (the price API's UNTRADEABLE) are left out of
// the gold and the gain is still computed (PM 총괄 2026-10-14, as on the
// comparison basis). 페온 is handled the same way: it has no market and no
// sourced gold value, so it is left out and named ("페온 n개 제외"); a package
// with nothing but 페온 is not valued at all (PM 총괄 2026-10-14, P3). Static data in
// data/loa-shop.json, from the official shop notices.
import raw from "./data/loa-shop.json";

export type ShopItem = {
  /** pheon: no market and no gold value; left out of the gold. */
  kind: "market" | "crystal" | "pheon";
  /** Market item name (or "크리스탈"). */
  name: string;
  /** Units per set. */
  qty: number;
  /** How the set holds them, from the notice. */
  detail: string | null;
};
export type ShopPackage = {
  id: string;
  name: string;
  priceRoyal: number;
  /** Sale period, the notice's words. */
  period: string;
  /**
   * When the sale ends, KST, from the notice: "N일 정기 점검 전" is that
   * Wednesday's maintenance start, 06:00 KST. null while "별도 안내 시".
   */
  endsAt: string | null;
  /**
   * The KST date an open-ended package ("별도 안내 시") was missing from the
   * official shop screen with no notice ending it: shown as "판매 여부 확인 안 됨",
   * never as plainly on sale. Absent while the official sources show it on sale.
   */
  saleUnconfirmed?: string;
  /** Purchase limit, the notice's words. */
  limit: string;
  /**
   * The most purchases that limit allows (per its period), read from the same notice (`source`) and kept as a number
   * here: the words are never parsed (backlog row 15, PM 총괄 11-29).
   */
  maxPurchases: number;
  /** A bonus set every `every` purchases; `text` is the notice's words. */
  bonus: { every: number; text: string } | null;
  source: string;
  items: ShopItem[];
};
export type ShopData = {
  version: string;
  checkedAt: string;
  sources: Record<string, { title: string; url: string; date: string }>;
  crystal: { royalPer100: number; source: string };
  unknown: string[];
  packages: ShopPackage[];
};

export const SHOP_DATA = raw as ShopData;

/** The purchases shown first: a full bonus round for a bonus package (3+1), else one. */
export const defaultPurchases = (pkg: ShopPackage) => (pkg.bonus ? Math.min(pkg.bonus.every, pkg.maxPurchases) : 1);

/** The purchase counts the player can pick, 1 to the limit (backlog row 15: 1 · 2 · 3+1). */
export const purchaseChoices = (pkg: ShopPackage) => Array.from({ length: pkg.maxPurchases }, (_, i) => i + 1);

/** A count's short label: "2회", and with its bonus sets "3+1" (every `every` purchases one more set). */
export const purchaseLabel = (pkg: ShopPackage, purchases: number) => {
  const bonus = pkg.bonus ? Math.floor(purchases / pkg.bonus.every) : 0;
  return bonus ? `${purchases}+${bonus}` : `${purchases}회`;
};

/**
 * Purchases and the sets they give. `purchases` (default: a full bonus round, or one) is held to 1..maxPurchases;
 * every `bonus.every` purchases add one bonus set, so sets = n + ⌊n / every⌋ (3 → 4, 2 → 2).
 */
export function purchasePlan(pkg: ShopPackage, purchases: number = defaultPurchases(pkg)) {
  const n = Number.isInteger(purchases) ? Math.min(Math.max(purchases, 1), pkg.maxPurchases) : defaultPurchases(pkg);
  const sets = n + (pkg.bonus ? Math.floor(n / pkg.bonus.every) : 0);
  return { purchases: n, sets, priceRoyal: pkg.priceRoyal * n };
}

/**
 * The player's choice for one package (backlog row 15): how many purchases, and which content lines (by their place
 * in the package) are left out. Left-out lines are out of the gold like an untradeable one and do not block the gain.
 */
export type PackageChoice = { purchases?: number; excluded?: readonly number[] };
/**
 * A content line the player may leave out, by the data: not 페온, which is always out. One the prices call untradeable
 * is out anyway: packageValue keeps it '거래 불가' and the screen offers no box for it.
 */
export const canExclude = (item: ShopItem) => item.kind !== "pheon";

/**
 * The address forms of those choices (backlog row 15, kept as the other choices are): `buy=<id>:<n>,…` for a count
 * other than the default, `drop=<id>:<i>_<j>,…` for the left-out lines by their place. Read back against the data: an
 * unknown package, a count out of 1..maxPurchases, the default count, a line that does not exist or cannot be left
 * out, or a repeat is dropped, and the rest is written in the data's order, so one choice has one address.
 */
export type Purchases = Readonly<Record<string, number>>;
export type Exclusions = Readonly<Record<string, readonly number[]>>;
const byId = (packages: readonly ShopPackage[]) => new Map(packages.map((p) => [p.id, p]));
const pairs = (raw: string) =>
  raw.split(",").flatMap((part) => {
    const at = part.lastIndexOf(":");
    return at > 0 ? [[part.slice(0, at), part.slice(at + 1)] as const] : [];
  });

export function readPurchases(raw: string | null | undefined, packages: readonly ShopPackage[] = SHOP_DATA.packages): Purchases {
  if (!raw) return {};
  const known = byId(packages);
  const out: Record<string, number> = {};
  for (const [id, value] of pairs(raw)) {
    const pkg = known.get(id);
    const n = /^\d+$/.test(value) ? Number(value) : NaN;
    if (pkg && !(id in out) && n >= 1 && n <= pkg.maxPurchases && n !== defaultPurchases(pkg)) out[id] = n;
  }
  return writeOrder(out, packages);
}
export const formatPurchases = (value: Purchases, packages: readonly ShopPackage[] = SHOP_DATA.packages) =>
  packages.filter((p) => p.id in value).map((p) => `${p.id}:${value[p.id]}`).join(",");

export function readExclusions(raw: string | null | undefined, packages: readonly ShopPackage[] = SHOP_DATA.packages): Exclusions {
  if (!raw) return {};
  const known = byId(packages);
  const out: Record<string, number[]> = {};
  for (const [id, value] of pairs(raw)) {
    const pkg = known.get(id);
    if (!pkg || id in out) continue;
    const lines = [...new Set(value.split("_").filter((v) => /^\d+$/.test(v)).map(Number))]
      .filter((i) => i < pkg.items.length && canExclude(pkg.items[i]))
      .sort((a, b) => a - b);
    if (lines.length) out[id] = lines;
  }
  return writeOrder(out, packages);
}
export const formatExclusions = (value: Exclusions, packages: readonly ShopPackage[] = SHOP_DATA.packages) =>
  packages.filter((p) => value[p.id]?.length).map((p) => `${p.id}:${value[p.id].join("_")}`).join(",");

function writeOrder<T>(value: Record<string, T>, packages: readonly ShopPackage[]): Record<string, T> {
  return Object.fromEntries(packages.filter((p) => p.id in value).map((p) => [p.id, value[p.id]]));
}

/** One line in or out: the package's new list of left-out lines, in order. */
export const toggleExcluded = (lines: readonly number[] = [], index: number) =>
  lines.includes(index) ? lines.filter((i) => i !== index) : [...lines, index].sort((a, b) => a - b);

/** Market item names a package list needs prices for. */
export const marketNames = (packages: ShopPackage[]) => [
  ...new Set(packages.flatMap((p) => p.items.filter((i) => i.kind === "market").map((i) => i.name))),
];

/** What `unitPrice` returns for a content that cannot be traded on the market. */
export const UNTRADEABLE = "untradeable" as const;
export type UnitPrice = number | null | typeof UNTRADEABLE;

export type ItemValue = ShopItem & {
  /** Cannot be traded: left out of the gold, does not block the gain. */
  untradeable: boolean;
  /** 페온: left out of the gold, does not block the gain. */
  pheon: boolean;
  /** Left out by the player (backlog row 15): out of the gold and the crystals, does not block the gain. */
  excluded: boolean;
  /** Units across the whole plan (sets × qty). */
  total: number;
  /** Gold per unit, or null when unknown (no market price, or no exchange rate for crystals). */
  unit: number | null;
  gold: number | null;
};
export type PackageValue = {
  purchases: number;
  sets: number;
  priceRoyal: number;
  items: ItemValue[];
  /** Gold of the contents whose value is known. */
  gold: number;
  /** Contents left out of `gold` because their value is unknown (these block the gain). */
  unknown: ItemValue[];
  /** Contents left out of `gold` because they cannot be traded. */
  untradeable: ItemValue[];
  /** 페온 contents, left out of `gold`. */
  pheon: ItemValue[];
  /** Nothing but 페온: no gold to value, so no gain either. */
  onlyPheon: boolean;
  /** Contents the player left out. */
  excluded: ItemValue[];
  /** The player left out every content that could be valued: nothing to value, so no gain either. */
  nothingLeft: boolean;
  /** Crystals the same royal crystals would buy at the official shop. */
  crystalsForPrice: number;
  /** Crystals inside the package. */
  crystals: number;
  /** null without an exchange rate, or while any content is unknown. */
  royalValue: number | null;
  gain: number | null;
};

/**
 * Gold of one content line: rounded up to whole gold, except that a total
 * within float error of a whole number (|x − round(x)| ≤ ε|x|) is that number,
 * so 1.1 × 100 = 110.00000000000001 stays 110 while 274.3 becomes 275.
 * null when not finite (comparison basis, calc verification 2026-10-14).
 */
export function lineGold(x: number): number | null {
  if (!Number.isFinite(x)) return null;
  return Math.abs(x - Math.round(x)) <= Number.EPSILON * Math.abs(x) ? Math.round(x) : Math.ceil(x);
}

/**
 * Values one package. `unitPrice(name)` is the market gold per unit, null when
 * unknown, or UNTRADEABLE when it cannot be traded at all; `goldPer100` is the in-game crystal exchange rate, or null when
 * the player has not entered it. `choice` (backlog row 15): the purchases (default a full bonus round, or one) and the
 * lines left out; with neither, the value is the same as before that choice existed.
 */
export function packageValue(
  pkg: ShopPackage,
  unitPrice: (name: string) => UnitPrice,
  goldPer100: number | null,
  royalPer100 = SHOP_DATA.crystal.royalPer100,
  choice: PackageChoice = {},
): PackageValue {
  const { purchases, sets, priceRoyal } = purchasePlan(pkg, choice.purchases);
  const out = new Set(choice.excluded ?? []);
  const items = pkg.items.map((item, index): ItemValue => {
    const total = item.qty * sets;
    const none = { ...item, total, untradeable: false, pheon: false, excluded: false, unit: null, gold: null };
    if (item.kind === "pheon") return { ...none, pheon: true };
    const price = item.kind === "crystal" ? (goldPer100 == null ? null : goldPer100 / 100) : unitPrice(item.name);
    // Untradeable first (#2039 P2-1): it is out anyway and stays '거래 불가', whatever the address asked to leave out.
    if (price === UNTRADEABLE) return { ...none, untradeable: true };
    if (out.has(index) && canExclude(item)) return { ...none, excluded: true };
    // A unit price of 0 or less is unknown, never counted as 0.
    const unit = price != null && Number.isFinite(price) && price > 0 ? price : null;
    return { ...none, unit, gold: unit == null ? null : lineGold(total * unit) };
  });
  const known = items.filter((i) => i.gold != null);
  const unknown = items.filter((i) => i.gold == null && !i.untradeable && !i.pheon && !i.excluded);
  const untradeable = items.filter((i) => i.untradeable);
  const pheon = items.filter((i) => i.pheon);
  const excluded = items.filter((i) => i.excluded);
  const onlyPheon = pheon.length > 0 && pheon.length === items.length;
  // Every line that could be valued was left out by the player (pheon and untradeable ones were out anyway).
  const nothingLeft = excluded.length > 0 && items.every((i) => i.excluded || i.pheon || i.untradeable);
  const gold = known.reduce((sum, i) => sum + (i.gold as number), 0);
  const crystals = items.filter((i) => i.kind === "crystal" && !i.excluded).reduce((sum, i) => sum + i.total, 0);
  const royalValue =
    goldPer100 && goldPer100 > 0 && !unknown.length && !onlyPheon && !nothingLeft ? (gold * royalPer100) / goldPer100 : null;
  return {
    purchases,
    sets,
    priceRoyal,
    items,
    gold,
    unknown,
    untradeable,
    pheon,
    onlyPheon,
    excluded,
    nothingLeft,
    crystalsForPrice: Math.floor((priceRoyal * 100) / royalPer100),
    crystals,
    royalValue,
    gain: royalValue == null ? null : royalValue - priceRoyal,
  };
}

/**
 * Without a typed exchange rate (A23: never ask for a value the player may
 * not have; PM 총괄 2026-10-17): the in-game crystal exchange rate (gold per
 * 100 blue crystals) at or below which the package gains.
 *   value(rate) = (M + C × rate/100) × R/rate = M × R/rate + C × R/100
 *   gain ≥ 0 ⇔ rate ≤ M × R / (P − C × R/100)
 * M = gold of the market contents, C = crystals inside, P = price in royal
 * crystals, R = royal crystals per 100 crystals. "always" when the crystals
 * alone are worth the price, "never" with nothing tradeable to value; null
 * while a market content has no price, or for 페온 only.
 */
export type BreakEven = { kind: "rate"; rate: number } | { kind: "always" } | { kind: "never" };
export function breakEvenRate(
  pkg: ShopPackage,
  unitPrice: (name: string) => UnitPrice,
  royalPer100 = SHOP_DATA.crystal.royalPer100,
  choice: PackageChoice = {},
): BreakEven | null {
  const value = packageValue(pkg, unitPrice, null, royalPer100, choice);
  if (value.onlyPheon || value.nothingLeft || value.unknown.some((item) => item.kind !== "crystal")) return null;
  const rest = value.priceRoyal - (value.crystals * royalPer100) / 100;
  if (rest <= 0) return { kind: "always" };
  if (value.gold <= 0) return { kind: "never" };
  return { kind: "rate", rate: Math.floor((value.gold * royalPer100) / rest) };
}

/** The typed exchange rate: a positive whole number of gold, or null (shared with the 시세 screen's crystal card). */
export { parseRate } from "./crystal-rate";

/** Whether the package is still on sale at `now` (epoch ms). */
export const onSale = (pkg: ShopPackage, now: number) => pkg.endsAt == null || now < Date.parse(pkg.endsAt);

/**
 * Packages on sale at `now`; those not ended but whose sale the official shop screen did not show
 * (saleUnconfirmed: no end notice either), in their own group rather than listed as on sale (11-19
 * recheck); and those whose sale has ended (kept, folded away on screen).
 */
export function splitBySale(packages: ShopPackage[], now: number) {
  return {
    current: packages.filter((p) => onSale(p, now) && p.saleUnconfirmed === undefined),
    unconfirmed: packages.filter((p) => onSale(p, now) && p.saleUnconfirmed !== undefined),
    past: packages.filter((p) => !onSale(p, now)),
  };
}

/**
 * How a package is sold (backlog row 15): 기간 판매 has an end in its notice, 상시 판매 runs '별도 안내 시' (no end
 * date). From the data alone, so the first HTML already filters.
 */
export const SALE_KINDS = [
  { value: "ALL", label: "전체" },
  { value: "LIMITED", label: "기간 판매" },
  { value: "ALWAYS", label: "상시 판매" },
] as const;
export type SaleKind = (typeof SALE_KINDS)[number]["value"];
export const saleKindOf = (pkg: ShopPackage): Exclude<SaleKind, "ALL"> => (pkg.endsAt == null ? "ALWAYS" : "LIMITED");
export const saleKindLabel = (pkg: ShopPackage) => SALE_KINDS.find((k) => k.value === saleKindOf(pkg))!.label;
/** The packages of that kind, in their order (ALL: every one). */
export const filterBySaleKind = (packages: ShopPackage[], kind: SaleKind) =>
  kind === "ALL" ? packages : packages.filter((p) => saleKindOf(p) === kind);

/**
 * Read out after a 판매 방식 press (#2035 P2): what the list now holds, also when nothing is on sale (the cards then
 * give way to a plain sentence that is not read by itself). Zero groups other than 판매 중 are left out.
 */
export function saleResultCopy(kind: SaleKind, counts: { current: number; unconfirmed: number; past: number }) {
  const name = kind === "ALL" ? "전체 패키지" : `${SALE_KINDS.find((k) => k.value === kind)!.label} 패키지`;
  const parts = [`판매 중 ${counts.current}개`];
  if (counts.unconfirmed) parts.push(`판매 확인 안 됨 ${counts.unconfirmed}개`);
  if (counts.past) parts.push(`지난 상품 ${counts.past}개`);
  return `${name}: ${parts.join(", ")}`;
}

/**
 * The list's place when nothing is on sale; points to the folded past items when there are any. With a kind chosen,
 * it says which kind has nothing on sale.
 */
export const shopEmptyCopy = (pastCount: number, kind: SaleKind = "ALL") => {
  const what = kind === "ALL" ? "패키지" : `${SALE_KINDS.find((k) => k.value === kind)!.label} 패키지`;
  return pastCount > 0 ? `지금 판매 중인 ${what}가 없어요. 지난 상품은 아래에서 볼 수 있어요.` : `지금 판매 중인 ${what}가 없어요.`;
};

/**
 * Stale data: every package's sale has ended and nobody re-checked the official
 * shop notices since the last one ended (checkedAt is a KST date). The test suite
 * runs this against the real clock, so a forgotten weekly update fails it.
 */
export function staleShopData(data: ShopData, now: number): string | null {
  if (!data.packages.length || data.packages.some((p) => onSale(p, now))) return null;
  const lastEnd = Math.max(...data.packages.map((p) => Date.parse(p.endsAt as string)));
  const checked = Date.parse(`${data.checkedAt}T23:59:59+09:00`);
  return checked < lastEnd
    ? `every package ended (last ${new Date(lastEnd).toISOString()}) but checkedAt ${data.checkedAt} is before it: re-check the official shop notices and update lib/tools/data/loa-shop.json`
    : null;
}

/** Consistency problems in the data; the test suite expects none. */
export function checkShopData(data: ShopData): string[] {
  const problems: string[] = [];
  if (!data.sources[data.crystal.source]) problems.push("crystal: unknown source");
  for (const [key, s] of Object.entries(data.sources))
    if (!s.url.startsWith("https://lostark.game.onstove.com/")) problems.push(`${key}: not an official page`);
  const ids = new Set<string>();
  for (const p of data.packages) {
    if (ids.has(p.id)) problems.push(`${p.id}: duplicate`);
    ids.add(p.id);
    if (!data.sources[p.source]) problems.push(`${p.id}: unknown source`);
    if (!Number.isInteger(p.priceRoyal) || p.priceRoyal <= 0) problems.push(`${p.id}: bad price`);
    if (!p.items.length) problems.push(`${p.id}: no items`);
    if (!Number.isInteger(p.maxPurchases) || p.maxPurchases < 1) problems.push(`${p.id}: bad maxPurchases`);
    // A bonus round must fit in the limit, or the 3+1 the notice offers could never be bought.
    else if (p.bonus && p.bonus.every > p.maxPurchases) problems.push(`${p.id}: bonus beyond maxPurchases`);
    for (const i of p.items) if (!Number.isInteger(i.qty) || i.qty <= 0) problems.push(`${p.id}: bad qty ${i.name}`);
    if (p.endsAt !== null && !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\+09:00$/.test(p.endsAt)) problems.push(`${p.id}: bad endsAt`);
    if (p.saleUnconfirmed !== undefined) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(p.saleUnconfirmed)) problems.push(`${p.id}: bad saleUnconfirmed`);
      // Only an open-ended sale can be in doubt; a dated one simply ends.
      if (p.endsAt !== null) problems.push(`${p.id}: saleUnconfirmed on a dated sale`);
    }
  }
  return problems;
}
