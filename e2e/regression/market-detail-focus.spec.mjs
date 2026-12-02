// 회귀(#1357 · Wave B #5): 넓은 화면은 상세가 페이지에서 시세표보다 앞이라(#1353) 키보드가 상세에 먼저 닿는다. 시세표에서
// 품목을 고르면 초점이 그 상세 제목으로 가고(넓은 화면은 스크롤 없이), 상세 맨 위 '시세판으로'(초점 받을 때만 보임, 자리 없음)로
// 시세표로 건너뛴다. 한 줄 화면(860 이하)은 상세가 표 위에 있어, 아래 행을 누르면 상세가 머리글 아래로 보이게 온다.
import { test, expect, gotoReady } from "../support/fixtures.mjs";
import { shiftsSince, watchShifts } from "../support/shifts.mjs";

const title = (page) => page.locator('[class*="detailTitle"]');

test("1280: 품목을 고르면 상세 제목에 초점(스크롤 없음), '시세판으로'로 시세표로 @regression", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await watchShifts(page);
  await gotoReady(page, "/market");
  const rows = page.locator('section[aria-labelledby="board-heading"] li button[aria-pressed]');
  await expect(rows.nth(1)).toBeVisible();
  const scrolled = await page.evaluate(() => window.scrollY);
  await rows.nth(1).click();
  await expect(title(page)).toBeFocused();
  const name = (await title(page).innerText()).trim();
  await expect(page.getByRole("region", { name: `${name} 시세` })).toBeVisible();
  expect(await page.evaluate(() => window.scrollY), "넓은 화면은 스크롤하지 않음").toBe(scrolled);

  // The skip link: out of sight until focused, then shown; Enter lands on the board, Tab on its first control.
  const skip = page.getByRole("link", { name: "시세판으로" });
  const shown = () => skip.evaluate((el) => getComputedStyle(el).opacity);
  expect(await shown()).toBe("0");
  const mark = await page.evaluate(() => performance.now());
  await skip.focus();
  expect(await shown()).toBe("1");
  await page.keyboard.press("Enter");
  await expect(page.locator("#board-heading")).toBeFocused();
  await page.keyboard.press("Tab");
  expect(
    await page.evaluate(() => !!document.activeElement?.closest('section[aria-labelledby="board-heading"]')),
    "Tab 다음은 시세표 안",
  ).toBe(true);
  expect((await shiftsSince(page, mark)).all, "건너뛰기 링크가 민 것").toBe(0);
});

for (const width of [360, 860])
  test(`${width}: 아래 행을 누르면 상세 제목에 초점, 상세가 머리글 아래로 보인다 @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await gotoReady(page, "/market");
    const rows = page.locator('section[aria-labelledby="board-heading"] li button[aria-pressed]');
    const row = rows.nth(4);
    await row.scrollIntoViewIfNeeded();
    await row.click();
    await expect(title(page)).toBeFocused();
    await expect(title(page)).toBeInViewport();
    // Settled under the sticky header (scroll-margin), not behind it.
    await expect
      .poll(() => title(page).evaluate((el) => Math.round(el.getBoundingClientRect().top)), { message: "제목 위치" })
      .toBeGreaterThanOrEqual(56);
  });
