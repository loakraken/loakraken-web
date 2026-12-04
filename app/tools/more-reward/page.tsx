import type { Metadata } from "next";
import { connection } from "next/server";
import { MoreRewardTool } from "@/components/tools/more-reward";
import { pageMetadata } from "@/lib/seo/page-metadata";
import { PausedPage } from "@/components/site/paused-page";
import { PAUSABLE_TOOLS } from "@/lib/paused-tools";
import { isToolPaused } from "@/lib/tools/flags";

const metadata: Metadata = pageMetadata({
  title: "로아 더보기 효율 (관문별 손익)",
  description: "레이드 관문마다 더보기 골드와 받는 재료의 가치를 지금 거래소 시세로 비교해 이득인지 알려 줘요.",
  path: "/tools/more-reward",
});

// 2부 day (WEB_PAUSED_TOOLS lists more-reward): the same title, not indexed (as REFINING_TOOL).
export function generateMetadata(): Metadata {
  return isToolPaused("more-reward") ? { title: metadata.title, robots: { index: false } } : metadata;
}

export default async function MoreRewardPage() {
  // Rendered per request: the price basis and bound-gold switch kept in the address (M51) are in the first HTML.
  await connection();
  // 2부 day (WEB_PAUSED_TOOLS lists more-reward): the title and why, and no call to the api.
  if (isToolPaused("more-reward")) return <PausedPage title={PAUSABLE_TOOLS["more-reward"].title} />;
  return <MoreRewardTool />;
}
