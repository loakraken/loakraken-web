import type { Metadata } from "next";
import { dehydrate, HydrationBoundary, QueryClient } from "@tanstack/react-query";
import { AccessoryBoardView } from "@/components/market/accessory-board";
import { parseAccessoryFilter, parseAccessoryPick } from "@/lib/market/auction-accessories";
import { getAccessoryBoard, getMarketTabs } from "@/lib/market/server";
import { PausedPage } from "@/components/site/paused-page";
import { isAccessoryBoardEnabled, isAccessorySearchEnabled } from "@/lib/tools/flags";
import { pageMetadata } from "@/lib/seo/page-metadata";

const metadata: Metadata = pageMetadata({
  title: "로아 장신구 경매장 시세",
  description:
    "로스트아크 경매장 4티어 장신구를 부위별 핵심 연마 효과의 등급 조합으로 나눈 즉시 구매 최저가, 전일 대비, 매물 수와 싼 매물 목록이에요.",
  path: "/market/accessories",
});

export const dynamic = "force-dynamic";

// 2부 (ACCESSORY_BOARD=off): the same title, not indexed, and the page says why it is not shown.
export function generateMetadata(): Metadata {
  return isAccessoryBoardEnabled() ? metadata : { title: metadata.title, robots: { index: false } };
}

export default async function AccessoriesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  // No backend call when off: the board's data is what 2부 changes.
  if (!isAccessoryBoardEnabled()) return <PausedPage title="장신구 시세" />;
  const raw = await searchParams;
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(raw)) if (typeof value === "string") params.set(key, value);
  const filter = parseAccessoryFilter(params);
  // A slow backend gives up after 1s; the client then fetches into the held room (CLS).
  // The category row reads the market tab list: it comes too, so the row matches /market at once.
  const deadline = AbortSignal.timeout(1_000);
  const [board, tabs] = await Promise.all([getAccessoryBoard(filter, deadline), getMarketTabs(deadline)]);
  // eslint-disable-next-line react-hooks/purity
  const fetchedAt = Date.now();
  const client = new QueryClient();
  if (board.ok) client.setQueryData(["accessory-board", filter], board.envelope, { updatedAt: fetchedAt });
  if (tabs.ok) client.setQueryData(["market", "tabs"], tabs.envelope, { updatedAt: fetchedAt });
  return (
    <HydrationBoundary state={dehydrate(client)}>
      <AccessoryBoardView
        initialFilter={filter}
        initialPick={parseAccessoryPick(params)}
        search={isAccessorySearchEnabled()}
      />
    </HydrationBoundary>
  );
}
