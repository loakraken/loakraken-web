// 아이템 상세 카드의 팝오버는 처음 쓰일 때 붙는다(regression/item-tooltip-first-intent의 휴대폰 쪽). 실제 WebKit(사파리
// 엔진)에서 처음 탭은 팝오버가 없는 보통 버튼에서 시작하고, 그 한 번의 탭으로 시트가 열린다. WebKit은 탭 뒤의 클릭을
// "마우스"로 보내므로, 누른 손가락(터치)을 기억해 둔 것이 시트를 연다. 탭 뒤에 오는 마우스 이벤트로 닫히지 않고, 열고
// 닫아도 아이템과 그 줄 · 다음 줄의 자리는 그대로다. WebKit에는 레이아웃 이동 기록이 없어 자리를 직접 비교한다.
// Only the opt-in 'webkit-phone' project runs this folder (E2E_WEBKIT=1, the CI job 'e2e webkit').
import { test, expect, characterPath, gotoReady } from "../support/fixtures.mjs";

const triggers = (page) => page.locator("[data-slot=item-tooltip-trigger]:visible");
const byName = (page, label) => page.getByRole("button", { name: label, exact: true });
// The same item by its label attribute: under the open sheet (modal) the page is out of the accessibility tree.
const itemNamed = (page, label) => page.locator(`[data-slot=item-tooltip-trigger][aria-label="${label}"]`);

/** An item's box, its row's and the next row's, in page coordinates (scrolling does not change them). */
const around = (trigger) =>
  trigger.evaluate((el) =>
    [el, el.parentElement, el.parentElement?.nextElementSibling]
      .filter(Boolean)
      .map((node) => {
        const r = node.getBoundingClientRect();
        return [r.x + scrollX, r.y + scrollY, r.width, r.height].map((v) => Math.round(v * 100) / 100).join(",");
      }),
  );

for (const width of [320, 390])
  test(`${width}: 처음 탭은 보통 버튼에서 시작해 한 번에 시트가 열리고, 자리 그대로 @webkit`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await gotoReady(page, characterPath("상세", "combat"));
    const item = triggers(page).nth(1);
    await item.evaluate((el) => window.scrollBy(0, el.getBoundingClientRect().top - 200));
    const label = await item.getAttribute("aria-label");
    const sheet = page.getByRole("dialog", { name: label.replace(/ 상세 보기$/, "") });
    // No popover on the page yet (Base UI ids each trigger it mounts) and no card drawn.
    await expect(page.locator("[data-slot=item-tooltip-trigger][id]")).toHaveCount(0);
    await expect(page.locator("[data-slot=item-tooltip]")).toHaveCount(0);
    const before = await around(item);

    await item.tap();
    await expect(sheet).toBeVisible();
    await expect(sheet.locator("[data-slot=item-detail]")).toBeVisible();
    // The mouse events WebKit sends after a tap must not close it, and no popover opens beside the item.
    await page.waitForTimeout(400);
    await expect(sheet).toBeVisible();
    await expect(page.locator("[data-slot=item-tooltip][data-side]")).toHaveCount(0);
    await expect(itemNamed(page, label)).toHaveAttribute("aria-expanded", "true");
    expect(await around(itemNamed(page, label)), "시트가 열린 뒤 자리").toEqual(before);
    // Only the tapped item took a popover.
    await expect(page.locator("[data-slot=item-tooltip-trigger][id]")).toHaveCount(1);

    // Above the sheet, on the backdrop: it closes, focus goes back to the item, nothing moved.
    await page.touchscreen.tap(Math.round(width / 2), 24);
    await expect(sheet).toHaveCount(0);
    await expect(byName(page, label)).toHaveAttribute("aria-expanded", "false");
    await expect(byName(page, label)).toBeFocused();
    expect(await around(byName(page, label)), "닫은 뒤 자리").toEqual(before);
  });
