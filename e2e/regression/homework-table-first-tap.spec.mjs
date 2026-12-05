// 숙제 체크 표 보기 (v0.3.20 RC P2-2): the first row's first box is off to the right; brought into view for the tap,
// at 375 and 390 wide it sits partly under the pinned name column. The first tap on it must tick it. (It used to
// scroll the table on focus, between press and release, so the release landed beside the box and the tap did nothing;
// 414 moved only 1px and worked.) Keyboard focus still scrolls a covered box into view.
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

for (const touch of [false, true])
  test.describe(touch ? "터치 있음" : "터치 없음", () => {
    test.use({ hasTouch: touch });
    for (const width of [375, 390])
      test(`${width} 표 보기: 첫 줄 첫 칸을 처음 ${touch ? "탭" : "클릭"}하면 바로 체크된다 @regression`, async ({ page }) => {
        await page.setViewportSize({ width, height: 844 });
        const table = await openTable(page);
        const box = table.locator("tbody tr").first().getByRole("checkbox").first();
        await expect(box).not.toBeChecked();
        // Where the table stands at the press and at the click (the tap scrolls the box into view first).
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
        const press = await page.evaluate(() => window.__press);
        // The case QA hit: at the press the box's cell is partly under the pinned column.
        expect(press.covered, "누르는 순간 칸이 이름 칸에 일부 가려짐").toBeGreaterThan(0);
        // A pointer focus never scrolls the table between press and release.
        expect(await page.evaluate(() => window.__click)).toBe(press.scrollLeft);
      });
  });

test("390 표 보기: 키보드로 이름 칸 밑에 가려진 칸에 오면 그 칸이 보이게 옆으로 넘어간다 @regression", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const table = await openTable(page);
  const row = table.locator("tbody tr").first();
  const box = row.getByRole("checkbox").first();
  // Scrolled to the far end, the first raid column is under the pinned name column.
  await table.evaluate((el) => (el.scrollLeft = el.scrollWidth));
  expect(await covered(box), "끝까지 넘기면 첫 칸이 이름 칸 밑").toBeGreaterThan(0);
  // From the last focusable thing before it in the row (the name cell), Tab onto the box.
  await row.locator("th").getByRole("button").last().focus();
  await page.keyboard.press("Tab");
  await expect(box).toBeFocused();
  expect(await box.evaluate((el) => el.matches(":focus-visible"))).toBe(true);
  await expect.poll(() => covered(box), "키보드로 온 칸은 이름 칸에 가려지지 않음").toBeLessThanOrEqual(0);
});
