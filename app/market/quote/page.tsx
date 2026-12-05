import type { Metadata } from "next";
import { connection } from "next/server";
import { MaterialQuoteTool } from "@/components/tools/material-quote";
import { pageMetadata } from "@/lib/seo/page-metadata";
import { PausedPage } from "@/components/site/paused-page";
import { PAUSABLE_TOOLS } from "@/lib/paused-tools";
import { isToolPaused } from "@/lib/tools/flags";

const metadata: Metadata = pageMetadata({
  title: "로아 재료 구매 견적 계산기",
  description: "필요한 재료와 보유 수량을 입력하면 공식 거래소 묶음 시세로 추가 구매 골드를 계산해요.",
  path: "/market/quote",
});

// 2부 day (WEB_PAUSED_TOOLS lists material-quote): the same title, not indexed (as REFINING_TOOL).
export function generateMetadata(): Metadata {
  return isToolPaused("material-quote") ? { title: metadata.title, robots: { index: false } } : metadata;
}

export default async function MaterialQuotePage({
  searchParams,
}: {
  searchParams: Promise<{ category?: string | string[] }>;
}) {
  // Read per request: WEB_PAUSED_TOOLS is this deployment's, not the build's.
  await connection();
  // 2부 day (WEB_PAUSED_TOOLS lists material-quote): the title and why, and no call to the api.
  if (isToolPaused("material-quote")) return <PausedPage title={PAUSABLE_TOOLS["material-quote"].title} />;
  // A shared link keeps its category (PM-프론트 09:25 딥링크 선택 유지).
  const { category } = await searchParams;
  const code = typeof category === "string" ? Number(category) : NaN;
  return <MaterialQuoteTool initialCategory={Number.isInteger(code) && code > 0 ? code : null} />;
}
