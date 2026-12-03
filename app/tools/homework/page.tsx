import type { Metadata } from "next";
import { connection } from "next/server";
import { HomeworkLoader } from "@/components/tools/homework-loader";
import { pageMetadata } from "@/lib/seo/page-metadata";
import { PausedPage } from "@/components/site/paused-page";
import { PAUSABLE_TOOLS } from "@/lib/paused-tools";
import { isToolPaused } from "@/lib/tools/flags";

const metadata: Metadata = pageMetadata({
  title: "로아 숙제 체크 (주간 레이드 골드)",
  description: "원정대를 불러와 캐릭터별 주간 레이드·더보기를 체크하고 이번 주 받은 골드와 받을 수 있는 골드를 계산해요. 로그인 없이 브라우저에 저장돼요.",
  path: "/tools/homework",
});

// 2부 day (WEB_PAUSED_TOOLS lists homework): the same title, not indexed (as REFINING_TOOL).
export function generateMetadata(): Metadata {
  return isToolPaused("homework") ? { title: metadata.title, robots: { index: false } } : metadata;
}

export default async function HomeworkPage() {
  // Read per request: WEB_PAUSED_TOOLS is this deployment's, not the build's.
  await connection();
  // 2부 day (WEB_PAUSED_TOOLS lists homework): the title and why, and no call to the api.
  if (isToolPaused("homework")) return <PausedPage title={PAUSABLE_TOOLS["homework"].title} />;
  return <HomeworkLoader />;
}
