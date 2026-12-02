// 회귀(10-25 운영 시나리오 점검, PM 총괄 12-02): 머리글 검색으로 요청 한도에 걸린 캐릭터 화면에 들어와도 흔들림이 없다(320 · 390).
// 답이 6초 늦을 때는 그동안 '캐릭터 정보를 조회하고 있어요.'가 보이고, 안내가 그 자리를 흔들림 없이 대신한다.
import { test, expect, gotoReady } from "../support/fixtures.mjs";
import { shiftMark, shiftsSince, watchShifts } from "../support/shifts.mjs";

// The page answers 429 (logged by the browser as a failed resource); the screen's own text is what is checked.
test.use({ allowConsoleErrors: true });

for (const width of [320, 390])
  for (const held of [0, 6000])
    test(`${width}${held ? " 답 6초 늦게" : ""}: 머리글 검색 → 요청 한도 화면, 흔들림 0 @regression`, async ({ page }) => {
      test.setTimeout(60_000);
      await page.setViewportSize({ width, height: 800 });
      await watchShifts(page);
      if (held)
        await page.route(
          (url) => url.pathname.startsWith("/character/") || url.pathname === "/api/characters",
          async (route) => {
            await new Promise((resolve) => setTimeout(resolve, held));
            await route.continue();
          },
        );
      await gotoReady(page, "/rankings");
      await page.waitForTimeout(500);
      const mark = await shiftMark(page);
      await page.getByRole("button", { name: "캐릭터 검색" }).first().click();
      const box = page.getByRole("combobox", { name: "캐릭터 이름" });
      await box.fill("과다");
      await box.press("Enter");
      await page.waitForURL(/\/character\//, { timeout: 20_000 });
      // While the answer is held, the wait reads as loading.
      if (held) await expect(page.getByText("캐릭터 정보를 조회하고 있어요.", { exact: true })).toBeVisible();
      // The page's own alert (Next's route announcer is an alert too).
      await expect(page.getByRole("alert").filter({ hasText: "쉬어 가요" })).toBeVisible({ timeout: 20_000 });
      await page.waitForTimeout(800);
      const { all, moved } = await shiftsSince(page, mark);
      expect(all, `흔들림 (${moved})`).toBe(0);
    });
