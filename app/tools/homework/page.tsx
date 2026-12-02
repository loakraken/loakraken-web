import type { Metadata } from "next";
import { HomeworkLoader } from "@/components/tools/homework-loader";
import { pageMetadata } from "@/lib/seo/page-metadata";

export const metadata: Metadata = pageMetadata({
  title: "숙제 체크",
  description: "원정대를 불러와 캐릭터별 주간 레이드 관문·더보기를 체크하고, 이번 주 받은 골드와 받을 수 있는 골드(거래 가능·귀속)를 계산해요. 브라우저에 저장돼요.",
  path: "/tools/homework",
});

export default function HomeworkPage() {
  return <HomeworkLoader />;
}
