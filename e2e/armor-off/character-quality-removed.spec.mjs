// 2부 날 캐릭터 화면의 품질(WEB_REMOVED_KINDS EQUIPMENT_QUALITY, 시뮬레이터 · 멀티서치와 같은 값): 이 서버는 그 이름을 넣어 둔다.
// 장비 줄의 품질 배지, 열 머리의 평균 품질, 아이템 툴팁의 품질 막대가 없고, 다른 배지(아이템 레벨)와 툴팁 내용은 그대로,
// 흔들림 없음(320 · 1280). 비어 있을 때(본 서버)는 지금과 같다(본 서버의 장비 검사들).
import { test, expect, characterPath, gotoReady } from "../support/fixtures.mjs";
import { shiftsSince, watchShifts } from "../support/shifts.mjs";

for (const width of [320, 1280])
  test(`${width}: 캐릭터 장비에 품질 배지 · 평균 품질 · 툴팁 품질 막대가 없다, 흔들림 없음`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await watchShifts(page);
    // Gear with quality 90 / 95 on the main server (tests/mock/gear.mjs withSimulatorGear).
    await gotoReady(page, characterPath("전투력계산"));
    const panel = page.getByRole("region", { name: "장비", exact: true });
    const necklace = panel.getByRole("listitem").filter({ has: page.locator("strong", { hasText: /^목걸이/ }) }).first();
    await expect(necklace).toBeVisible();
    await expect(panel.getByLabel(/^품질 \d+$/)).toHaveCount(0);
    await expect(panel.getByText(/^품질/)).toHaveCount(0);
    // The other badge stays.
    await expect(panel.getByLabel(/^아이템 레벨 \d+/).first()).toBeVisible();
    await page.waitForTimeout(500);
    const { all, moved } = await shiftsSince(page, 0);
    expect(all, `흔들림 (${moved})`).toBe(0);
    // The item card: its other lines stay (the necklace's ark passive point), no quality bar.
    await necklace.getByRole("button").first().click();
    await expect(page.getByText("깨달음 +13")).toBeVisible();
    await expect(page.locator('[data-slot="item-quality"]')).toHaveCount(0);
  });
