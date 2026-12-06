// 스위치가 꺼진 서버(RANK_HISTORY 없음, api #1307 fail-closed): 캐릭터 통계 탭에 순위 기록이 없고(요청도 없음), 웹 경로는
// 404(백엔드에 묻지 않음). 기록 그래프와 칭호 기록은 그대로.
import { test, expect } from "@playwright/test";

test("순위 기록이 꺼지면 통계 탭에 없고 요청도 없으며 경로는 404", async ({ page, request }) => {
  const asked = [];
  page.on("request", (r) => r.url().includes("/api/characters/rank-history") && asked.push(r.url()));
  await page.goto(`/character/${encodeURIComponent("상세")}?tab=stats`);
  await expect(page.getByRole("region", { name: "칭호 기록", exact: true })).toBeVisible();
  await expect(page.getByRole("region", { name: "전투력", exact: true }).locator("svg").first()).toBeVisible();
  await expect(page.getByRole("radiogroup", { name: "순위 기준" })).toHaveCount(0);
  await expect(page.getByRole("region", { name: "전체 순위", exact: true })).toHaveCount(0);
  expect(asked).toEqual([]);
  const response = await request.get(
    `/api/characters/rank-history?${new URLSearchParams({ characterName: "상세", serverName: "아만" })}`,
  );
  expect(response.status()).toBe(404);
});
