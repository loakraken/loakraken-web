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

// A gem-swap row (api #1267) is the core's own point row priced by a swap: no change, so a row of its own, never under
// another core. Its target is its own core's name (the api's target) and its change cell the point it reaches, so with 4
// cores a user can tell which core each swap is for (PM 총괄 12-02).
test("코어 4개에 젬 교체 줄이 하나씩: 교체 줄마다 제 코어 이름과 목표 포인트, 다른 코어 아래에 묶이지 않음 @regression", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(`${characterPath("스펙업코어넷교체", "specup")}&sort=EFFICIENCY`);
  const table = page.getByRole("table", { name: /스펙업 후보/ });
  for (const [i, name] of CORES.entries()) {
    const swap = table.locator("tbody tr").filter({ hasText: `${i + 1}번 젬을 영웅 젬으로 바꿀 때` });
    await expect(swap).toHaveCount(1);
    await expect(swap).not.toHaveAttribute("data-sub", /.*/);
    await expect(swap.getByRole("button", { name, exact: true })).toBeVisible();
    await expect(swap.locator('[data-cell="change"]')).toHaveText("유물 16P → 유물 19P");
    // The core's other three points stay one target of their own.
    const head = table.locator("tbody tr:not([data-sub])").filter({ has: page.getByRole("button", { name, exact: true }) }).filter({ hasText: "자세히 · 다른 단계 2개" });
    await expect(head).toHaveCount(1);
  }
});
