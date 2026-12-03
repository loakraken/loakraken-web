import type { Metadata } from "next";
import { NOT_FOUND_METADATA } from "@/lib/not-found-metadata";
import { notFound } from "next/navigation";
import { AccessorySearchTool } from "@/components/tools/accessory-search";
import { isAccessorySearchEnabled, webRemovedKinds } from "@/lib/tools/flags";
import { pageMetadata } from "@/lib/seo/page-metadata";

// The 장신구 tab's second view (user 11-02: 장신구 시세 and 악세 검색 in one
// screen); the old /market/accessory-search address moves here (308).
const conditions = (removed: readonly string[]) =>
  [!removed.includes("POLISH") && "연마 효과", "깨달음", "힘민지 범위", !removed.includes("EQUIPMENT_QUALITY") && "품질"]
    .filter(Boolean)
    .join("·");

const metadata = (): Metadata => {
  const removed = webRemovedKinds();
  return pageMetadata({
    // 2부 day (POLISH removed): the title no longer names 연마 효과, as the description doesn't (PM 총괄 walk-2 F1).
    title: removed.includes("POLISH") ? "로아 장신구 경매장 검색 (깨달음)" : "로아 장신구 경매장 검색 (연마 효과·깨달음)",
    // 2부 day (WEB_REMOVED_KINDS POLISH, EQUIPMENT_QUALITY): the description names only the conditions still there.
    description: `${conditions(removed)} 조건으로 4티어 장신구(악세) 경매 매물을 즉시 구매가 순으로 찾아요.`,
    path: "/market/accessories/search",
  });
};

// Hidden by its switch: the 404's title, not this tool's name.
export function generateMetadata(): Metadata {
  return isAccessorySearchEnabled() ? metadata() : NOT_FOUND_METADATA;
}

// The flag is read per request (hidden on production until opened).
export const dynamic = "force-dynamic";

export default function AccessorySearchPage() {
  if (!isAccessorySearchEnabled()) notFound();
  return <AccessorySearchTool removed={webRemovedKinds()} />;
}
