import { Landing } from "@/components/landing/landing";
import { pageMetadata } from "@/lib/seo/page-metadata";

export const metadata = pageMetadata({
  title: "LOAKraken 소개 · 로스트아크 비공식 팬 사이트",
  absolute: true,
  description:
    "LOAKraken은 로스트아크 공식 Open API의 공개 정보로 캐릭터·시세·통계·성장 도구를 보여 주는 비공식 팬 사이트예요.",
  path: "/about",
});

export default function About() {
  return <Landing />;
}
