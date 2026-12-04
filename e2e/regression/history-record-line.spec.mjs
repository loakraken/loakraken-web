// 회귀(PM-프론트 on #2310, 12-04): 통계 탭 '기록 표'의 '첫 기록 … · 최근 확인 …' 줄이 1280에서는 한 줄이지만 320에서는 두 줄로
// 접혀, 한 줄로 잡아 둔 자리보다 20px 커지며 아래(칭호 기록)가 모두 밀렸다(화면 밖이라 CLS에 안 잡힘). 이제 첫 기록 · 최근 확인이
// 어느 폭에서나 한 줄씩이고, 답이 오기 전 자리도 같은 두 줄이라 기록이 와도 이 칸의 높이가 그대로다.
import { test, expect, characterPath } from "../support/fixtures.mjs";

for (const width of [320, 1280])
  test(`${width}: 기록 표의 첫 기록 · 최근 확인 줄은 답이 와도 칸 높이를 바꾸지 않는다 @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    let release;
    const held = new Promise((r) => (release = r));
    await page.route("**/api/characters/history**", async (route) => {
      await held;
      await route.continue();
    });
    await page.goto(characterPath("상세", "stats"), { waitUntil: "domcontentloaded" });
    // Exactly the history's own line (the 칭호 기록 panel's says '칭호 기록을 불러오고 있어요').
    await expect(page.getByRole("status").filter({ hasText: /^\s*기록을 불러오고 있어요\.$/ })).toBeVisible();
    const panel = page.getByRole("region", { name: "기록 표", exact: true });
    const before = (await panel.boundingBox()).height;
    release();
    const line = panel.locator("p").filter({ hasText: "첫 기록" });
    await expect(line).toBeVisible();
    expect((await panel.boundingBox()).height, "기록 표 칸 높이").toBe(before);
    // A line each: 첫 기록, then 최근 확인 (no separator).
    await expect(line.locator("span")).toHaveCount(2);
    await expect(line.locator("span").first()).toContainText(/^첫 기록 /);
    await expect(line.locator("span").nth(1)).toContainText(/^최근 확인 /);
  });
