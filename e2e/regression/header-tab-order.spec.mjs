// 회귀(#1358, WCAG 2.4.3): 900px 이하 머리 줄의 메뉴 단추는 맨 오른쪽에 보이지만 페이지(키보드) 순서로는 로고 바로 다음이었다.
// 이제 Tab은 보이는 순서대로 왼쪽 → 오른쪽(로고 → (디스코드) → 캐릭터 검색 → 화면 테마 → 메뉴 열기), 메뉴 단추에는 초점 테두리가
// 보이고, 시트 열기 · Esc로 닫으면 초점이 단추로 돌아온다. 넓은 화면의 탭 메뉴 순서는 그대로.
import { test, expect, gotoReady } from "../support/fixtures.mjs";

/** Tab from the logo while focus stays in the header: each stop's name and left edge. */
async function headerStops(page) {
  const header = page.locator("header[data-sticky-chrome]");
  await header.getByRole("link", { name: "LOAKraken 홈" }).focus();
  const stops = [];
  for (let i = 0; i < 20; i++) {
    const stop = await page.evaluate(() => {
      const el = document.activeElement;
      if (!el?.closest("header[data-sticky-chrome]")) return null;
      const r = el.getBoundingClientRect();
      return { name: el.getAttribute("aria-label") ?? el.textContent.trim(), x: Math.round(r.left), w: Math.round(r.width) };
    });
    if (!stop) break;
    stops.push(stop);
    await page.keyboard.press("Tab");
  }
  return stops;
}

for (const width of [900, 360])
  test(`${width}: 머리 줄 Tab 순서가 보이는 순서와 같고, 메뉴 단추가 마지막 · 초점 테두리 @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await gotoReady(page, "/schedule");
    const stops = await headerStops(page);
    const seen = stops.map((s) => `${s.name}@${s.x}`).join(" → ");
    expect(stops.length, seen).toBeGreaterThanOrEqual(4);
    expect(stops.at(-1).name, `마지막은 메뉴 단추 (${seen})`).toBe("메뉴 열기");
    for (let i = 1; i < stops.length; i++) expect(stops[i].x, `왼쪽 → 오른쪽 (${seen})`).toBeGreaterThan(stops[i - 1].x);

    // The walk above ended one Tab past the menu button (focus left the header): back to it by keyboard.
    await page.keyboard.press("Shift+Tab");
    // Reached by Tab, the menu button shows its focus ring.
    const menu = page.getByRole("button", { name: "메뉴 열기" });
    await expect(menu).toBeFocused();
    expect(await menu.evaluate((el) => getComputedStyle(el).outlineStyle), "초점 테두리").not.toBe("none");

    // The sheet still opens from it and Esc brings focus back to it.
    await page.keyboard.press("Enter");
    await expect(page.getByRole("button", { name: "메뉴 닫기" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(menu).toBeFocused();
  });

test("1280: 넓은 화면은 로고 다음이 탭 메뉴(그대로), 메뉴 단추는 없음 @regression", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await gotoReady(page, "/schedule");
  const stops = await headerStops(page);
  expect(stops[1]?.x, "로고 다음은 탭 메뉴").toBeGreaterThan(stops[0].x);
  expect(stops.map((s) => s.name)).not.toContain("메뉴 열기");
  await expect(page.getByRole("navigation", { name: "주요 메뉴" })).toHaveCount(1);
});
