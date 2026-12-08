// 회귀(#2340): 원정대 전투력 기록(원정대 탭)은 429(LOST_ARK_RATE_LIMITED · CLIENT_RATE_LIMITED)에 다시 묻지 않는다.
// 이 쿼리만 retry: 1을 직접 정해 앱 전체 규칙(429는 다시 묻지 않음)을 덮어써, 기다려야 할 때 호출을 하나 더 썼다.
// 429면 요청은 한 번이고, 기록 줄은 '불러오지 못했어요' 대신 요청이 많을 때의 문구를 보인다. 그 밖의 실패는 지금처럼
// 한 번 다시 묻는다.
import { test, expect, characterPath, gotoReady } from "../support/fixtures.mjs";

/** Answers every roster combat power read with `status` (and `code`), counting the reads. */
async function answer(page, status, code) {
  const asked = [];
  await page.route("**/api/characters/roster-combat-power?*", (route) => {
    asked.push(Date.now());
    return route.fulfill({
      status,
      headers: { "Cache-Control": "no-store", ...(status === 429 ? { "Retry-After": "30" } : {}) },
      json: { ok: false, error: { code, status, retryAt: Date.now() + 30_000 } },
    });
  });
  return asked;
}

for (const code of ["LOST_ARK_RATE_LIMITED", "CLIENT_RATE_LIMITED"])
  test(`@429 원정대 전투력 기록: ${code}에는 한 번만 묻고 요청이 많다고 말한다 @regression`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    const asked = await answer(page, 429, code);
    await gotoReady(page, characterPath("원정대전투력", "siblings"));
    const power = page.getByRole("region", { name: "원정대 전투력" });
    // The first ask, then well past the time a retry would come (TanStack's first retry delay is about 1 s): the count
    // comes first, so a red names the extra call.
    await expect.poll(() => asked.length).toBeGreaterThan(0);
    await page.waitForTimeout(3000);
    expect(asked, `${code}: 원정대 전투력 기록 요청 수`).toHaveLength(1);
    await expect(power.getByText("요청이 많아 잠시 쉬어 가요.").first()).toBeVisible();
    await expect(power.getByText("전투력 기록을 불러오지 못했어요.")).toHaveCount(0);
  });

test("원정대 전투력 기록: 429가 아닌 실패는 지금처럼 한 번 다시 묻는다 @regression", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  const asked = await answer(page, 502, "UPSTREAM_ERROR");
  await gotoReady(page, characterPath("원정대전투력", "siblings"));
  const power = page.getByRole("region", { name: "원정대 전투력" });
  await expect(power.getByText("전투력 기록을 불러오지 못했어요.")).toBeVisible({ timeout: 10_000 });
  expect(asked, "502: 원정대 전투력 기록 요청 수").toHaveLength(2);
});
