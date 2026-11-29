// 크리스탈 상품 골드 손익 (backlog row 15 PR2b, PM 총괄 11-29): an item the game's shop sells for blue crystals,
// against the same item bought on the market. The player picks a market-tradable item and its count, types the
// blue-crystal price they see in the game and their in-game crystal exchange rate; nothing is fetched from the shop
// (its stock changes twice a day) and no off-game rate is used, ever.
//   item gold  = ⌈count × market unit price⌉ (the same line rounding as the package values, lineGold)
//   cost gold  = crystal price × rate ÷ 100   (rate: gold for 100 blue crystals at the in-game exchange)
//   gain       = item gold − cost gold
//   break-even = ⌊item gold × 100 ÷ crystal price⌋: at or below that rate, buying with crystals wins
import { lineGold, UNTRADEABLE, type UnitPrice } from "./loa-shop";
import { WHOLE } from "./crystal-rate";

/**
 * Items the game's crystal shop has sold that the market also trades (a 2026-11-29 look at the official shop page:
 * the breaths and the 파편 pouches). Others it sells (회복물약, 카드 팩, 호감도 상자) cannot be traded, so they have no
 * market value to compare with.
 */
export const CRYSTAL_ITEMS = [
  "용암의 숨결",
  "빙하의 숨결",
  "운명의 파편 주머니(소)",
  "운명의 파편 주머니(중)",
  "운명의 파편 주머니(대)",
] as const;
export type CrystalItem = (typeof CRYSTAL_ITEMS)[number];
export const isCrystalItem = (value: unknown): value is CrystalItem => (CRYSTAL_ITEMS as readonly unknown[]).includes(value);

/** Largest count or crystal price the fields take (as the market tool's quantity). */
export const MAX_COUNT = 999_999;

/**
 * A typed count or crystal price: a positive whole number, else null. The exchange rate's rule (crystal-rate WHOLE):
 * commas only every three places, so a malformed entry is invalid, never read as another number ('1,5' is not 15,
 * codex P2 on #2043). Spaces around it are ignored.
 */
export function parseWhole(raw: string): number | null {
  const text = raw.trim();
  if (!WHOLE.test(text)) return null;
  const value = Number(text.replace(/,/g, ""));
  return value >= 1 && value <= MAX_COUNT ? value : null;
}

export type CrystalItemValue = {
  /** The market cannot trade it: nothing to compare. */
  untradeable: boolean;
  /** Gold of the items at the market price; null while unknown (no price, or not typed). */
  gold: number | null;
  /** Gold the crystals cost at the typed rate; null without a rate or a price. */
  cost: number | null;
  gain: number | null;
  /** The rate at or below which buying with crystals wins; null while the gold or the price is unknown. */
  breakEven: number | null;
};

export function crystalItemValue(input: {
  unitPrice: UnitPrice;
  count: number | null;
  crystalPrice: number | null;
  goldPer100: number | null;
}): CrystalItemValue {
  const { unitPrice, goldPer100 } = input;
  // The fields never give 0 or less, but the helper does not rely on that: break-even divides by the price.
  const count = input.count != null && input.count > 0 ? input.count : null;
  const crystalPrice = input.crystalPrice != null && input.crystalPrice > 0 ? input.crystalPrice : null;
  if (unitPrice === UNTRADEABLE) return { untradeable: true, gold: null, cost: null, gain: null, breakEven: null };
  // A unit price of 0 or less is unknown, never counted as 0 (as for the packages).
  const unit = unitPrice != null && Number.isFinite(unitPrice) && unitPrice > 0 ? unitPrice : null;
  const gold = unit != null && count != null ? lineGold(count * unit) : null;
  const cost = crystalPrice != null && goldPer100 != null && goldPer100 > 0 ? (crystalPrice * goldPer100) / 100 : null;
  return {
    untradeable: false,
    gold,
    cost,
    gain: gold != null && cost != null ? gold - cost : null,
    breakEven: gold != null && crystalPrice != null ? Math.floor((gold * 100) / crystalPrice) : null,
  };
}
