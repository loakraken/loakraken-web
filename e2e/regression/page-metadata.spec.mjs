// 회귀(Wave C #10, SEO 기준점 P1-1, PM 총괄 12-02): 모든 화면이 자기 제목 · 설명을 공유 카드(og · twitter)에도 쓰고(전에는
// 루트의 홈 문구를 모두가 나눠 씀), 정식 주소는 그 화면 자신의 경로(주소 뒤 조건은 붙지 않음). 검색에서 빼 둔 화면은 robots를
// 그대로 두고 정식 주소 · og:url이 없다. 홈 제목 · 설명은 사용자가 정한 글자 그대로.
import { test, expect, characterPath } from "../support/fixtures.mjs";

const HOME_TITLE = "LOAKraken(로아크라켄) — 로스트아크 캐릭터 검색·시세·성장 도구";
const HOME_DESCRIPTION =
  "로아크라켄(LOAKraken)에서 로스트아크 캐릭터를 검색해 장비·각인·아크 그리드와 크라켄 점수를 확인하고, 거래소·경매장 시세와 스펙업·재련 계산기를 이용할 수 있습니다.";

// Every indexable route (with a query that must NOT reach the canonical where the page reads one).
const ROUTES = [
  "/about",
  "/contact",
  "/credits",
  "/privacy",
  "/market?tab=FOOD",
  "/market/gems",
  "/market/quote",
  "/market/accessories",
  "/market/accessories/search",
  "/market/alerts",
  "/multi-search",
  "/news?tab=patch",
  "/rankings?type=roster",
  "/stats?tab=titles",
  `/stats/classes/${encodeURIComponent("블레이드")}`,
  "/schedule",
  "/tools",
  "/tools/abidos-craft",
  "/tools/auction",
  "/tools/contribution",
  "/tools/homework",
  "/tools/life-energy",
  "/tools/loa-shop",
  "/tools/more-reward",
  "/tools/raid-cheatsheet",
  "/tools/raid-rewards",
  "/tools/refining",
  "/tools/shop-exchange",
  "/tools/hell-reward",
  "/tools/combat-power",
  "/tools/crit-speed",
  "/news/dev-notes/2026-10-19-test-release",
];

const head = (page) =>
  page.evaluate(() => {
    const meta = (key) =>
      document.querySelector(`meta[property="${key}"]`)?.getAttribute("content") ??
      document.querySelector(`meta[name="${key}"]`)?.getAttribute("content") ??
      null;
    return {
      title: document.title,
      description: meta("description"),
      robots: meta("robots"),
      canonical: document.querySelector('link[rel="canonical"]')?.getAttribute("href") ?? null,
      ogTitle: meta("og:title"),
      ogDescription: meta("og:description"),
      ogUrl: meta("og:url"),
      twitterTitle: meta("twitter:title"),
      twitterDescription: meta("twitter:description"),
    };
  });

test("홈: 사용자가 정한 제목 · 설명이 탭 · 공유 카드에 글자 그대로 @regression", async ({ page }) => {
  await page.goto("/");
  const h = await head(page);
  expect(h.title).toBe(HOME_TITLE);
  expect(h.description).toBe(HOME_DESCRIPTION);
  expect(h.ogTitle).toBe(HOME_TITLE);
  expect(h.ogDescription).toBe(HOME_DESCRIPTION);
  expect(h.twitterTitle).toBe(HOME_TITLE);
  expect(new URL(h.canonical).pathname).toBe("/");
  expect(h.robots).toBeNull();
});

test("모든 화면: 공유 카드는 그 화면의 제목 · 설명, 정식 주소는 자기 경로(조건 없이), robots 없음 @regression", async ({ page }) => {
  test.slow();
  const wrong = [];
  for (const route of ROUTES) {
    const response = await page.goto(route);
    expect(response?.status(), route).toBe(200);
    const h = await head(page);
    const path = new URL(route, "http://x").pathname;
    // A dev note is an article: its card carries the note's own title (the tab adds ' · 개발자 노트 | LOAKraken').
    const article = path.startsWith("/news/dev-notes/");
    if (article && !(h.ogTitle && h.title.startsWith(h.ogTitle))) wrong.push(`${route} og:title (글): ${h.ogTitle}`);
    const want = {
      ...(!article && { ogTitle: h.title }),
      twitterTitle: h.title,
      ogDescription: h.description,
      twitterDescription: h.description,
      robots: null,
    };
    for (const [key, value] of Object.entries(want)) if (h[key] !== value) wrong.push(`${route} ${key}: ${h[key]} ≠ ${value}`);
    if (h.title === HOME_TITLE || h.ogTitle === HOME_TITLE) wrong.push(`${route}: 홈 제목`);
    if (!h.canonical || new URL(h.canonical).pathname !== decodeURI(path) && new URL(h.canonical).pathname !== path || new URL(h.canonical).search)
      wrong.push(`${route} canonical: ${h.canonical}`);
    if (h.ogUrl && new URL(h.ogUrl).pathname !== new URL(h.canonical).pathname) wrong.push(`${route} og:url: ${h.ogUrl}`);
  }
  expect(wrong).toEqual([]);
});

async function noindexLeg(page, route, robots) {
  const response = await page.goto(route);
  const h = await head(page);
  expect(h.robots, route).toBe(robots);
  // A switched-off page answers the not-found page (noindex, no canonical too); its card text is the root's.
  if (response?.status() === 404) return;
  expect(h.canonical, `${route} canonical`).toBeNull();
  expect(h.ogUrl, `${route} og:url`).toBeNull();
  expect(h.ogTitle, `${route} og:title`).toBe(h.title);
}

test("검색에서 빼 둔 화면(캐릭터): robots 그대로, 정식 주소 · og:url 없음 @regression", async ({ page }) => {
  // e2e turns CHARACTER_INDEXING on (playwright.config): a character without an indexable summary stays
  // noindex, nofollow — the same answer every character gets with the switch off (the default).
  await noindexLeg(page, characterPath("발견만사람"), "noindex, nofollow");
});

test.describe("API 키 설정", () => {
  // With its switch off the page answers 404, which the browser logs as a console error (that is the page's answer).
  test.use({ allowConsoleErrors: true });
  test("검색에서 빼 둔 화면(API 키 설정): robots 그대로, 정식 주소 · og:url 없음 @regression", async ({ page }) => {
    await noindexLeg(page, "/settings/api-key", "noindex");
  });
});

test("색인하는 캐릭터: robots 그대로(index), 정식 주소 · og:url은 자기 경로 @regression", async ({ page }) => {
  const route = characterPath("공개요약사람");
  await page.goto(route);
  const h = await head(page);
  expect(h.robots).toBe("index, follow");
  const path = new URL(route, "http://x").pathname;
  expect(new URL(h.canonical).pathname).toBe(path);
  expect(new URL(h.canonical).search).toBe("");
  expect(new URL(h.ogUrl).pathname).toBe(path);
  expect(h.ogTitle).toBe(h.title);
});
