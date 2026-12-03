import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { BraceletSimTool } from "@/components/tools/bracelet-sim";
import { NOT_FOUND_METADATA } from "@/lib/not-found-metadata";
import { isBraceletSimEnabled } from "@/lib/tools/flags";
import { pageMetadata } from "@/lib/seo/page-metadata";

const metadata: Metadata = pageMetadata({
  title: "팔찌 효과 시뮬레이터",
  description: "T4 팔찌 효과 부여와 변환을 공식 확률표대로 돌려 보고, 잠금과 재변환권까지 시도 횟수와 실링으로 따라가 봐요.",
  path: "/tools/bracelet",
});

// Hidden by its switch: the 404's title, not this tool's name.
export function generateMetadata(): Metadata {
  return isBraceletSimEnabled() ? metadata : NOT_FOUND_METADATA;
}

export default async function BraceletSimPage() {
  // Per request: the switch is read from this deployment's environment.
  await connection();
  if (!isBraceletSimEnabled()) notFound();
  return <BraceletSimTool />;
}
