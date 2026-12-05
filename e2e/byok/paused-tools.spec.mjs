// WEB_PAUSED_TOOLS (2부 day, PM 총괄 12-04): one list switch pauses tools by key. This server (the BYOK config) runs
// with every pausable tool listed: none of its other specs uses those tools, so the main suite and the 2부-day suite
// keep them running. Per key: the page keeps its title, says in one line why (PausedPage, as REFINING_TOOL), shows none of
// the tool, is not indexed or in the sitemap, and asks the api nothing; the tool's own web routes answer 404; the site
// menu and the tool list leave it out, while the hub tab rows keep it (nothing moves once the flags arrive).
import { test, expect, characterPath, gotoReady } from "../support/fixtures.mjs";

const PAUSED = "2부 업데이트로 바뀐 기능이라 지금은 보여 드리지 않아요.";
const MOCK = `http://127.0.0.1:${process.env.E2E_MOCK_PORT ?? 3201}`;
const asked = async (request) => (await (await request.get(`${MOCK}/__counts`)).json()).byPath ?? {};

// key, page, the paused page's title (lib/paused-tools).
const PAGES = [
  ["material-quote", "/market/quote", "재료 구매 견적"],
  ["more-reward", "/tools/more-reward", "더보기 손익"],
  ["raid-rewards", "/tools/raid-rewards", "레이드 보상표"],
  ["homework", "/tools/homework", "숙제 체크"],
  ["auction", "/tools/auction?price=1000&party=4", "경매 입찰가"],
  ["abidos-craft", "/tools/abidos-craft", "아비도스 제작 손익"],
  ["life-energy", "/tools/life-energy", "생명의 기운 효율"],
  ["contribution", "/tools/contribution", "기여도 계산기"],
  ["shop-exchange", "/tools/shop-exchange", "상점 교환 효율"],
  ["loa-shop", "/tools/loa-shop", "로아샵 효율"],
];

for (const [key, path, title] of PAGES)
  test(`${key}: 멈추면 제목과 안내 한 줄만, 검색 · 사이트맵에 없고 api에 묻지 않는다`, async ({ page, request }) => {
    const before = await asked(request);
    const response = await page.goto(path);
    expect(response?.status()).toBe(200);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(title);
    const main = page.getByRole("main");
    await expect(main.locator("p")).toHaveText([PAUSED]);
    await expect(main.locator("input, select, button, table, ul")).toHaveCount(0);
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
    await page.waitForLoadState("networkidle");
    expect(await asked(request), "api에 간 요청").toEqual(before);
    const sitemap = await (await request.get("/sitemap.xml")).text();
    expect(sitemap).not.toContain(`${path.split("?")[0]}<`);
  });

test("예전 재료 견적 주소도 멈춘 화면으로 간다", async ({ page }) => {
  await page.goto("/tools/material-quote?category=50000");
  await expect(page).toHaveURL(/\/market\/quote/);
  await expect(page.getByRole("main").locator("p")).toHaveText([PAUSED]);
});

test("card-collection: 캐릭터 화면의 원정대 카드 기록은 제목과 안내 한 줄, 카드 기록은 묻지 않는다", async ({ page, request }) => {
  const before = (await asked(request))["/api/v1/characters/card-collection"] ?? 0;
  await gotoReady(page, characterPath("상세"));
  const record = page.getByRole("region", { name: "원정대 카드 기록" });
  await expect(record).toBeVisible();
  await expect(record.locator("p")).toHaveText([PAUSED]);
  await expect(record.getByRole("button")).toHaveCount(0);
  expect((await asked(request))["/api/v1/characters/card-collection"] ?? 0).toBe(before);
});

test("멈춘 도구만 쓰는 웹 경로는 404이고 api에는 묻지 않는다", async ({ request }) => {
  const before = await asked(request);
  const answers = await Promise.all([
    request.post("/api/markets/material-quotes", { data: {} }),
    request.get("/api/characters/card-collection?characterName=%EC%83%81%EC%84%B8"),
    request.post("/api/characters/card-collection/refresh?characterName=%EC%83%81%EC%84%B8"),
  ]);
  for (const [i, answer] of answers.entries()) {
    expect(answer.status(), `route ${i}`).toBe(404);
    expect((await answer.json()).error.code, `route ${i}`).toBe("NOT_FOUND");
  }
  expect(await asked(request)).toEqual(before);
});

test("메뉴 · 도구 목록에서 빠지고, 레이드 묶음은 아직 도는 첫 탭으로, 묶음 탭 줄은 그대로", async ({ page }) => {
  await gotoReady(page, "/tools");
  // 도구 목록: 멈춘 도구 카드가 없다.
  const list = page.getByRole("main");
  for (const [, path] of PAGES) await expect(list.locator(`a[href="${path.split("?")[0]}"]`)).toHaveCount(0);
  await expect(list.locator('a[href="/tools/raid-cheatsheet"]')).toHaveCount(1);
  // 사이트 메뉴(성장 도구): 레이드는 컨닝페이퍼로, 탭이 모두 멈춘 골드 효율은 없다.
  await page.getByRole("button", { name: "성장 도구" }).click();
  const menu = page.locator(`[id$="-tools"]`);
  await expect(menu.getByRole("link", { name: /^레이드/ })).toHaveAttribute("href", "/tools/raid-cheatsheet");
  await expect(menu.getByRole("link", { name: /^골드 효율/ })).toHaveCount(0);
  await expect(menu.locator('a[href="/tools/life-energy"], a[href="/tools/shop-exchange"]')).toHaveCount(0);
  // 묶음 탭 줄은 멈춘 탭도 그대로 둔다(눌러도 안내 화면, 깨어난 뒤 줄이 움직이지 않게).
  await gotoReady(page, "/tools/raid-cheatsheet");
  await expect(page.getByRole("navigation", { name: "레이드 화면" }).getByRole("link", { name: "보상표" })).toHaveAttribute("href", "/tools/raid-rewards");
});
