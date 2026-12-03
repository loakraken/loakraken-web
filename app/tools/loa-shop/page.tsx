import type { Metadata } from "next";
import { connection } from "next/server";
import { LoaShopTool } from "@/components/tools/loa-shop";
import { pageMetadata } from "@/lib/seo/page-metadata";
import { PausedPage } from "@/components/site/paused-page";
import { PAUSABLE_TOOLS } from "@/lib/paused-tools";
import { isToolPaused } from "@/lib/tools/flags";

const metadata: Metadata = pageMetadata({
  title: "로아샵 패키지 효율 계산",
  description: "로아샵 패키지의 구성품을 지금 거래소 시세로 매기고, 공식 크리스탈 경로로 판매가와 비교해요.",
  path: "/tools/loa-shop",
});

// 2부 day (WEB_PAUSED_TOOLS lists loa-shop): the same title, not indexed (as REFINING_TOOL).
export function generateMetadata(): Metadata {
  return isToolPaused("loa-shop") ? { title: metadata.title, robots: { index: false } } : metadata;
}

// Rendered per request so the packages whose sale has ended are folded away
// in the first HTML, decided by the time of the request (A6).
export const dynamic = "force-dynamic";

export default async function LoaShopPage() {
  // Read per request: WEB_PAUSED_TOOLS is this deployment's, not the build's.
  await connection();
  // 2부 day (WEB_PAUSED_TOOLS lists loa-shop): the title and why, and no call to the api.
  if (isToolPaused("loa-shop")) return <PausedPage title={PAUSABLE_TOOLS["loa-shop"].title} />;
  // Request-time snapshot in a dynamic Server Component, shared with hydration.
  // eslint-disable-next-line react-hooks/purity
  const renderedAt = Date.now();
  return <LoaShopTool renderedAt={renderedAt} />;
}
