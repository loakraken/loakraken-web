import type { Metadata } from "next";
import { HomeworkLoader } from "@/components/tools/homework-loader";
import { pageMetadata } from "@/lib/seo/page-metadata";

export const metadata: Metadata = pageMetadata({
  title: "로아 숙제 체크 (주간 레이드 골드)",
  description: "원정대를 불러와 캐릭터별 주간 레이드·더보기를 체크하고 이번 주 받은 골드와 받을 수 있는 골드를 계산해요. 로그인 없이 브라우저에 저장돼요.",
  path: "/tools/homework",
});

export default function HomeworkPage() {
  return <HomeworkLoader />;
}
