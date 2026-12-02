import type { Metadata } from "next";
import { LoaShopTool } from "@/components/tools/loa-shop";
import { pageMetadata } from "@/lib/seo/page-metadata";

export const metadata: Metadata = pageMetadata({
  title: "로아샵 패키지 효율 계산",
  description: "로아샵 패키지의 구성품을 지금 거래소 시세로 매기고, 공식 크리스탈 경로로 판매가와 비교해요.",
  path: "/tools/loa-shop",
});

// Rendered per request so the packages whose sale has ended are folded away
// in the first HTML, decided by the time of the request (A6).
export const dynamic = "force-dynamic";

export default function LoaShopPage() {
  // Request-time snapshot in a dynamic Server Component, shared with hydration.
  // eslint-disable-next-line react-hooks/purity
  const renderedAt = Date.now();
  return <LoaShopTool renderedAt={renderedAt} />;
}
