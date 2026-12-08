// 아이템 상세 카드의 팝오버는 처음 쓰일 때 붙는다(캐릭터 페이지 첫 렌더 연구 2단계). 그 전의 아이템은 같은 표시의
// 보통 버튼이다. 처음 마우스를 올리거나 누르거나 Enter · Space를 친 그 한 번으로 카드가 열려야 하고(첫 동작을 잃지 않음),
// 버튼이 바뀌어도 이름 · 역할 · 속성 · 크기와 둘레의 자리가 그대로여야 한다. 휴대폰의 탭은 item-sheet-shared가 본다.
import { test, expect, characterPath, gotoReady } from "../support/fixtures.mjs";
import { shiftsDuring, watchShifts } from "../support/shifts.mjs";

const triggers = (page) => page.locator("[data-slot=item-tooltip-trigger]:visible");
const cards = (page) => page.locator("[data-slot=item-tooltip][data-open]");
const byName = (page, label) => page.getByRole("button", { name: label, exact: true });
// The same item by its label attribute: under an open sheet (modal) the page is out of the accessibility tree.
const itemNamed = (page, label) => page.locator(`[data-slot=item-tooltip-trigger][aria-label="${label}"]`);

/**
 * What a reader and the layout see of a trigger: its attributes (without Base UI's own id), its content and its box.
 * The content is compared element by element with each style as the browser reads it: the server writes
 * `--icon-size:44px` and a client render `--icon-size: 44px;`, the same style.
 */
const snapshot = (trigger) =>
  trigger.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const attrs = (node) =>
      [...node.attributes]
        .filter((a) => node !== el || a.name !== "id")
        .map((a) => (a.name === "style" ? `style=${node.style.cssText}` : `${a.name}=${a.value}`))
        .sort();
    return {
      attributes: attrs(el),
      content: [...el.querySelectorAll("*")].map((node) => `${node.tagName} ${attrs(node).join(" ")}`),
      text: el.textContent,
      box: [r.x, r.y, r.width, r.height].map((v) => Math.round(v * 100) / 100),
    };
  });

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

/** The pointer onto the middle of `locator` in one move, after checking that nothing covers that point. */
async function pointAt(page, locator) {
  const box = await locator.boundingBox();
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  expect(await locator.evaluate((el, [px, py]) => el.contains(document.elementFromPoint(px, py)), [x, y]), "포인터 자리를 다른 요소가 가림").toBe(true);
  await page.mouse.move(x, y);
}

test("1280: 팝오버는 처음 올린 아이템에만 붙고, 한 번 움직여 올린 것만으로 카드가 열림, 표시 · 크기는 그대로 @regression", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await gotoReady(page, characterPath("상세", "combat"));
  // Hydrated with no popover: Base UI gives every trigger it mounts an id.
  await expect(triggers(page).first()).toBeVisible();
  await expect(page.locator("[data-slot=item-tooltip-trigger][id]")).toHaveCount(0);

  const trigger = triggers(page).nth(2);
  const label = await trigger.getAttribute("aria-label");
  await trigger.evaluate((el) => el.scrollIntoView({ block: "center" }));
  const before = await snapshot(trigger);
  expect(before.attributes).toEqual(expect.arrayContaining(["aria-expanded=false", "aria-haspopup=dialog", "type=button"]));

  // One move onto it, then stillness: Base UI's hover waits for the pointer to rest (180ms) and opens.
  await pointAt(page, trigger);
  await expect(cards(page)).toHaveCount(1);
  await expect(cards(page)).toHaveAttribute("aria-label", label.replace(/ 상세 보기$/, ""));
  await expect(byName(page, label)).toHaveAttribute("aria-expanded", "true");
  // Only this item took a popover.
  await expect(page.locator("[data-slot=item-tooltip-trigger][id]")).toHaveCount(1);

  await page.mouse.move(0, 0);
  await expect(cards(page)).toHaveCount(0);
  const after = await snapshot(byName(page, label));
  expect(after).toEqual(before);
});

// Focus put on a plain item (by the page, as the spec-up goal list does for its first new step), then the pointer
// arms it: the trigger that takes its place keeps the focus, shown as it was, and the hover opens the card as usual.
test("1280: 초점이 있는 보통 버튼에 팝오버가 붙어도 초점은 새 버튼에, 초점 표시도 그대로 @regression", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await gotoReady(page, characterPath("상세", "combat"));
  const trigger = triggers(page).nth(5);
  const label = await trigger.getAttribute("aria-label");
  await trigger.evaluate((el) => el.scrollIntoView({ block: "center" }));
  await trigger.evaluate((el) => el.focus());
  await expect(trigger).toBeFocused();
  await expect(page.locator("[data-slot=item-tooltip-trigger][id]")).toHaveCount(0);
  const shown = await trigger.evaluate((el) => el.matches(":focus-visible"));

  await pointAt(page, trigger);
  await expect(page.locator("[data-slot=item-tooltip-trigger][id]")).toHaveCount(1);
  await expect(byName(page, label), "팝오버가 붙은 뒤 초점").toBeFocused();
  expect(await byName(page, label).evaluate((el) => el.matches(":focus-visible")), "초점 표시").toBe(shown);
  await expect(cards(page)).toHaveCount(1);
});

for (const key of ["Enter", "Space"]) {
  test(`1280: 처음 누른 ${key}로 카드가 열리고 초점이 카드로, Esc로 아이템에 돌아옴 @regression`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await gotoReady(page, characterPath("상세", "combat"));
    const trigger = triggers(page).nth(key === "Enter" ? 1 : 3);
    const label = await trigger.getAttribute("aria-label");
    await trigger.evaluate((el) => el.scrollIntoView({ block: "center" }));
    const before = await snapshot(trigger);

    await trigger.focus();
    await expect(page.locator("[data-slot=item-tooltip-trigger][id]")).toHaveCount(0);
    await page.keyboard.press(key);
    await expect(cards(page)).toHaveCount(1);
    await expect(cards(page)).toHaveAttribute("aria-label", label.replace(/ 상세 보기$/, ""));
    await expect(byName(page, label)).toHaveAttribute("aria-expanded", "true");
    // A key press puts focus in the card (it can be read and scrolled).
    await expect.poll(() => cards(page).evaluate((card) => card.contains(document.activeElement))).toBe(true);

    await page.keyboard.press("Escape");
    await expect(cards(page)).toHaveCount(0);
    await expect(byName(page, label)).toBeFocused();
    expect(await byName(page, label).evaluate((el) => el.matches(":focus-visible"))).toBe(true);
    const after = await snapshot(byName(page, label));
    expect(after).toEqual(before);
  });
}

test("1280: 처음 누른 클릭으로 카드가 고정되고(올린 것과 같은 카드), 다시 누르면 닫힘 @regression", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await gotoReady(page, characterPath("상세", "combat"));
  const trigger = triggers(page).nth(4);
  const label = await trigger.getAttribute("aria-label");
  await trigger.evaluate((el) => el.scrollIntoView({ block: "center" }));
  await trigger.click();
  await expect(cards(page)).toHaveCount(1);
  await expect(cards(page)).toHaveAttribute("aria-label", label.replace(/ 상세 보기$/, ""));
  // Pinned: it stays past the hover close delay with the pointer still on the item.
  await page.waitForTimeout(400);
  await expect(cards(page)).toHaveCount(1);
  await byName(page, label).click();
  await expect(cards(page)).toHaveCount(0);
});

/** No popover is mounted on the page yet: the first press starts from the plain button (Base UI ids what it mounts). */
async function expectPlain(page) {
  await expect(page.locator("[data-slot=item-tooltip-trigger][id]"), "팝오버가 붙은 아이템").toHaveCount(0);
  await expect(page.locator("[data-slot=item-tooltip]"), "그려진 카드").toHaveCount(0);
}

// The first press on a phone width: the press that mounts the popover moves nothing, whether it is a finger (the
// item sheet) or a mouse (the popover beside the item). The shift log counts every shift, also those right after input.
for (const width of [320, 360]) {
  test.describe(`${width} 터치`, () => {
    test.use({ viewport: { width, height: 800 }, hasTouch: true, isMobile: true });
    test(`${width}: 처음 탭은 보통 버튼에서 시작해 한 번에 시트가 열리고, 흔들림 0 @regression`, async ({ page }) => {
      await watchShifts(page);
      await gotoReady(page, characterPath("상세", "combat"));
      const item = triggers(page).nth(0);
      await item.evaluate((el) => window.scrollBy(0, el.getBoundingClientRect().top - 160));
      const label = await item.getAttribute("aria-label");
      await expectPlain(page);
      const before = await around(item);
      const shift = await shiftsDuring(page, async () => {
        await item.tap();
        await expect(page.getByRole("dialog", { name: label.replace(/ 상세 보기$/, "") })).toBeVisible();
      });
      expect(shift.all, `흔들림 (${shift.moved})`).toBe(0);
      // The sheet, not a popover beside the item.
      await expect(page.locator("[data-slot=item-tooltip][data-side]")).toHaveCount(0);
      await expect(itemNamed(page, label)).toHaveAttribute("aria-expanded", "true");
      expect(await around(itemNamed(page, label)), "시트가 열린 뒤 아이템 · 그 줄 · 다음 줄 자리").toEqual(before);
    });
  });

  test(`${width}: 처음 누른 클릭(마우스)으로 카드가 열리고, 흔들림 0 @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await watchShifts(page);
    await gotoReady(page, characterPath("상세", "combat"));
    const item = triggers(page).nth(0);
    await item.evaluate((el) => el.scrollIntoView({ block: "center" }));
    const label = await item.getAttribute("aria-label");
    await expectPlain(page);
    const before = await around(item);
    const shift = await shiftsDuring(page, async () => {
      await item.click();
      await expect(cards(page)).toHaveCount(1);
    });
    expect(shift.all, `흔들림 (${shift.moved})`).toBe(0);
    await expect(cards(page)).toHaveAttribute("aria-label", label.replace(/ 상세 보기$/, ""));
    expect(await around(byName(page, label)), "카드가 열린 뒤 아이템 · 그 줄 · 다음 줄 자리").toEqual(before);
  });
}

for (const width of [320, 1280]) {
  test(`${width}: 아이템마다 팝오버가 붙어도 아이템과 그 줄의 자리 · 크기는 그대로 @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await gotoReady(page, characterPath("상세", "combat"));
    await expect(triggers(page).first()).toBeVisible();
    const count = Math.min(8, await triggers(page).count());
    for (let i = 0; i < count; i++) {
      const trigger = triggers(page).nth(i);
      const label = await trigger.getAttribute("aria-label");
      await trigger.evaluate((el) => el.scrollIntoView({ block: "center" }));
      const before = await around(trigger);
      // Focus first (no popover), then Enter: the popover mounts and opens; Escape closes it.
      await trigger.focus();
      await page.keyboard.press("Enter");
      await expect(cards(page)).toHaveCount(1);
      await page.keyboard.press("Escape");
      await expect(cards(page)).toHaveCount(0);
      expect(await around(trigger), `${label}: 팝오버가 붙은 뒤 자리`).toEqual(before);
    }
    await expect(page.locator("[data-slot=item-tooltip-trigger][id]")).toHaveCount(count);
  });
}
