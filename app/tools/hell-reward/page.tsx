import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { HellRewardTool } from "@/components/tools/hell-reward";
import { NOT_FOUND_METADATA } from "@/lib/not-found-metadata";
import { isHellRewardEnabled } from "@/lib/tools/flags";
import { pageMetadata } from "@/lib/seo/page-metadata";

const metadata: Metadata = pageMetadata({
  // The tab and search title says what it does (a calculator), as the other tools' titles do (Wave C #11); the
  // page's own heading stays the short name.
  title: "로아 지옥 · 나락 보상 계산",
  description: "지옥 · 나락 열쇠 단계별 고정 보상을 지금 거래소 시세와 직접 정한 값으로 매겨 단계마다 비교해요.",
  path: "/tools/hell-reward",
});

// Hidden by its switch: the 404's title, not this tool's name.
export function generateMetadata(): Metadata {
  return isHellRewardEnabled() ? metadata : NOT_FOUND_METADATA;
}

export default async function HellRewardPage() {
  if (!isHellRewardEnabled()) notFound();
  // Rendered per request: the choices kept in the address (#889) are in the first HTML.
  await connection();
  return <HellRewardTool />;
}
