// 숙제 체크 표 보기: a box whose cell is partly under the pinned name column (on a phone: the first row's first box,
// scrolled into view, 12-20px under at 375 / 390) must tick on the first tap. (It used to scroll the table on focus,
// between press and release, so the release landed beside the box and the tap did nothing.) Keyboard focus still
// scrolls a covered box into view, also when the browser highlights every focus (then :focus-visible matches a tap's
// focus too; a press is told apart by the press itself).
// The test sets the table's scroll itself (the box's middle 7px clear of the pin, its cell partly under) instead of
// leaving it to the tap's own scroll-into-view, which depends on sub-pixel layout and on the tool's retry alignment.
// Fresh context per test (light theme, the default). Requests are not intercepted: the roster is the test server's
// '상세' roster, loaded on screen.
import { test, expect, gotoReady } from "../support/fixtures.mjs";

async function openTable(page) {
  await gotoReady(page, "/tools/homework");
  await page.getByRole("textbox", { name: "캐릭터 이름" }).fill("상세");
  await page.getByRole("button", { name: "불러오기" }).click();
  await page.getByRole("button", { name: /^\d+명 추가$/ }).click();
  await expect(page.getByRole("region", { name: "상세 숙제" })).toBeVisible();
  await page.getByRole("button", { name: "표 보기" }).click();
  const table = page.getByRole("region", { name: "원정대 숙제 표" });
  await expect(table.getByRole("table")).toBeVisible();
  return table;
}

/** How far the pinned name column covers the cell of `box` (px; 0 or less: not covered). */
const covered = (box) =>
  box.evaluate((input) => {
    const cell = input.closest("td");
    const pin = cell.parentElement.querySelector("th");
    return pin.getBoundingClientRect().right - cell.getBoundingClientRect().left;
  });

/** Where the tap lands: the box's middle, this far right of the pin's edge. */
const CLEAR = 7;

/**
 * Scrolls the table so the middle of `box` is CLEAR px right of the pinned name column, its cell partly under it.
 * Returns the box's half width.
 */
async function setUnderPin(box) {
  await box.evaluate((input, clear) => {
    const wrap = input.closest("[role=region]");
    const pin = input.closest("tr").querySelector("th");
    const b = input.getBoundingClientRect();
    wrap.scrollLeft += (b.left + b.right) / 2 - pin.getBoundingClientRect().right - clear;
  }, CLEAR);
  return box.evaluate((input) => ({ half: input.getBoundingClientRect().width / 2 }));
}

/**
 * Browsers can be set to highlight every focus (e.g. a quick highlight on the focused object): :focus-visible then
 * matches a tap's or click's focus too. The page reads it through matches(), so the test makes matches(':focus-visible')
 * true for the focused element.
 */
const highlightEveryFocus = (page) =>
  page.addInitScript(() => {
    const matches = Element.prototype.matches;
    Element.prototype.matches = function (selector) {
      return selector === ":focus-visible" ? this === document.activeElement : matches.call(this, selector);
    };
  });

for (const highlight of [false, true])
  for (const touch of [false, true])
    test.describe(`${highlight ? "모든 포커스 강조 · " : ""}${touch ? "터치 있음" : "터치 없음"}`, () => {
      test.use({ hasTouch: touch });
      for (const width of [375, 390])
        test(`${width} 표 보기: 첫 줄 첫 칸을 처음 ${touch ? "탭" : "클릭"}하면 바로 체크된다 @regression`, async ({ page }) => {
          if (highlight) await highlightEveryFocus(page);
          await page.setViewportSize({ width, height: 844 });
          const table = await openTable(page);
          const box = table.locator("tbody tr").first().getByRole("checkbox").first();
          await expect(box).not.toBeChecked();
          const { half } = await setUnderPin(box);
          // Where the table stands at the press and at the click.
          await box.evaluate((input) => {
            const wrap = input.closest("[role=region]");
            const cell = input.closest("td");
            const pin = cell.parentElement.querySelector("th");
            input.addEventListener("pointerdown", () => {
              window.__press = { scrollLeft: wrap.scrollLeft, covered: pin.getBoundingClientRect().right - cell.getBoundingClientRect().left };
            }, { once: true });
            document.addEventListener("click", () => (window.__click = wrap.scrollLeft), { capture: true, once: true });
          });
          if (touch) await box.tap();
          else await box.click();
          await expect(box).toBeChecked();
          if (highlight) expect(await box.evaluate((el) => el.matches(":focus-visible")), "탭으로 온 포커스도 강조됨").toBe(true);
          const press = await page.evaluate(() => window.__press);
          // The case under test: at the press the cell is under the pinned column by more than the box's half width,
          // so a focus scroll by that much would move the press point (the box's middle) off the box.
          expect(press.covered, "누르는 순간 칸이 이름 칸에 반 칸 넘게 가려짐").toBeGreaterThan(half);
          // A pointer focus never scrolls the table between press and release.
          expect(await page.evaluate(() => window.__click)).toBe(press.scrollLeft);
        });
    });

for (const highlight of [false, true])
  for (const cancelled of [false, true])
  test(`390 표 보기${highlight ? "(모든 포커스 강조)" : ""}${cancelled ? "(칸 누름이 취소된 뒤)" : ""}: 키보드로 이름 칸 밑에 가려진 칸에 오면 그 칸이 보이게 옆으로 넘어간다 @regression`, async ({ page }) => {
    if (highlight) await highlightEveryFocus(page);
    await page.setViewportSize({ width: 390, height: 844 });
    const table = await openTable(page);
    const row = table.locator("tbody tr").first();
    const box = row.getByRole("checkbox").first();
    // Scrolled to the far end, the first raid column is under the pinned name column.
    await table.evaluate((el) => (el.scrollLeft = el.scrollWidth));
    // A press on the cell that the browser cancels (it became a scroll) brings no focus; the next keyboard focus must still scroll.
    if (cancelled) for (const type of ["pointerdown", "pointercancel"]) await box.locator("..").dispatchEvent(type);
    expect(await covered(box), "끝까지 넘기면 첫 칸이 이름 칸 밑").toBeGreaterThan(0);
    // From the last focusable thing before it in the row (the name cell), Tab onto the box.
    await row.locator("th").getByRole("button").last().focus();
    await page.keyboard.press("Tab");
    await expect(box).toBeFocused();
    expect(await box.evaluate((el) => el.matches(":focus-visible"))).toBe(true);
    await expect.poll(() => covered(box), "키보드로 온 칸은 이름 칸에 가려지지 않음").toBeLessThanOrEqual(0);
  });

// #2467: on Tab the browser first scrolls the box into view itself, which leaves its cell a fractional width under the
// pinned name column (the fraction follows the columns' text, so the fonts actually drawn). The page then scrolls back
// by that width, but the browser rounds the scroll position to a whole pixel: with a fraction under .5 the cell stayed
// up to half a pixel under (0.296875px seen with the fallback font). Here the table is shifted by a chosen fraction, so
// every rounding direction is met every run.
test("390 표 보기: 가려진 폭에 소수점이 있어도 키보드로 온 칸은 전혀 가려지지 않는다 @regression", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const table = await openTable(page);
  const row = table.locator("tbody tr").first();
  const box = row.getByRole("checkbox").first();
  for (const shift of [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9]) {
    // The cells move by the shift; the pinned name column stays at the box's edge.
    await table.getByRole("table").evaluate((el, px) => (el.style.marginLeft = `${px}px`), shift);
    await table.evaluate((el) => (el.scrollLeft = el.scrollWidth));
    expect(await covered(box), `${shift}: 끝까지 넘기면 첫 칸이 이름 칸 밑`).toBeGreaterThan(0);
    await row.locator("th").getByRole("button").last().focus();
    await page.keyboard.press("Tab");
    await expect(box).toBeFocused();
    await expect.poll(() => covered(box), `${shift}: 키보드로 온 칸은 이름 칸에 가려지지 않음`).toBeLessThanOrEqual(0);
  }
});
