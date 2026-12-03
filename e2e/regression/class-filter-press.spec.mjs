// 회귀(성능 점검 12-02, PM 총괄 P3-4): 직업 통계 조건 단추를 누르면 그 단추가 바로 눌린 모양이 되고, 주소는 제자리에 쓰며
// (서버에 페이지를 다시 그리게 하지 않음: RSC 요청 0), 새 조건의 답이 오면 안내가 그 조건을 말한다.
import { test, expect, gotoReady } from "../support/fixtures.mjs";

const BLADE = `/stats/classes/${encodeURIComponent("블레이드")}`;

test("직업 통계: '7일'을 누르면 단추는 바로, 주소는 제자리에(RSC 요청 없음), 안내는 7일 @regression", async ({ page }) => {
  await gotoReady(page, BLADE);
  const rsc = [];
  // This page's own server render only (a link prefetch elsewhere, e.g. '직업 통계' → /stats, is not the press).
  page.on("request", (r) => {
    const url = new URL(r.url());
    if ((r.headers()["rsc"] || url.searchParams.has("_rsc")) && url.pathname.startsWith("/stats/classes/")) rsc.push(r.url());
  });
  const days = page.getByRole("group", { name: "최근 확인" });
  await days.getByRole("button", { name: "7일", exact: true }).click();
  await expect(days.getByRole("button", { name: "7일", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(days.getByRole("button", { name: "30일", exact: true })).toHaveAttribute("aria-pressed", "false");
  await expect(page).toHaveURL(/activeDays=7/);
  await expect(page.getByText(/· 최근 7일 ·/)).toBeVisible();
  // Back to 30 days: the same, in place (the default leaves the address).
  await days.getByRole("button", { name: "30일", exact: true }).click();
  await expect(page).not.toHaveURL(/activeDays=7/);
  await expect(page.getByText(/· 최근 30일 ·/)).toBeVisible();
  await page.waitForLoadState("networkidle");
  expect(rsc, "조건을 누를 때 서버가 페이지를 다시 그림").toEqual([]);
});
