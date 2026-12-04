// 2부 날의 표(WEB_REMOVED_KINDS EVOLUTION · LEAP · EQUIPMENT_QUALITY · ESTHER_WEAPON · CARD): 랭킹의 아크 패시브 칸은 깨달음만이고
// 에스더 무기 칸이 없으며, 직업 통계에는 진화 · 도약 · 카드 세트 항목(과 예전 링크의 그 고정)이 없고, 멀티서치에는 장비 품질 칸 · 카드 줄 · 그 정렬이 없다. 깨달음은 늘 남고, 다른 칸은 그대로, 흔들림 없음(320 · 1280).
import { test, expect } from "@playwright/test";
import { shiftsSince, watchShifts } from "../support/shifts.mjs";

const PNG_1X1 = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=";

const steady = async (page) => {
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(400);
  const { all, moved } = await shiftsSince(page, 0);
  expect(all, `흔들림 (${moved})`).toBe(0);
};

for (const width of [320, 1280]) {
  test(`${width}: 랭킹의 아크 패시브 칸은 깨달음만(폭은 그대로), 에스더 무기 칸은 없음`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await watchShifts(page);
    // The podium's official portraits load (a 1x1 image), so a slow or failed outside image (its fallback box is
    // narrower at 320) does not count as this page's shift: the podium is not what this leg checks.
    await page.route("https://cdn-lostark.game.onstove.com/**", (route) =>
      route.fulfill({ contentType: "image/png", body: Buffer.from(PNG_1X1, "base64") }),
    );
    // The first row with all three trees known, as before 2부 (the backend may still send them).
    await page.route(
      (url) => url.pathname === "/api/rankings",
      async (route) => {
        const response = await route.fetch();
        const json = await response.json();
        json.envelope.data.rows[0].arkPassivePoints = { evolution: 140, enlightenment: 101, leap: 70 };
        await route.fulfill({ response, json });
      },
    );
    await page.goto("/rankings");
    const table = page.locator("main table").first();
    const heads = table.locator("thead th");
    await expect(heads.nth(7)).toHaveText("깨달음");
    // ESTHER_WEAPON: the 에스더 무기 column (header, cells, its width) is gone; 직업 각인 and 상위 stay beside it.
    await expect(heads).toHaveCount(10);
    await expect(table.locator("col")).toHaveCount(10);
    await expect(table.locator("tbody tr").first().locator("th, td")).toHaveCount(10);
    await expect(table.getByRole("columnheader", { name: "에스더 무기" })).toHaveCount(0);
    await expect(heads.nth(8)).toHaveText("직업 각인");
    await expect(heads.nth(9)).toHaveText("상위");
    // The cell: 깨달음's number alone, and its label names 깨달음 alone.
    const ark = table.locator("tbody tr").first().locator("td").nth(6);
    await expect(ark).toHaveText("101");
    await expect(ark).toHaveAttribute("aria-label", "깨달음 101");
    await expect(ark.locator("span[title]")).toHaveAttribute("title", "깨달음 101");
    await steady(page);
  });

  test(`${width}: 직업 통계에 진화 · 도약 · 카드 세트 항목이 없고 깨달음은 있다`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await watchShifts(page);
    // An old shared link with a 진화 fix: the fix goes with the section (no '진화 140' chip).
    // CARD too: an old link's 카드 세트 fix goes with its section.
    await page.goto(`/stats/classes/${encodeURIComponent("블레이드")}?fixEvolution=140&fixCardSet=${encodeURIComponent("세상을 구하는 빛")}`);
    await expect(page.getByRole("heading", { level: 1, name: "블레이드" })).toBeVisible();
    await expect(page.getByText(/진화 140/)).toHaveCount(0);
    await expect(page.getByText("아크 패시브 깨달음", { exact: true })).toBeVisible();
    await expect(page.getByText("아크 패시브 진화", { exact: true })).toHaveCount(0);
    await expect(page.getByText("아크 패시브 도약", { exact: true })).toHaveCount(0);
    await expect(page.getByText("카드 세트", { exact: true })).toHaveCount(0);
    await expect(page.getByText(/세상을 구하는 빛/)).toHaveCount(0);
    await steady(page);
  });

  test(`${width}: 대세 빌드 비교(?character=)에도 진화 · 도약 · 카드 세트 줄이 없고 깨달음 줄은 있다`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await watchShifts(page);
    await page.goto(
      `/stats/classes/${encodeURIComponent("블레이드")}?classEngraving=${encodeURIComponent("잔재된 기운")}&character=${encodeURIComponent("대세블레이드")}`,
    );
    const compare = page.getByRole("region", { name: "대세블레이드의 세팅과 대세" });
    const titles = compare.getByRole("heading", { level: 3 });
    await expect(titles.filter({ hasText: /^아크 패시브 깨달음$/ })).toHaveCount(1);
    await expect(titles.filter({ hasText: /^아크 패시브 (진화|도약)$/ })).toHaveCount(0);
    await expect(titles.filter({ hasText: /^카드 세트$/ })).toHaveCount(0);
    // The rest of the comparison stays.
    await expect(titles.filter({ hasText: /^각인 조합$/ })).toHaveCount(1);
    await steady(page);
  });

  test(`${width}: 멀티서치에 장비 품질 칸 · 카드 줄이 없고, 예전 ?sort=quality는 정렬하지 않는다`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await watchShifts(page);
    await page.goto("/multi-search?names=비교1,비교2,비교3&sort=quality");
    const region = page.getByRole("region", { name: width === 320 ? "캐릭터 비교 카드" : "캐릭터 비교 표" });
    await expect(region).toContainText("1,717.5");
    await expect(page.getByText("장비 품질", { exact: true })).toHaveCount(0);
    if (width === 1280) {
      const table = region.locator("table");
      await expect(table.locator("col")).toHaveCount(8);
      await expect(table.locator("thead th")).toHaveCount(8);
      await expect(table.locator("tbody tr").first().locator("th, td")).toHaveCount(8);
      // No column is sorted: the old address orders nothing.
      await expect(table.locator('thead th[aria-sort$="ending"]')).toHaveCount(0);
      // The rest stays: item level, combat power.
      await expect(table.getByRole("columnheader", { name: "아이템 레벨" })).toBeVisible();
    }
    await steady(page);
  });
}
