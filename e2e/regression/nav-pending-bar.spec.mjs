// 사이트 안에서 캐릭터 화면으로 옮길 때(목록의 이름 링크, 검색) 누른 순간 위쪽에 가는 막대가 나온다: 위에 고정이라 아무것도 밀지
// 않고(흔들림 0), 새 화면이나 그 불러오는 화면이 오면 사라진다. 뒤로 · 앞으로, 옮기기 실패, 화면 떠나기에서도 남지 않는다.
// 새 탭(수정 키) · 같은 화면 안의 탭 링크는 옮기기가 아니라 막대가 없다.
import { test, expect, gotoReady, fixtureIgnoresConsole } from "../support/fixtures.mjs";
import { shiftsSince, watchShifts } from "../support/shifts.mjs";

const bar = (page) => page.locator("[data-nav-pending][data-pending]");
// The router's fetches for a character page (the move itself and the prefetch of its loading screen): held or failed
// from before the list opens, so no prefetched loading screen ends the move at once.
const isMove = (url) => url.pathname.startsWith("/character/") && url.searchParams.has("_rsc");

// The router puts the new path in a frame before the page's content (its code still coming): the footer, with nothing
// above it, must not sit at the top then and be pushed off by the page (0.205 at 320, 12 of 20 runs before the fix).
for (const width of [360, 320])
test(`${width} 목록의 이름 링크: 누르면 바로 막대, 고정이라 흔들림 없음, 새 화면이 오면 사라짐 @regression`, async ({ page }) => {
  await page.setViewportSize({ width, height: 800 });
  await watchShifts(page);
  // Held for a moment so the bar is seen on its own, before anything of the new page.
  await page.route((url) => isMove(url), async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 800));
    await route.continue();
  });
  await gotoReady(page, "/rankings");
  const link = page.locator('main a[href^="/character/"]').first();
  await link.waitFor();
  const mark = await page.evaluate(() => performance.now());
  await link.click();
  await expect(bar(page)).toBeVisible();
  await expect(bar(page)).toHaveCSS("position", "fixed");
  await page.waitForURL(/\/character\//);
  await expect(bar(page)).toHaveCount(0, { timeout: 10_000 });
  await page.locator("dl time").first().waitFor();
  const { all, moved } = await shiftsSince(page, mark);
  expect(all, `흔들림 (${moved})`).toBe(0);
});

// The footer waits only while no page is drawn: a page at rest shows it, the not-found page too (PM 총괄 on the fix).
for (const path of ["/rankings", "/no-such-page-for-footer"])
  test.describe(path, () => {
  // The not-found page answers 404, which the browser logs as a failed resource (the page itself is what is checked).
  if (path !== "/rankings") test.use({ allowConsoleErrors: true });
  test(`320 ${path}: 가만히 있는 화면에는 맨 아래 안내가 보인다 @regression`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 800 });
    await page.goto(path);
    const legal = page.getByRole("navigation", { name: "사이트 정책" });
    await legal.scrollIntoViewIfNeeded();
    await expect(legal).toBeVisible();
    // Reachable by keyboard too (one scroll away on a short page).
    const privacy = legal.getByRole("link", { name: "개인정보 처리방침" });
    await expect(privacy).toBeVisible();
    await privacy.focus();
    await expect(privacy).toBeFocused();
  });
  });

test("검색으로 옮길 때도 바로 막대, 새 화면이 오면 사라짐 @regression", async ({ page }) => {
  await page.route((url) => isMove(url), async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 800));
    await route.continue();
  });
  await gotoReady(page, "/");
  const box = page.locator("main input").first();
  await box.fill("상세");
  await box.press("Enter");
  await expect(bar(page)).toBeVisible();
  await page.waitForURL(/\/character\//);
  await expect(bar(page)).toHaveCount(0, { timeout: 10_000 });
});

test("옮기는 중에 뒤로 가면 막대가 남지 않는다 @regression", async ({ page }) => {
  await gotoReady(page, "/");
  // The move never answers: it stays pending until the user goes back. (The held prefetches never let the network go
  // idle, so the list is opened up to its load event, not gotoReady.)
  await page.route((url) => isMove(url), () => {});
  await page.goto("/rankings", { waitUntil: "load" });
  const link = page.locator('main a[href^="/character/"]').first();
  await link.waitFor();
  await link.click();
  await expect(bar(page)).toBeVisible();
  await page.goBack();
  await expect(bar(page)).toHaveCount(0, { timeout: 5_000 });
});

test.describe("옮기기 실패", () => {
  // The router reports the failed fetch on the console before it loads the page in full: that line only.
  test.use({ allowConsoleErrors: true });

  test("옮기기가 실패해도 막대가 남지 않는다 @regression", async ({ page }) => {
    const other = [];
    page.on("console", (m) => {
      if (m.type() === "error" && !fixtureIgnoresConsole(m) && !/Failed to fetch RSC payload|Failed to load resource|net::ERR_FAILED/.test(m.text()))
        other.push(m.text());
    });
    await page.route((url) => isMove(url), (route) => route.abort("failed"));
    await gotoReady(page, "/rankings");
    await page.locator('main a[href^="/character/"]').first().click();
    // A failed fetch: the router loads the page in full (the bar leaves with the page), or the bar gives up on its own.
    await expect(bar(page)).toHaveCount(0, { timeout: 12_000 });
    expect(other).toEqual([]);
  });
});

test("지금 보는 캐릭터를 다시 검색하면 옮기기가 없어 막대도 켜지지 않는다 @regression", async ({ page }) => {
  await gotoReady(page, `/character/${encodeURIComponent("상세")}`);
  // Any moment the bar is on counts, however short.
  await page.evaluate(() => {
    window.__barOn = 0;
    const el = document.querySelector("[data-nav-pending]");
    new MutationObserver(() => el.hasAttribute("data-pending") && window.__barOn++).observe(el, { attributes: true });
  });
  // The header search (Ctrl+K), the same name as the page.
  await page.keyboard.press("Control+k");
  const box = page.getByRole("dialog", { name: "캐릭터 검색" }).getByPlaceholder("캐릭터 · 메뉴 · 기능 검색…");
  await box.fill("상세");
  await box.press("Enter");
  await page.waitForTimeout(800);
  expect(await page.evaluate(() => window.__barOn)).toBe(0);
  await expect(bar(page)).toHaveCount(0);
});

test("새 탭으로 여는 클릭(수정 키)과 같은 화면 안의 탭 링크는 막대가 없다 @regression", async ({ page, context }) => {
  await gotoReady(page, "/rankings");
  const opened = context.waitForEvent("page");
  await page.locator('main a[href^="/character/"]').first().click({ modifiers: ["Control"] });
  await (await opened).close();
  await expect(bar(page)).toHaveCount(0);
  await gotoReady(page, `/character/${encodeURIComponent("상세")}`);
  await page.getByRole("navigation", { name: "캐릭터 정보 탭" }).getByRole("link", { name: "스킬", exact: true }).click();
  await expect(page).toHaveURL(/tab=skills/);
  await expect(bar(page)).toHaveCount(0);
});
