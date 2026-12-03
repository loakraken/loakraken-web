// 스위치가 꺼진 서버(EMBLEM_STATS 없음, Wave C #19 fail-closed): 통계에 '휘장' 탭이 없고 예전 ?tab=emblems 주소는 직업
// 순위로 열리며, 웹 경로는 404(백엔드에 묻지 않음).
import { test, expect } from "@playwright/test";

test("휘장이 꺼지면 탭이 없고 ?tab=emblems는 직업 순위로, 경로는 404", async ({ page, request }) => {
  await page.goto("/stats?tab=emblems");
  await expect(page.getByRole("tab", { name: "직업 순위", selected: true })).toBeVisible();
  await expect(page.getByRole("tab", { name: "휘장" })).toHaveCount(0);
  const response = await request.get("/api/emblems/equipped");
  expect(response.status()).toBe(404);
});
