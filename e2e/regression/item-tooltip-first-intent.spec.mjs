// 아이템 상세 카드의 팝오버는 처음 쓰일 때 붙는다(캐릭터 페이지 첫 렌더 연구 2단계). 그 전의 아이템은 같은 표시의
// 보통 버튼이다. 처음 마우스를 올리거나 누르거나 Enter · Space를 친 그 한 번으로 카드가 열려야 하고(첫 동작을 잃지 않음),
// 버튼이 바뀌어도 이름 · 역할 · 속성 · 크기와 둘레의 자리가 그대로여야 한다. 휴대폰의 탭은 item-sheet-shared가 본다.
import { test, expect, characterPath, gotoReady } from "../support/fixtures.mjs";

const triggers = (page) => page.locator("[data-slot=item-tooltip-trigger]:visible");
const cards = (page) => page.locator("[data-slot=item-tooltip][data-open]");
const byName = (page, label) => page.getByRole("button", { name: label, exact: true });

/** What a reader and the layout see of a trigger: attributes (without Base UI's own id), its content, its box. */
const snapshot = (trigger) =>
  trigger.evaluate((el) => {
    const r = el.getBoundingClientRect();
    return {
      attributes: [...el.attributes]
        .filter((a) => a.name !== "id")
        .map((a) => `${a.name}=${a.value}`)
        .sort(),
      html: el.innerHTML,
      box: [r.x, r.y, r.width, r.height].map((v) => Math.round(v * 100) / 100),
    };
  });

/** Every item's box and its row's box, to see that nothing round an item moves when its popover comes. */
const layout = (page) =>
  page.locator("[data-slot=item-tooltip-trigger]").evaluateAll((els) =>
    els.map((el) => {
      const a = el.getBoundingClientRect();
      const b = (el.parentElement ?? el).getBoundingClientRect();
      return [a.x, a.y, a.width, a.height, b.x, b.y, b.width, b.height].map((v) => Math.round(v * 100) / 100).join(",");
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

for (const width of [320, 1280]) {
  test(`${width}: 아이템마다 팝오버가 붙어도 아이템과 그 줄의 자리 · 크기는 그대로 @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await gotoReady(page, characterPath("상세", "combat"));
    await expect(triggers(page).first()).toBeVisible();
    const before = await layout(page);
    const count = Math.min(8, await triggers(page).count());
    for (let i = 0; i < count; i++) {
      const trigger = triggers(page).nth(i);
      await trigger.evaluate((el) => el.scrollIntoView({ block: "center" }));
      // Focus first (no popover), then Enter: the popover mounts and opens; Escape closes it.
      await trigger.focus();
      await page.keyboard.press("Enter");
      await expect(cards(page)).toHaveCount(1);
      await page.keyboard.press("Escape");
      await expect(cards(page)).toHaveCount(0);
    }
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect(page.locator("[data-slot=item-tooltip-trigger][id]")).toHaveCount(count);
    expect(await layout(page)).toEqual(before);
  });
}
