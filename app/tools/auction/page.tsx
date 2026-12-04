import type { Metadata } from "next";
import { connection } from "next/server";
import { AuctionBidTool } from "@/components/tools/auction-bid";
import { readAuctionParams } from "@/lib/tools/auction";
import { pageMetadata } from "@/lib/seo/page-metadata";
import { PausedPage } from "@/components/site/paused-page";
import { PAUSABLE_TOOLS } from "@/lib/paused-tools";
import { isToolPaused } from "@/lib/tools/flags";

const metadata: Metadata = pageMetadata({
  title: "로아 경매 입찰가 계산기 (분배금·손익 분기)",
  description: "레이드 경매에서 아이템 가격과 파티 인원으로 판매·직접 사용 손익 분기와 선점 입찰가, 1인 분배금을 계산해요.",
  path: "/tools/auction",
});

// 2부 day (WEB_PAUSED_TOOLS lists auction): the same title, not indexed (as REFINING_TOOL).
export function generateMetadata(): Metadata {
  return isToolPaused("auction") ? { title: metadata.title, robots: { index: false } } : metadata;
}

export default async function AuctionPage({
  searchParams,
}: {
  searchParams: Promise<{ price?: string | string[]; party?: string | string[] }>;
}) {
  // Read per request: WEB_PAUSED_TOOLS is this deployment's, not the build's.
  await connection();
  // 2부 day (WEB_PAUSED_TOOLS lists auction): the title and why, and no call to the api.
  if (isToolPaused("auction")) return <PausedPage title={PAUSABLE_TOOLS["auction"].title} />;
  const { price, party } = readAuctionParams(await searchParams);
  return <AuctionBidTool initialPrice={price} initialParty={party} />;
}
