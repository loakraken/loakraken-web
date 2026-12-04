import type { Metadata } from "next";
import { connection } from "next/server";
import { ContributionTool } from "@/components/tools/contribution";
import { pageMetadata } from "@/lib/seo/page-metadata";
import { PausedPage } from "@/components/site/paused-page";
import { PAUSABLE_TOOLS } from "@/lib/paused-tools";
import { isToolPaused } from "@/lib/tools/flags";

const metadata: Metadata = pageMetadata({
  title: "로아 레이드 기여도 계산기",
  description: "레이드 관문마다 내 피해량이 하한과 상한 사이 어디쯤인지 보여 줘요.",
  path: "/tools/contribution",
});

// 2부 day (WEB_PAUSED_TOOLS lists contribution): the same title, not indexed (as REFINING_TOOL).
export function generateMetadata(): Metadata {
  return isToolPaused("contribution") ? { title: metadata.title, robots: { index: false } } : metadata;
}

export default async function ContributionPage() {
  // Rendered per request: the inputs kept in the address (#889) are in the first HTML.
  await connection();
  // 2부 day (WEB_PAUSED_TOOLS lists contribution): the title and why, and no call to the api.
  if (isToolPaused("contribution")) return <PausedPage title={PAUSABLE_TOOLS["contribution"].title} />;
  return <ContributionTool />;
}
