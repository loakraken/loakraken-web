import type { Metadata } from "next";
import { connection } from "next/server";
import { ShopExchangeTool } from "@/components/tools/shop-exchange";
import { isToolPaused, webRemovedKinds } from "@/lib/tools/flags";
import { pageMetadata } from "@/lib/seo/page-metadata";
import { PausedPage } from "@/components/site/paused-page";
import { PAUSABLE_TOOLS } from "@/lib/paused-tools";

export function generateMetadata(): Metadata {
  // 2부 day (WEB_PAUSED_TOOLS lists shop-exchange): the page's title, not indexed.
  if (isToolPaused("shop-exchange")) return { title: PAUSABLE_TOOLS["shop-exchange"].title, robots: { index: false } };
  // 2부 day (WEB_REMOVED_KINDS BLOODSTONE_SHOP): the 길드 혈석 shop is gone, so the description no longer names it.
  const shops = webRemovedKinds().includes("BLOODSTONE_SHOP") ? "레이드 재화 · 싱글 상점" : "레이드 재화 · 싱글 상점 · 길드 혈석 교환";
  return pageMetadata({
    title: "상점 교환 효율",
    description: `${shops} 품목마다 재화 1개로 얻는 골드 가치를 지금 거래소 시세로 계산해요.`,
    path: "/tools/shop-exchange",
  });
}

export default async function ShopExchangePage() {
  // Rendered per request: the inputs kept in the address (#889) are in the first HTML.
  await connection();
  // 2부 day (WEB_PAUSED_TOOLS lists shop-exchange): the title and why, and no call to the api.
  if (isToolPaused("shop-exchange")) return <PausedPage title={PAUSABLE_TOOLS["shop-exchange"].title} />;
  return <ShopExchangeTool removed={webRemovedKinds()} />;
}
