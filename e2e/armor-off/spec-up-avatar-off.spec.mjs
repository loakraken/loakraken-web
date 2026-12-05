// 스위치가 꺼진 서버(SPEC_UP_AVATAR_GRADE 없음, api #1313 fail-closed): api가 아바타 등급 줄을 보내도 스펙업 목록에 없다(보내지
// 않은 것처럼). 다른 줄은 그대로.
import { test, expect } from "@playwright/test";

test("아바타 등급 스위치가 꺼지면 스펙업 목록에 아바타 줄이 없다", async ({ page }) => {
  await page.goto(`/character/${encodeURIComponent("아바타등급")}?tab=specup&sort=EFFICIENCY`);
  const table = page.getByRole("table", { name: /스펙업 후보/ });
  await expect(table.locator("tbody tr").first()).toBeVisible();
  await expect(table.getByText(/무기 아바타|하의 아바타/)).toHaveCount(0);
  await expect(page.getByText("아바타는 부위와 모양마다 값이 달라 비용을 셈하지 않았어요.")).toHaveCount(0);
  // The left-out rows are not a reorder (PM-프론트 #2314 P2): no '시세 갱신 전 순서' line, in the caption or above the table.
  await expect(page.getByText(/시세 갱신 전 순서/)).toHaveCount(0);
  await expect(table).not.toHaveAccessibleName(/시세 갱신 전 순서/);
});
