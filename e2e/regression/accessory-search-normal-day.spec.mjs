// 보통 날(WEB_REMOVED_KINDS 비어 있음): 장신구 매물 검색의 글과 조건은 2부 날 처리 전과 똑같다 — 소개 글 · 설명 · 안내의
// 연마 · 품질 문구, 연마 효과 · 품질 최소 칸(320). 2부 날 모습은 armor-off/polish-trees-removed.spec.
import { test, expect, gotoReady } from "../support/fixtures.mjs";

test("320 보통 날: 연마 효과 · 품질 최소 칸과 그 글이 그대로 @regression", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 900 });
  await gotoReady(page, "/market/accessories/search");
  await expect(page.getByText("연마 효과·깨달음·힘민지 범위로 T4 장신구 매물을 찾아요.", { exact: true })).toBeVisible();
  await expect(page.locator('meta[name="description"]')).toHaveAttribute(
    "content",
    "연마 효과·깨달음·힘민지 범위·품질 조건으로 4티어 장신구(악세) 경매 매물을 즉시 구매가 순으로 찾아요.",
  );
  // The approved title (Wave C #11); 2부 day drops 연마 효과 (armor-off/polish-trees-removed).
  await expect(page).toHaveTitle("로아 장신구 경매장 검색 (연마 효과·깨달음) | LOAKraken");
  await expect(
    page.getByText("즉시 구매가가 낮은 순서로 보여 드려요. 힘민지 범위는 부위와 연마 단계별 최솟값~최댓값 중 위치예요.", { exact: true }),
  ).toBeVisible();
  await expect(page.getByRole("group", { name: "연마 효과" })).toBeVisible();
  for (const name of ["깨달음 최소", "힘민지 범위 최소", "품질 최소"]) await expect(page.getByRole("combobox", { name })).toBeVisible();
});
