// 회귀(#2494, A7): 시세 보드의 정렬 단추와 티어 탭(줄을 바꾸는 보드의 단추)을 a7-controls가 /market을 열지 않는
// 폭(421~1020)에서 하나씩 눌러도 페이지가 흔들리지 않고, 새로 온 줄도 모두 같은 높이(100px 이하)다.
// 줄 높이 시험의 전체 설명은 market-rows-face에 있다.
import { test, expect, gotoReady } from "../support/fixtures.mjs";
import { shiftsDuring, watchShifts } from "../support/shifts.mjs";
import { BOARD, ROWS, WIDTHS } from "../support/market-rows.mjs";

for (const width of WIDTHS.filter((w) => w > 420 && w !== 901 && w !== 1024))
  test(`@A7 ${width} 시세: 정렬 · 티어를 눌러 줄이 바뀌어도 흔들림 0, 줄 높이 그대로 @regression`, async ({ page }) => {
    test.slow();
    await page.setViewportSize({ width, height: 900 });
    await watchShifts(page);
    await gotoReady(page, "/market");
    const rows = page.locator(ROWS);
    await expect(rows.first()).toBeVisible();
    const moved = [];
    for (const group of ["정렬", "티어"]) {
      const controls = page.locator(BOARD).getByRole("group", { name: group }).getByRole("button");
      const count = await controls.count();
      expect(count, `${group} 단추`).toBeGreaterThan(1);
      for (let i = 0; i < count; i++) {
        const control = controls.nth(i);
        if ((await control.getAttribute("aria-pressed")) === "true") continue;
        const name = `${group}/${(await control.textContent()).trim()}`;
        // Measured until the new board has landed, not for a fixed time from the press: the press took (the control
        // reads pressed, so a dead button fails here) and the rows for it are drawn (the kept previous rows are marked
        // busy, which ROWS leaves out). The settle then catches what lands right after them.
        const shift = await shiftsDuring(page, async () => {
          await control.click();
          await expect(control, `${name} 눌림`).toHaveAttribute("aria-pressed", "true");
          await expect(page.locator(`${BOARD} ul[aria-busy]`)).toHaveCount(0);
          await expect(rows.first()).toBeVisible();
        });
        if (shift.all > 0) moved.push(`${name}: ${shift.all} (${shift.moved})`);
        const hs = await rows.evaluateAll((buttons) => buttons.map((b) => Math.round(b.getBoundingClientRect().height)));
        if (new Set(hs).size !== 1 || hs[0] > 100) moved.push(`${name}: 줄 높이 ${[...new Set(hs)]}`);
      }
    }
    expect(moved, `${width}: 누른 뒤 흔들림 · 줄 높이`).toEqual([]);
  });
