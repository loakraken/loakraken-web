import type { Metadata } from "next";
import { dehydrate, HydrationBoundary, QueryClient } from "@tanstack/react-query";
import { MarketBoardView } from "@/components/market/market-board";
import { boardQueryString, historyKey, historyRange, parseItemId, parseRange, readBoardQuery } from "@/lib/market/board";
import { getItemHistory, getMarketBoard, getMarketTabs } from "@/lib/market/server";
import { SHOP_DATA } from "@/lib/tools/loa-shop";
import type { CrystalShopRate } from "@/components/market/crystal-card";
import { pageMetadata } from "@/lib/seo/page-metadata";

/** The official shop's crystal rate and its source (X6): read here, so the client gets only these few fields. */
const crystalShopRate = (): CrystalShopRate => {
  const { royalPer100, source } = SHOP_DATA.crystal;
  const { url, date } = SHOP_DATA.sources[source];
  return { royalPer100, source: { url, date } };
};

export const metadata: Metadata = pageMetadata({
  title: "로스트아크 거래소 시세",
  description: "로스트아크 공식 거래소 시세를 분류별로 모아 보여 줘요. 현재 최저가, 전일 평균 대비 등락, 최근 14일 평균 거래가와 거래량을 확인하세요.",
  path: "/market",
});

// Prices change through the day: render per request so the first HTML carries
// the categories, the board and the chosen item's history (no layout shift).
export const dynamic = "force-dynamic";

export default async function MarketPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const item = typeof params.item === "string" ? parseItemId(params.item) : null;
  const initial = readBoardQuery(params);
  // A slow backend must not hold the first HTML: one 1s deadline for all three
  // calls together; whatever is missing the client fetches into placeholders
  // that already have the final sizes (#213), so the page never shifts.
  const deadline = AbortSignal.timeout(1_000);
  const [tabs, board] = await Promise.all([
    getMarketTabs(deadline),
    getMarketBoard(new URLSearchParams(boardQueryString(initial)), deadline),
  ]);
  const first = item ?? (board.ok ? board.envelope.data.items[0]?.itemId : undefined);
  // The chart opens on 30일 (api #920); an older api answers its 14 days to the same request. An address with
  // 3개월 / 1년 (range=90d / 365d) needs that answer too, so the first HTML draws the range it names.
  const range = parseRange(params.range);
  const longer = item != null && (range === 90 || range === 365) ? historyRange(range) : null;
  const [history, longerHistory] =
    first != null
      ? await Promise.all([
          getItemHistory(String(first), deadline, undefined, "30d").catch(() => null),
          longer ? getItemHistory(String(first), deadline, undefined, longer).catch(() => null) : null,
        ])
      : [null, null];
  // Request-time snapshot in a dynamic Server Component, shared with hydration.
  // eslint-disable-next-line react-hooks/purity
  const fetchedAt = Date.now();
  const client = new QueryClient();
  if (tabs.ok) client.setQueryData(["market", "tabs"], tabs.envelope, { updatedAt: fetchedAt });
  if (board.ok) client.setQueryData(["market", "board", initial], board.envelope, { updatedAt: fetchedAt });
  if (history?.ok && first != null)
    client.setQueryData(historyKey(first, "30d"), history.envelope, { updatedAt: fetchedAt });
  if (longer && longerHistory?.ok && first != null)
    client.setQueryData(historyKey(first, longer), longerHistory.envelope, { updatedAt: fetchedAt });
  return (
    <HydrationBoundary state={dehydrate(client)}>
      <MarketBoardView initial={initial} initialItem={item} crystal={crystalShopRate()} />
    </HydrationBoundary>
  );
}
