// 페이지에 하나뿐인 아이템 시트를 실제 WebKit(사파리 엔진), 아이폰 크기에서 누른다. 아이템은 서버와 같은 팝오버로
// 그려지고, 누르는 순간의 터치로 시트를 연다. 누르면 그 아이템 카드가 시트에 열리고, 탭 뒤에 브라우저가 보내는 마우스
// 이벤트로 닫히지 않으며, 시트 위쪽 바깥을 누르면 닫힌다. 다시 누르면 또 열린다.
// Only the opt-in 'webkit-phone' project runs this folder (E2E_WEBKIT=1, the CI job 'e2e webkit').
import { test, expect, characterPath, gotoReady } from "../support/fixtures.mjs";

const item = (page) => page.locator("[data-slot=item-tooltip-trigger]:visible").first();
const cardName = async (trigger) => (await trigger.getAttribute("aria-label")).replace(/ 상세 보기$/, "");

test("아이템 시트: 누르면 그 카드가 시트에 열리고 그대로, 바깥을 누르면 닫힘, 다시 누르면 열림 @webkit", async ({ page }) => {
  await gotoReady(page, characterPath("상세"));
  await item(page).evaluate((el) => window.scrollBy(0, el.getBoundingClientRect().top - 200));
  const name = await cardName(item(page));
  const sheet = page.getByRole("dialog", { name });

  await item(page).tap();
  await expect(sheet).toBeVisible();
  await expect(sheet.locator("[data-slot=item-detail]")).toBeVisible();
  // The mouse events WebKit sends after a tap must not close it.
  await page.waitForTimeout(400);
  await expect(sheet).toBeVisible();
  await expect(item(page)).toHaveAttribute("aria-expanded", "true");
  // The sheet, not the popover (a popover has a side; WebKit's click after a tap says "mouse", #2479), and no popover beside it.
  await expect(page.locator("[data-slot=item-tooltip]")).toHaveCount(1);
  await expect(page.locator("[data-slot=item-tooltip][data-side]")).toHaveCount(0);

  // Above the sheet, on the backdrop (the top of the screen has no item under it).
  await page.touchscreen.tap(195, 24);
  await expect(sheet).toHaveCount(0);
  await expect(item(page)).toHaveAttribute("aria-expanded", "false");
  // Focus goes back to the item, though a tap does not focus a button on iOS (#2480 review P2-1).
  await expect(item(page)).toBeFocused();

  await item(page).tap();
  await expect(page.getByRole("dialog", { name })).toBeVisible();
});

// Back closes only the sheet (#2479); a tap outside leaves no history entry behind.
test("아이템 시트: 뒤로 가기는 시트만 닫고, 한 번 더 뒤로 가면 이전 페이지, 바깥을 눌러 닫은 뒤 뒤로 가기는 바로 이전 페이지 @webkit", async ({
  page,
}) => {
  const back = () => page.evaluate(() => history.back());
  await gotoReady(page, "/privacy");
  await gotoReady(page, characterPath("상세"));
  const url = page.url();
  await item(page).evaluate((el) => window.scrollBy(0, el.getBoundingClientRect().top - 200));
  const name = await cardName(item(page));
  const sheet = page.getByRole("dialog", { name });

  await item(page).tap();
  await expect(sheet).toBeVisible();
  await expect(page.locator("[data-slot=item-tooltip][data-side]")).toHaveCount(0);
  await back();
  await expect(sheet).toHaveCount(0);
  await expect(item(page)).toHaveAttribute("aria-expanded", "false");
  await expect(item(page)).toBeFocused();
  expect(page.url()).toBe(url);

  await item(page).tap();
  await expect(sheet).toBeVisible();
  await page.touchscreen.tap(195, 24);
  await expect(sheet).toHaveCount(0);
  await back();
  await expect(page).toHaveURL(/\/privacy$/);
});
