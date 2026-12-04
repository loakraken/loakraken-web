// 2부 날(WEB_REMOVED_KINDS, PM-프론트 #2321 P2): api가 아직 보내는, 웹이 뺀 종류의 스펙업 줄은 목록에 그리지 않아
// '적용해 보기'가 프록시가 거절하는 바꾸기를 열지 않는다. 이 서버는 EQUIPMENT_QUALITY를 빼고, 목의 목록에는 무기 품질 줄이
// 그대로 온다(api가 거르기 전의 모양). 다른 줄은 그대로, 처음 그림부터 없으니 흔들림 없음(320 · 1280).
// 재련 · 팔 보호구 · 각인도 같은 규칙(이름별로는 tests/web-removed-kinds-more.test.ts).
import { test, expect, characterPath, expectNoHorizontalOverflow } from "../support/fixtures.mjs";
import { shiftsSince, watchShifts } from "../support/shifts.mjs";

const NAME = "전투력계산";

for (const width of [320, 1280])
  test(`${width}: 뺀 종류(품질)의 스펙업 줄과 그 '적용해 보기'가 없고, 보석 줄은 그대로`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await watchShifts(page);
    await page.goto(`${characterPath(NAME, "specup")}&sort=DELTA`);
    const table = page.getByRole("table", { name: /스펙업 후보/ });
    // The list is drawn: the gem rows (not removed) and their buttons are there.
    await expect(table.getByRole("link", { name: /^테스트 스킬 · 8레벨 겁화 .*시뮬레이터에서 적용해 보기$/ }).first()).toBeVisible();
    await expect(table.locator("tbody tr").filter({ hasText: "품질" })).toHaveCount(0);
    await expect(table.getByRole("link", { name: /품질.*시뮬레이터에서 적용해 보기$/ })).toHaveCount(0);
    await page.waitForTimeout(500);
    const { all, moved } = await shiftsSince(page, 0);
    expect(all, `흔들림 (${moved})`).toBe(0);
    await expectNoHorizontalOverflow(page);
  });
