// 2부 날의 추천 순서 첫 줄과 범위 안내(F2, PM 총괄 12-02): 업데이트가 없앤 종류를 부르지 않는다. 이 서버의
// WEB_REMOVED_KINDS(EQUIPMENT_QUALITY · POLISH …)에서 첫 줄은 품질을 빼고, 범위 안내는 장신구 연마를 부르지 않는다.
// 다섯 이름을 모두 뺀 날은 단위 판(tests/spec-up-path-lead.test.ts)이 본다. 흔들림 없음(320 · 1280).
import { test, expect, characterPath } from "../support/fixtures.mjs";
import { shiftsSince, watchShifts } from "../support/shifts.mjs";

const answer = (page) => page.getByRole("region", { name: "추천 순서", exact: true });

for (const width of [320, 1280])
  test(`${width}: 2부 날 추천 순서 첫 줄은 '품질' 없이, 범위 안내는 '장신구 연마' 없이, 흔들림 없음`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await watchShifts(page);
    await page.goto(characterPath("스펙순서", "specup"));
    const region = answer(page);
    await expect(region.getByRole("table")).toHaveAccessibleName("추천 순서, 효율 우선 기준");
    await expect(region.getByText("보석·재련·상급 재련·각인·완갑·어빌리티 스톤 단계를 다뤄요.", { exact: true })).toBeVisible();
    await expect(region).not.toContainText("품질·각인");
    await expect(region.getByText("깨달음 카르마 단계는 아직 추천 순서에 넣지 않아요.", { exact: true })).toBeVisible();
    await expect(region).not.toContainText("장신구 연마");
    await page.waitForTimeout(500);
    const { all, moved } = await shiftsSince(page, 0);
    expect(all, `흔들림 (${moved})`).toBe(0);
  });
