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

// Wave C #11: the titles and the changed descriptions PM 총괄 approved (12-02), exactly. null = description unchanged.
const SUFFIX = " | LOAKraken";
const COPY = [
  ["/about", "LOAKraken 소개 · 로스트아크 비공식 팬 사이트", "LOAKraken은 로스트아크 공식 Open API의 공개 정보로 캐릭터·시세·통계·성장 도구를 보여 주는 비공식 팬 사이트예요."],
  ["/market", `로스트아크 거래소 시세${SUFFIX}`, null],
  ["/market/accessories", `로아 장신구 경매장 시세${SUFFIX}`, null],
  ["/market/accessories/search", `로아 장신구 경매장 검색 (연마 효과·깨달음)${SUFFIX}`, null],
  ["/market/gems", `로아 보석 시세 (겁화·작열)${SUFFIX}`, null],
  ["/market/quote", `로아 재료 구매 견적 계산기${SUFFIX}`, null],
  ["/multi-search", `로아 멀티서치 (캐릭터 여러 명 비교)${SUFFIX}`, null],
  ["/news", `로스트아크 공지·이벤트·업데이트${SUFFIX}`, "로스트아크 공식 공지(점검·이벤트·상점)와 업데이트 이력, 진행 중인 이벤트의 남은 기간, LOAKraken 개발자 노트를 한곳에서 확인하세요."],
  ["/rankings", `로스트아크 전투력 랭킹${SUFFIX}`, null],
  ["/schedule", `로아 모험섬·필드보스 일정${SUFFIX}`, "로스트아크 모험 섬·카오스게이트·필드 보스·섬·항해·로웬 일정을 요일별로 보고, 이번 주 골드 섬과 주간 초기화까지 남은 시간을 확인하세요."],
  ["/schedule/adventure-island", `로아 모험섬 일정${SUFFIX}`, null],
  ["/schedule/field-boss", `로아 필드보스 일정${SUFFIX}`, null],
  ["/schedule/island", `로아 섬 일정 (골드 섬)${SUFFIX}`, null],
  ["/schedule/sailing", `로아 항해 일정${SUFFIX}`, null],
  ["/stats", `로스트아크 직업별 통계 (전투력·아이템 레벨)${SUFFIX}`, null],
  ["/tools", `로아 계산기·성장 도구 모음${SUFFIX}`, null],
  ["/tools/refining", `로아 재련 계산기 (기대 비용·장인의 기운)${SUFFIX}`, null],
  ["/tools/auction", `로아 경매 입찰가 계산기 (분배금·손익 분기)${SUFFIX}`, null],
  ["/tools/loa-shop", `로아샵 패키지 효율 계산${SUFFIX}`, "로아샵 패키지의 구성품을 지금 거래소 시세로 매기고, 공식 크리스탈 경로로 판매가와 비교해요."],
  ["/tools/abidos-craft", `로아 아비도스 융화 재료 제작 손익${SUFFIX}`, null],
  ["/tools/life-energy", `로아 생활 효율 계산 (생명의 기운)${SUFFIX}`, "생명의 기운으로 생활 스킬마다 버는 골드를 지금 거래소 시세로 계산해요. 재료 판매와 융화 재료 제작 중 더 나은 쪽을 보여 줘요."],
  ["/tools/raid-rewards", `로아 레이드 보상표 (클리어 골드·더보기)${SUFFIX}`, null],
  // #1528: the tab and search title says it is a calculator (the heading stays '지옥 · 나락 보상').
  ["/tools/hell-reward", `로아 지옥 · 나락 보상 계산${SUFFIX}`, null],
  ["/tools/more-reward", `로아 더보기 효율 (관문별 손익)${SUFFIX}`, null],
  ["/tools/contribution", `로아 레이드 기여도 계산기${SUFFIX}`, null],
  ["/tools/raid-cheatsheet", `로아 레이드 컨닝페이퍼 (관문별 패턴)${SUFFIX}`, null],
  ["/tools/homework", `로아 숙제 체크 (주간 레이드 골드)${SUFFIX}`, "원정대를 불러와 캐릭터별 주간 레이드·더보기를 체크하고 이번 주 받은 골드와 받을 수 있는 골드를 계산해요. 로그인 없이 브라우저에 저장돼요."],
  ["/contact", `문의${SUFFIX}`, "LOAKraken 문의 메일과 개인정보 요청 방법을 안내해요."],
];

/**
 * The title as the server sent it (what search and share cards read). The live tab title can differ by design: the
 * market board puts the open item's price in it (K36), so reading document.title there raced the item (QA, v0.3.19 RC).
 */
const servedTitle = async (response) => {
  const raw = (await response.text()).match(/<title[^>]*>([^<]*)<\/title>/)?.[1];
  if (raw == null) return null;
  const named = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
  return raw.replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (whole, code) =>
    code[0] === "#"
      ? String.fromCodePoint(code[1].toLowerCase() === "x" ? parseInt(code.slice(2), 16) : Number(code.slice(1)))
      : (named[code.toLowerCase()] ?? whole),
  );
};

/** The market board's live tab title is the open item's price by design (pinned by market-tab-title.spec). */
const pricedTab = (route) => new URL(route, "http://x").pathname === "/market";

/** The head as the page shows it, its title as the server sent it; every other route's tab title must match it. */
async function served(page, response, route, wrong) {
  const live = await head(page);
  const title = await servedTitle(response);
  if (!pricedTab(route) && live.title !== title) wrong.push(`${route} tab title: ${live.title} ≠ ${title}`);
  return { ...live, title };
}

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

test("정한 문구: 화면 제목 · 바꾼 설명이 정한 글자 그대로(탭 · 공유 카드) @regression", async ({ page }) => {
  test.slow();
  const wrong = [];
  for (const [route, title, description] of COPY) {
    const response = await page.goto(route);
    if (response?.status() !== 200) {
      wrong.push(`${route}: ${response?.status()}`);
      continue;
    }
    const h = await served(page, response, route, wrong);
    if (h.title !== title) wrong.push(`${route} title: ${h.title}`);
    if (h.ogTitle !== title || h.twitterTitle !== title) wrong.push(`${route} card title: ${h.ogTitle} / ${h.twitterTitle}`);
    if (description !== null && (h.description !== description || h.ogDescription !== description || h.twitterDescription !== description))
      wrong.push(`${route} description: ${h.description} / ${h.ogDescription} / ${h.twitterDescription}`);
  }
  expect(wrong).toEqual([]);
});

test("모든 화면: 공유 카드는 그 화면의 제목 · 설명, 정식 주소는 자기 경로(조건 없이), robots 없음 @regression", async ({ page }) => {
  test.slow();
  const wrong = [];
  for (const route of ROUTES) {
    const response = await page.goto(route);
    expect(response?.status(), route).toBe(200);
    const h = await served(page, response, route, wrong);
    const path = new URL(route, "http://x").pathname;
    // A dev note is an article: its card carries the note's own title (the tab adds ' · 개발자 노트').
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
