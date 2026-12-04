import type { Metadata } from "next";
import { connection } from "next/server";
import { RaidRewardsTable } from "@/components/tools/raid-rewards";
import { pageMetadata } from "@/lib/seo/page-metadata";
import { PausedPage } from "@/components/site/paused-page";
import { PAUSABLE_TOOLS } from "@/lib/paused-tools";
import { isToolPaused } from "@/lib/tools/flags";

const metadata: Metadata = pageMetadata({
  title: "로아 레이드 보상표 (클리어 골드·더보기)",
  description: "카제로스·그림자·에픽 레이드와 익스트림의 관문별 클리어 골드, 귀속 골드, 더보기 비용을 공식 공지 기준으로 정리했어요.",
  path: "/tools/raid-rewards",
});

// 2부 day (WEB_PAUSED_TOOLS lists raid-rewards): the same title, not indexed (as REFINING_TOOL).
export function generateMetadata(): Metadata {
  return isToolPaused("raid-rewards") ? { title: metadata.title, robots: { index: false } } : metadata;
}

export default async function RaidRewardsPage() {
  // Rendered per request: the filter and card picks kept in the address (M51) are in the first HTML.
  await connection();
  // 2부 day (WEB_PAUSED_TOOLS lists raid-rewards): the title and why, and no call to the api.
  if (isToolPaused("raid-rewards")) return <PausedPage title={PAUSABLE_TOOLS["raid-rewards"].title} />;
  return <RaidRewardsTable />;
}
