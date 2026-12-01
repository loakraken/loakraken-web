// 보통 날(WEB_REMOVED_KINDS 비어 있음, 이 서버)의 추천 순서 첫 줄과 범위 안내는 지금 문장 그대로(F2, PM 총괄 12-02 (a)).
// 2부 날의 문장은 armor-off/path-lead-removed.spec, 이름 읽기(모르는 이름 · 소문자)는 단위 판이 본다.
import { test, expect, characterPath } from "../support/fixtures.mjs";

const answer = (page) => page.getByRole("region", { name: "추천 순서", exact: true });

test("보통 날: 첫 줄 '보석·재련·상급 재련·품질·각인·완갑·어빌리티 스톤 단계를 다뤄요.' · 범위 안내 '깨달음 카르마 · 장신구 연마 …' 그대로 @regression", async ({ page }) => {
  await page.goto(characterPath("스펙순서", "specup"));
  const region = answer(page);
  await expect(region.getByRole("table")).toHaveAccessibleName("추천 순서, 효율 우선 기준");
  await expect(region.getByText("보석·재련·상급 재련·품질·각인·완갑·어빌리티 스톤 단계를 다뤄요.", { exact: true })).toBeVisible();
  await expect(region.getByText("깨달음 카르마 · 장신구 연마 단계는 아직 추천 순서에 넣지 않아요.", { exact: true })).toBeVisible();
});
