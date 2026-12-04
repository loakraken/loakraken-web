import type { Metadata } from "next";
import { dehydrate, HydrationBoundary, QueryClient } from "@tanstack/react-query";
import { GemBoardView } from "@/components/market/gem-board";
import { parseGemPick } from "@/lib/market/auction-gems";
import { getGemBoard, getGemSkills, getMarketTabs } from "@/lib/market/server";
import { pageMetadata } from "@/lib/seo/page-metadata";
import { PausedPage } from "@/components/site/paused-page";
import { isGemBoardEnabled } from "@/lib/tools/flags";

const metadata: Metadata = pageMetadata({
  title: "로아 보석 시세 (겁화·작열)",
  description: "로스트아크 경매장 4티어 겁화·작열 보석의 레벨별 즉시 구매 최저가, 전일 대비, 매물 수와 싼 매물 목록이에요.",
  path: "/market/gems",
});

// Prices change through the day: render per request so the first HTML carries the board.
export const dynamic = "force-dynamic";

// 2부 (GEM_BOARD=off): the same title, not indexed, and the page says why it is not shown.
export function generateMetadata(): Metadata {
  return isGemBoardEnabled() ? metadata : { title: metadata.title, robots: { index: false } };
}

export default async function GemsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  // No backend call when off: the api stops auction calls on 2부 day.
  if (!isGemBoardEnabled()) return <PausedPage title="보석 시세" />;
  const raw = await searchParams;
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(raw)) if (typeof value === "string") params.set(key, value);
  // A slow backend gives up after 1s; the client then fetches into the same-sized board (CLS).
  // The class/skill list comes along (a fixed list, no official call): the
  // first HTML already knows whether the filter is there, so it never pops in.
  const deadline = AbortSignal.timeout(1_000);
  // The category row (exchange categories + 보석 · 장신구) reads the market tab list: it comes too,
  // so the row is the same as on /market from the first paint.
  const [board, skills, tabs] = await Promise.all([getGemBoard(deadline), getGemSkills(deadline), getMarketTabs(deadline)]);
  // eslint-disable-next-line react-hooks/purity
  const fetchedAt = Date.now();
  const client = new QueryClient();
  if (board.ok) client.setQueryData(["gem-board"], board.envelope, { updatedAt: fetchedAt });
  if (skills.ok) client.setQueryData(["gem-skills"], skills.envelope, { updatedAt: fetchedAt });
  if (tabs.ok) client.setQueryData(["market", "tabs"], tabs.envelope, { updatedAt: fetchedAt });
  // No list (switched off, not deployed yet, slow): no filter row at all on this load.
  const filter = skills.ok ? "on" : "off";
  return (
    <HydrationBoundary state={dehydrate(client)}>
      <GemBoardView initialPick={parseGemPick(params)} filter={filter} />
    </HydrationBoundary>
  );
}
