// 스펙업 목록의 코어 묶기(F1 12-02, PM 총괄): 코어 줄은 slot · index · name이 null이고 slotIndex로만 구분된다(api #1259).
// 코어마다 한 대상이고 그 코어의 다른 포인트만 '자세히 · 다른 단계'에 들어간다 — 전에는 코어 4개의 16줄이 한 대상
// ('다른 단계 15개')으로 묶여 다른 코어 3개가 보이지 않았다. 목 '스펙업코어넷': 코어 4개 × 4포인트(비용 미확인).
import { test, expect, characterPath, expectNoHorizontalOverflow } from "../support/fixtures.mjs";

const CORES = ["질서의 해 코어 : 넷", "질서의 달 코어 : 넷", "혼돈의 해 코어 : 넷", "혼돈의 달 코어 : 넷"];

for (const width of [320, 1280])
  test(`${width}: 코어 4개 × 4포인트 → 대상 4개, 저마다 '자세히 · 다른 단계 3개' @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`${characterPath("스펙업코어넷", "specup")}&sort=EFFICIENCY`);
    const table = page.getByRole("table", { name: /스펙업 후보/ });
    const coreRows = table.locator("tbody tr").filter({ has: table.locator('[data-cell="kind"]', { hasText: "아크 그리드" }) });
    await expect(coreRows).toHaveCount(16);
    // The target rows: one a core, in the api's order, each opening its own 3 other points.
    const heads = coreRows.and(table.locator("tbody tr:not([data-sub])"));
    await expect(heads).toHaveCount(4);
    for (const [i, name] of CORES.entries()) {
      await expect(heads.nth(i).getByRole("button", { name, exact: true })).toBeVisible();
      await expect(heads.nth(i).getByRole("button", { name: "자세히 · 다른 단계 3개" })).toBeVisible();
    }
    // Opening one core shows only its own points.
    await heads.nth(1).getByRole("button", { name: "자세히 · 다른 단계 3개" }).click();
    const open = table.locator("tbody tr[data-sub]:not([data-collapsed])");
    await expect(open).toHaveCount(3);
    await expect(open.locator('[data-cell="change"]')).toHaveText(["유물 16P → 유물 18P", "유물 16P → 유물 19P", "유물 16P → 유물 20P"]);
    if (width === 320) await expectNoHorizontalOverflow(page);
  });
