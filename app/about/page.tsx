import { Landing } from "@/components/landing/landing";
import { pageMetadata } from "@/lib/seo/page-metadata";

export const metadata = pageMetadata({
  title: "LOAKraken 소개",
  path: "/about",
});

export default function About() {
  return <Landing />;
}
