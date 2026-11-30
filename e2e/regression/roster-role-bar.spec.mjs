// 회귀: 원정대 탭 구성의 '역할' 막대(api #1201). 딜러 · 서포터 · 확인 전 순서(수와 상관없이), 확인 전은 있을 때만,
// 비율 합 100.0%. 확인한 캐릭터가 하나도 없으면 막대 대신 한 줄 안내. 좁은 화면에서도 넘치지 않고 첫 로드에 흔들림이 없다.
import { test, expect, characterPath, gotoReady } from "../support/fixtures.mjs";
import { shiftsSince, watchShifts } from "../support/shifts.mjs";

const EMPTY = "아직 확인한 캐릭터가 없어 역할을 셀 수 없어요.";

/** Whether anything in the region sticks out of it or the page scrolls sideways. */
const overflow = (region) =>
  region.evaluate((section) => {
    const box = section.getBoundingClientRect();
    const out = [...section.querySelectorAll("*")].filter((node) => {
      const r = node.getBoundingClientRect();
      return r.width > 0 && (r.left < box.left - 0.5 || r.right > box.right + 0.5);
    });
    return { page: document.documentElement.scrollWidth - window.innerWidth, out: out.map((n) => n.textContent.trim()) };
  });

for (const width of [320, 1280]) {
  test(`${width} 원정대 역할 막대: 딜러 · 서포터 · 확인 전 순서, 합 100% @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await watchShifts(page);
    await gotoReady(page, characterPath("역할원정대", "siblings"));
    const roles = page.getByRole("region", { name: "역할", exact: true });
    await expect(roles.locator("li")).toHaveText([/^딜러\s*2명 · 50\.0%$/, /^서포터\s*1명 · 25\.0%$/, /^확인 전\s*1명 · 25\.0%$/]);
    await expect(roles).not.toContainText(EMPTY);
    expect(await overflow(roles)).toEqual({ page: 0, out: [] });
    const load = await shiftsSince(page);
    expect(load.all, `첫 로드 흔들림 (${load.moved})`).toBe(0);
  });

  test(`${width} 원정대 역할: 확인한 캐릭터가 없으면 막대 대신 안내 한 줄 @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await watchShifts(page);
    await gotoReady(page, characterPath("상세", "siblings"));
    const roles = page.getByRole("region", { name: "역할", exact: true });
    await expect(roles).toContainText(EMPTY);
    await expect(roles.locator("li")).toHaveCount(0);
    expect(await overflow(roles)).toEqual({ page: 0, out: [] });
    const load = await shiftsSince(page);
    expect(load.all, `첫 로드 흔들림 (${load.moved})`).toBe(0);
  });
}
