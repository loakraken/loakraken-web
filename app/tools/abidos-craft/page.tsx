import type { Metadata } from "next";
import { connection } from "next/server";
import { AbidosCraftTool } from "@/components/tools/abidos-craft";
import { pageMetadata } from "@/lib/seo/page-metadata";
import { PausedPage } from "@/components/site/paused-page";
import { PAUSABLE_TOOLS } from "@/lib/paused-tools";
import { isToolPaused } from "@/lib/tools/flags";

const metadata: Metadata = pageMetadata({
  title: "로아 아비도스 융화 재료 제작 손익",
  description: "아비도스·상급 아비도스 융화 재료를 생활 스킬별로 1회 제작할 때의 비용과 손익을 지금 거래소 시세로 계산해요.",
  path: "/tools/abidos-craft",
});

// 2부 day (WEB_PAUSED_TOOLS lists abidos-craft): the same title, not indexed (as REFINING_TOOL).
export function generateMetadata(): Metadata {
  return isToolPaused("abidos-craft") ? { title: metadata.title, robots: { index: false } } : metadata;
}

export default async function AbidosCraftPage() {
  // Rendered per request: the inputs kept in the address (#889) are in the first HTML.
  await connection();
  // 2부 day (WEB_PAUSED_TOOLS lists abidos-craft): the title and why, and no call to the api.
  if (isToolPaused("abidos-craft")) return <PausedPage title={PAUSABLE_TOOLS["abidos-craft"].title} />;
  return <AbidosCraftTool />;
}
