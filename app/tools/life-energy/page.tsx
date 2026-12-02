import type { Metadata } from "next";
import { connection } from "next/server";
import { LifeEnergyTool } from "@/components/tools/life-energy";
import { pageMetadata } from "@/lib/seo/page-metadata";

export const metadata: Metadata = pageMetadata({
  title: "생명의 기운 효율",
  description: "쓸 생명의 기운으로 생활 스킬마다 버는 골드를 재료 판매와 융화 재료 제작 중 큰 쪽으로 지금 거래소 시세에 맞춰 계산해요.",
  path: "/tools/life-energy",
});

export default async function LifeEnergyPage() {
  // Rendered per request: the inputs kept in the address (#889) are in the first HTML.
  await connection();
  return <LifeEnergyTool />;
}
