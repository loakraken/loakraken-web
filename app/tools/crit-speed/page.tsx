import type { Metadata } from "next";
import { NOT_FOUND_METADATA } from "@/lib/not-found-metadata";
import { notFound } from "next/navigation";
import { CritSpeedTool } from "@/components/tools/crit-speed";
import { isCritSkillsEnabled, isCritSpeedEnabled } from "@/lib/tools/flags";
import { pageMetadata } from "@/lib/seo/page-metadata";

const metadata: Metadata = pageMetadata({
  title: "치적·뭉가·음돌 계산",
  description:
    "캐릭터의 치명타 적중률과 공격·이동 속도를 캐릭터 값과 파티·버프 가정으로 나눠 계산하고, 뭉툭한 가시·음속 돌파 목표까지 필요한 치명·신속을 알려 줘요.",
  path: "/tools/crit-speed",
});

// Hidden by its switch: the 404's title, not this tool's name.
export function generateMetadata(): Metadata {
  return isCritSpeedEnabled() ? metadata : NOT_FOUND_METADATA;
}

export default async function CritSpeedPage({
  searchParams,
}: {
  searchParams: Promise<{ character?: string | string[] }>;
}) {
  const { character } = await searchParams;
  if (!isCritSpeedEnabled()) notFound();
  const name = typeof character === "string" ? character.slice(0, 64) : "";
  return <CritSpeedTool initialName={name} showSkills={isCritSkillsEnabled()} />;
}
