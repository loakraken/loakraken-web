// 회귀(JS 바닥 줄이기 (a)): 툴팁의 패널(위치 계산 포함)은 따로 떨어진 코드 묶음이라, 하이드레이션 뒤 한가할 때나 처음
// 마우스를 올리거나 초점을 주거나 누를 때 받는다. 첫 렌더 안에서 준비하면 캐릭터 페이지의 긴 작업이 길어졌다(TBT +39ms).
// 그 묶음이 늦게 와도(300ms) 툴팁은 묶음이 오면 열리고 오류가 없고, 못 받아도 버튼은 그대로이고 페이지는 멀쩡하다.
import { test, expect, characterPath, gotoReady } from "../support/fixtures.mjs";

const tip = (page) => page.locator("[data-slot=tooltip-content]");
const term = (page) => page.getByRole("button", { name: /^팔찌 효율/ });
const tabs = (page) => page.getByRole("navigation", { name: "캐릭터 정보 탭" });

// The panel's chunk is the only script that carries its data-slot name: delay it or fail it, pass every other one.
const onPopupChunk = (page, handle) =>
  page.route(/\/_next\/static\/chunks\/.+\.js(\?.*)?$/, async (route) => {
    const response = await route.fetch();
    const body = await response.text();
    if (!body.includes("tooltip-content")) return route.fulfill({ response, body });
    return handle(route, response, body);
  });

// Page errors (uncaught, unhandled rejections) and console errors, apart from the failed load itself.
const watchErrors = (page) => {
  const errors = [];
  page.on("pageerror", (error) => errors.push(`pageerror ${error.message}`));
  page.on("console", (message) => {
    if (message.type() === "error" && !/Failed to load resource/.test(message.text())) errors.push(`console ${message.text()}`);
  });
  return errors;
};

test("패널 묶음이 300ms 늦게 와도 툴팁은 열리고 오류가 없다 @regression", async ({ page }) => {
  let delayed = 0;
  await onPopupChunk(page, async (route, response, body) => {
    delayed++;
    await new Promise((resolve) => setTimeout(resolve, 300));
    return route.fulfill({ response, body });
  });
  const errors = watchErrors(page);
  await gotoReady(page, characterPath("상세"));
  await term(page).scrollIntoViewIfNeeded();
  await term(page).hover();
  await expect(tip(page)).toBeVisible({ timeout: 3000 });
  expect(delayed, "the panel's chunk went through the delay").toBeGreaterThan(0);
  await page.keyboard.press("Escape");
  await expect(tip(page)).toHaveCount(0);
  expect(errors).toEqual([]);
});

// The browser logs each aborted load ("Failed to load resource"), which the shared console check would count: this
// test reads its own list instead, which still fails on any page error or any other console error.
test.describe("패널 묶음을 못 받을 때", () => {
  test.use({ allowConsoleErrors: true });

  test("패널 묶음을 못 받아도 버튼은 그대로이고 페이지는 멀쩡하다 @regression", async ({ page }) => {
    let failed = 0;
    await onPopupChunk(page, (route) => {
      failed++;
      return route.abort("failed");
    });
    const errors = watchErrors(page);
    await gotoReady(page, characterPath("상세"));
    const trigger = term(page);
    await trigger.scrollIntoViewIfNeeded();
    await trigger.hover();
    await trigger.focus();
    await expect(trigger).toBeFocused();
    await trigger.click();
    await page.waitForTimeout(500);
    expect(failed, "the panel's chunk was asked for and failed").toBeGreaterThan(0);
    await expect(tip(page)).toHaveCount(0);
    // Still a working page: the button is there, the heading is drawn, and another tab opens in the page itself (no
    // reload: a mark left on window survives), so the app around the tooltip runs.
    await expect(trigger).toBeVisible();
    await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
    await page.evaluate(() => {
      window.__samePage = true;
    });
    await tabs(page).getByRole("link", { name: "스킬", exact: true }).click();
    await expect(tabs(page).getByRole("link", { name: "스킬", exact: true })).toHaveAttribute("aria-current", "page");
    expect(await page.evaluate(() => window.__samePage === true), "the tab opened without a page reload").toBe(true);
    expect(errors).toEqual([]);
  });
});

test("패널 코드는 페이지를 처음 받을 때 함께 오지 않는다 @regression", async ({ page }) => {
  // Every script the server's HTML names (script tags and the client chunks listed for hydration) is first-load work;
  // none of them may carry the panel.
  const response = await page.request.get(characterPath("상세"));
  expect(response.ok()).toBe(true);
  const html = await response.text();
  const scripts = [...new Set(html.match(/\/_next\/static\/chunks\/[^"'\\\s]+\.js/g) ?? [])];
  expect(scripts.length, "the page names its scripts").toBeGreaterThan(0);
  const carrying = [];
  for (const src of scripts) {
    const body = await (await page.request.get(src)).text();
    if (body.includes("tooltip-content")) carrying.push(src);
  }
  expect(carrying, "first-load scripts that carry the tooltip panel").toEqual([]);
});
