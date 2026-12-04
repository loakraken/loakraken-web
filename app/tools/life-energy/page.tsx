import type { Metadata } from "next";
import { connection } from "next/server";
import { LifeEnergyTool } from "@/components/tools/life-energy";
import { pageMetadata } from "@/lib/seo/page-metadata";

export const metadata: Metadata = pageMetadata({
  title: "로아 생활 효율 계산 (생명의 기운)",
  description: "생명의 기운으로 생활 스킬마다 버는 골드를 지금 거래소 시세로 계산해요. 재료 판매와 융화 재료 제작 중 더 나은 쪽을 보여 줘요.",
  path: "/tools/life-energy",
});

export default async function LifeEnergyPage() {
  // Rendered per request: the inputs kept in the address (#889) are in the first HTML.
  await connection();
  return <LifeEnergyTool />;
}
