"use client";
// 크리스탈 상품 골드 손익 (backlog row 15 PR2b, PM 총괄 11-29): a calculator under the 로아샵 package list. The player
// picks a market-tradable item and how many the lot gives, types the blue-crystal price the game's shop shows and
// (above, shared with the packages) their in-game crystal exchange rate. Nothing about the shop's stock is fetched or
// kept: it changes twice a day. Only the in-game exchange rate is used, never an off-game one.
import { useId, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { postMaterialPrices } from "@/lib/market/client";
import type { PriceBasis } from "@/lib/market/model";
import { retryLabel } from "@/lib/api/rate-limit";
import { useRateLimit } from "@/lib/api/use-rate-limit";
import { MINUTE } from "@/components/home/clock";
import { goldText, signedGold } from "@/lib/tools/format";
import { UNTRADEABLE, type UnitPrice } from "@/lib/tools/loa-shop";
import { CRYSTAL_ITEMS, crystalItemValue, isCrystalItem, parseWhole, type CrystalItem } from "@/lib/tools/crystal-item";
import { Select } from "@/components/ui/select";
import shop from "./loa-shop.module.css";
import styles from "./crystal-item.module.css";

const ITEM_OPTIONS = CRYSTAL_ITEMS.map((name) => ({ value: name, label: name }));

// The shop tool's rounding (half away from zero, PM 총괄 2026-10-14).
const count = (value: number) => goldText(value, "awayFromZero");
const signed = (value: number) => signedGold(value, "awayFromZero");
const COUNT_INVALID = "개수는 1 이상의 정수로 넣어 주세요.";
const PRICE_INVALID = "블루 크리스탈 가격은 1 이상의 정수로 넣어 주세요.";
// Both wrong: one line names both (codex P3 on #2043: the price field had no error until the count was fixed). Shorter
// than the price's, so the slot stays one line at 320 (with '블루 크리스탈' it wrapped there and added an empty line).
const BOTH_INVALID = "개수와 가격은 1 이상의 정수로 넣어 주세요.";
// Every message sizes the error slot: it is as tall as the tallest one would be here (they wrap at 320 when zoomed).
const MESSAGES = [COUNT_INVALID, PRICE_INVALID, BOTH_INVALID];

export function CrystalItemCalc({ basis, rate }: { basis: PriceBasis; rate: number | null }) {
  const [item, setItem] = useState<CrystalItem>(CRYSTAL_ITEMS[0]);
  const [countText, setCountText] = useState("");
  const [priceText, setPriceText] = useState("");
  const ids = { item: useId(), count: useId(), price: useId(), hint: useId(), error: useId() };
  const lot = parseWhole(countText);
  const crystalPrice = parseWhole(priceText);
  // Asked only once a count is typed: an untouched calculator costs no request.
  const prices = useQuery({
    queryKey: ["crystal-item-price", basis, item],
    queryFn: ({ signal }) => postMaterialPrices({ priceBasis: basis, names: [item] }, signal),
    enabled: lot != null,
    staleTime: MINUTE,
    retry: false,
    refetchOnWindowFocus: false,
  });
  // A failed ask is said (retry is off): never left reading as still loading. A rate limit's wait, as on the shop page.
  const limit = useRateLimit(prices.error);
  const line = prices.data?.data.items.find((p) => p.name === item);
  const unitPrice: UnitPrice =
    line?.status === "PRICED" && line.unitPriceGold != null ? line.unitPriceGold : line?.status === "UNTRADEABLE" ? UNTRADEABLE : null;
  const value = crystalItemValue({ unitPrice, count: lot, crystalPrice, goldPer100: rate });
  const countInvalid = countText.trim() !== "" && lot == null;
  const priceInvalid = priceText.trim() !== "" && crystalPrice == null;
  // One line names the wrong fields; each field it names points at it.
  const error = countInvalid && priceInvalid ? BOTH_INVALID : countInvalid ? COUNT_INVALID : priceInvalid ? PRICE_INVALID : "";
  const describedBy = (invalid: boolean) => (invalid ? `${ids.error} ${ids.hint}` : ids.hint);

  // Always two lines (as the package cards' verdict), so typing or a price arriving only changes text.
  const [first, second]: [ReactNode, ReactNode] = value.untradeable
    ? ["이 품목은 거래소에서 사고팔 수 없어 골드로 비교할 수 없어요.", "다른 품목을 골라 주세요."]
    : lot == null || crystalPrice == null
      ? ["개수와 크리스탈 가격을 넣으면 계산해요.", "게임 안 상점에 보이는 개수와 블루 크리스탈 가격이에요."]
      : value.gold == null
        ? prices.isError && !prices.isFetching
          ? [
              // Short, so it fits the line's room at 320; a rate limit's wait is in the button's own label.
              "거래소 시세를 불러오지 못했어요.",
              // A text button on the second line, so the two-line room stays; 44px to tap through hit-44.
              <button
                key="retry"
                type="button"
                className={`${styles.retry} hit-44`}
                aria-disabled={limit.seconds > 0 || undefined}
                onClick={() => limit.seconds === 0 && prices.refetch()}
              >
                {/* The wait ticks every second inside the result's live region, so it is shown but not read (codex P2
                    on #2043): the name a screen reader hears changes only when the wait starts and ends. */}
                <span aria-hidden="true">{retryLabel(limit.seconds, "시세 다시 불러오기")}</span>
                <span className="sr-only">{limit.seconds > 0 ? "잠시 뒤 시세 다시 불러오기" : "시세 다시 불러오기"}</span>
              </button>,
            ]
          : prices.isFetching || !prices.data
          ? ["거래소 시세를 불러오고 있어요.", ""]
          : [`${item}의 지금 거래소 시세가 없어 계산하지 않았어요.`, "시세가 생기면 다시 계산해요."]
        : value.gain == null
          ? [
              <>
                거래소에서 사면 <b>{count(value.gold)}G</b>
              </>,
              <>
                교환소 시세가 <b className={shop.nowrap}>{count(value.breakEven!)}골드</b> 이하면 크리스탈로 사는 게 이득이에요.
              </>,
            ]
          : [
              <>
                거래소에서 사면 <b>{count(value.gold)}G</b> · 크리스탈 비용 <b>{count(value.cost!)}G</b>
              </>,
              <>
                골드 손익{" "}
                <b className={signed(value.gain) === "0" ? undefined : value.gain > 0 ? shop.up : shop.down}>{signed(value.gain)}G</b>
                {" "}
                <span className={shop.nowrap}>(교환소 시세 {count(value.breakEven!)}골드 이하면 이득)</span>
              </>,
            ];

  return (
    <section className={styles.calc} aria-labelledby="crystal-item-heading">
      <h2 id="crystal-item-heading" className={shop.sectionTitle}>
        크리스탈 상품 골드 손익
      </h2>
      <p id={ids.hint} className={shop.small}>
        게임 안 상점에서 블루 크리스탈로 파는 재료가, 거래소에서 같은 재료를 사는 것보다 이득인지 알려 줘요. 개수와 가격은 게임에
        보이는 대로 넣어 주세요. 크리스탈 비용은 위에 넣은 교환소 시세로 셈해요.
      </p>
      <div className={styles.fields}>
        <label className={shop.field} htmlFor={ids.item}>
          <span>품목</span>
          {/* The shared select (A1): a labelable button, so the label's htmlFor names it; 44px like the inputs. */}
          <Select
            id={ids.item}
            size="lg"
            value={item}
            items={ITEM_OPTIONS}
            onValueChange={(next) => isCrystalItem(next) && setItem(next)}
          />
        </label>
        <label className={shop.field} htmlFor={ids.count}>
          <span>개수</span>
          <input
            id={ids.count}
            type="text"
            inputMode="numeric"
            autoComplete="off"
            maxLength={9}
            placeholder="예: 30"
            aria-invalid={countInvalid || undefined}
            aria-describedby={describedBy(countInvalid)}
            value={countText}
            onChange={(event) => setCountText(event.target.value)}
          />
        </label>
        <label className={shop.field} htmlFor={ids.price}>
          <span>블루 크리스탈 가격</span>
          <input
            id={ids.price}
            type="text"
            inputMode="numeric"
            autoComplete="off"
            maxLength={9}
            placeholder="예: 39"
            aria-invalid={priceInvalid || undefined}
            aria-describedby={describedBy(priceInvalid)}
            value={priceText}
            onChange={(event) => setPriceText(event.target.value)}
          />
        </label>
      </div>
      {/* A wrong entry's slot is as tall as the tallest message would be here, wrapped or not (unseen copies size
          it, as the exchange rate's; codex P2 on #2043: it wrapped at 320 and pushed the result down). The live line
          sits over the copies and is always in the page, so a message is read when it appears. */}
      <div className={styles.errorSlot}>
        {MESSAGES.map((message) => (
          <span key={message} className={styles.errorSizer} aria-hidden="true">
            {message}
          </span>
        ))}
        <p id={ids.error} className={styles.error} role="status">
          {error}
        </p>
      </div>
      <div className={shop.verdict} role="status">
        <p>{first}</p>
        <p>{second}</p>
      </div>
    </section>
  );
}
