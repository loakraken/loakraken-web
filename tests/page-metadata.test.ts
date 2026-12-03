import assert from "node:assert/strict";
import test from "node:test";
import { pageMetadata } from "../lib/seo/page-metadata";

// Wave C #10 (SEO baseline P1-1, PM 총괄 12-02): each page's own title and description in the share cards, its own
// canonical; a page kept out of search keeps its robots rule and gets no canonical and no og:url.

test("a page: tab title, description, canonical and the share cards with its own text", () => {
  assert.deepEqual(pageMetadata({ title: "시세", description: "거래소 시세.", path: "/market" }), {
    title: "시세",
    description: "거래소 시세.",
    alternates: { canonical: "/market" },
    openGraph: { siteName: "LOAKraken", locale: "ko_KR", type: "website", title: "시세 | LOAKraken", description: "거래소 시세.", url: "/market" },
    twitter: { card: "summary", title: "시세 | LOAKraken", description: "거래소 시세." },
  });
});

test("noindex: robots kept, no canonical, no og:url", () => {
  const meta = pageMetadata({ title: "내 API 키", description: "키.", path: "/settings/api-key", robots: { index: false } });
  assert.deepEqual(meta.robots, { index: false });
  assert.equal(meta.alternates, undefined);
  assert.equal((meta.openGraph as { url?: string }).url, undefined);
  // An indexable character page (CHARACTER_INDEXING on, summary indexable) keeps both.
  const open = pageMetadata({ title: "a · 캐릭터 정보", path: "/character/a", robots: { index: true, follow: true } });
  assert.deepEqual(open.alternates, { canonical: "/character/a" });
});

test("no description: none in the page or the cards (the site's stays as the page description)", () => {
  const meta = pageMetadata({ title: "LOAKraken 소개", path: "/about" });
  assert.equal("description" in meta, false);
  assert.equal("description" in (meta.openGraph as object), false);
  assert.equal("description" in (meta.twitter as object), false);
});

test("absolute: the title as it is in the tab and the cards, no ' | LOAKraken' (Wave C #11)", () => {
  const meta = pageMetadata({ title: "LOAKraken 소개 · 로스트아크 비공식 팬 사이트", absolute: true, path: "/about" });
  assert.deepEqual(meta.title, { absolute: "LOAKraken 소개 · 로스트아크 비공식 팬 사이트" });
  assert.equal((meta.openGraph as { title?: string }).title, "LOAKraken 소개 · 로스트아크 비공식 팬 사이트");
  assert.equal((meta.twitter as { title?: string }).title, "LOAKraken 소개 · 로스트아크 비공식 팬 사이트");
});

test("the canonical is a path only: a query or a hash is refused", () => {
  assert.throws(() => pageMetadata({ title: "x", path: "/market?tab=FOOD" }));
  assert.throws(() => pageMetadata({ title: "x", path: "/market#a" }));
  assert.throws(() => pageMetadata({ title: "x", path: "market" }));
});
