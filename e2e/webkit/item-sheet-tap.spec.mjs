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
  // No popover beside the item as well.
  await expect(page.locator("[data-slot=item-tooltip]")).toHaveCount(1);

  // Above the sheet, on the backdrop (the top of the screen has no item under it).
  await page.touchscreen.tap(195, 24);
  await expect(sheet).toHaveCount(0);
  await expect(item(page)).toHaveAttribute("aria-expanded", "false");
  // Focus goes back to the item, though a tap does not focus a button on iOS (#2480 review P2-1).
  await expect(item(page)).toBeFocused();

  await item(page).tap();
  await expect(page.getByRole("dialog", { name })).toBeVisible();
});
