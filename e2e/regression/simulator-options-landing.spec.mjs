// 회귀(성능 점검 12-02, PM 총괄 (4)): 캐릭터 시뮬레이터 탭에서 선택지 답이 늦게 와도(800ms) 입력 칸이 그려질 때 흔들림 0.
// 입력 칸은 낮은 우선순위로 나눠 그리고, 그동안은 준비 문장이 자리를 지킨다.
import { test, expect, gotoReady, characterPath } from "../support/fixtures.mjs";
import { shiftMark, shiftsSince, watchShifts } from "../support/shifts.mjs";

for (const width of [412, 1280])
  test(`시뮬레이터 탭 ${width}: 선택지가 늦게 와도 입력 칸이 그려질 때 흔들림 0 @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.route("**/api/combat-power/options**", async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 800));
      await route.continue();
    });
    await watchShifts(page);
    await page.goto(characterPath("상세", "simulator"));
    await expect(page.getByText("시뮬레이터를 준비하고 있어요…")).toBeVisible();
    const mark = await shiftMark(page);
    await expect(page.getByRole("toolbar", { name: "입력 기록" })).toBeVisible();
    await expect(page.getByText("시뮬레이터를 준비하고 있어요…")).toHaveCount(0);
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(600);
    const { all, moved } = await shiftsSince(page, mark);
    expect(all, `선택지가 온 뒤 흔들림 (${moved})`).toBe(0);
  });
