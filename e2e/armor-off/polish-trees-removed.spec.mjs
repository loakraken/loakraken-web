// 2부 날(WEB_REMOVED_KINDS POLISH · EQUIPMENT_QUALITY · EVOLUTION · LEAP). 장신구 매물 검색에는 연마 효과 조건 · 매물의 연마
// 줄 · 상세의 연마 효과 · 소개 글과 설명의 '연마 효과'가 없고, 품질 최소와 설명의 '품질'도 없다. 안내는 '힘민지 범위는 부위별
// 최솟값~최댓값 중 위치예요.' 예전 링크의 ?polish= · ?quality=는 버리며 요청에도 그 조건이 가지 않는다. 깨달음 · 힘민지 조건은
// 그대로. 직업 통계의 깨달음 항목 설명은 남은 트리만 부른다('깨달음 포인트 값별 인원'). 흔들림 없음(320 · 1280).
import { test, expect } from "@playwright/test";
import { shiftsSince, watchShifts } from "../support/shifts.mjs";

const steady = async (page) => {
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(400);
  const { all, moved } = await shiftsSince(page, 0);
  expect(all, `흔들림 (${moved})`).toBe(0);
};

for (const width of [320, 1280]) {
  test(`${width}: 장신구 매물 검색에 연마 효과가 없고, 예전 ?polish=는 버린다`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await watchShifts(page);
    const asked = [];
    page.on("request", (r) => r.url().includes("/accessory-search") && r.method() === "POST" && asked.push(r.postData() ?? ""));
    // A link saved before 2부, with a polish pick and a 품질 최소.
    await page.goto("/market/accessories/search?slot=NECKLACE&polish=ENEMY_DAMAGE:HIGH&quality=90");
    await expect(page.getByRole("heading", { level: 1, name: "장신구 매물 검색" })).toBeVisible();
    await expect(page.getByRole("group", { name: "연마 효과" })).toHaveCount(0);
    await expect(page.getByRole("combobox", { name: "적에게 주는 피해 증가" })).toHaveCount(0);
    await expect(page.getByText("깨달음·힘민지 범위로 T4 장신구 매물을 찾아요.", { exact: true })).toBeVisible();
    // EQUIPMENT_QUALITY too (PM 총괄 12-02): no 품질 최소, and the description names neither.
    await expect(page.locator('meta[name="description"]')).toHaveAttribute(
      "content",
      "깨달음·힘민지 범위 조건으로 4티어 장신구(악세) 경매 매물을 즉시 구매가 순으로 찾아요.",
    );
    // The title drops 연마 효과 too (PM 총괄 walk-2 F1), in the tab and the share card.
    await expect(page).toHaveTitle("로아 장신구 경매장 검색 (깨달음) | LOAKraken");
    await expect(page.locator('meta[property="og:title"]')).toHaveAttribute("content", "로아 장신구 경매장 검색 (깨달음) | LOAKraken");
    await expect(page.getByRole("combobox", { name: "품질 최소" })).toHaveCount(0);
    // No empty third track where 품질 최소 was: two at 1280, one at 320 (PM 총괄 P3).
    // The grid that holds 깨달음 최소 and 힘민지 범위 최소 (found by what it holds, not by a hook of this change).
    const tracks = await page.getByRole("combobox", { name: "깨달음 최소" }).evaluate((el) => {
      let grid = el.parentElement;
      while (grid && !grid.textContent.includes("힘민지 범위 최소")) grid = grid.parentElement;
      return getComputedStyle(grid).gridTemplateColumns.split(" ").length;
    });
    expect.soft(tracks, "조건 칸 줄 수").toBe(width === 1280 ? 2 : 1);
    await expect(
      page.getByText("즉시 구매가가 낮은 순서로 보여 드려요. 힘민지 범위는 부위별 최솟값~최댓값 중 위치예요.", { exact: true }),
    ).toBeVisible();
    // The rest of the conditions stay.
    for (const name of ["깨달음 최소", "힘민지 범위 최소"]) await expect(page.getByRole("combobox", { name })).toBeVisible();
    await expect.poll(() => new URL(page.url()).searchParams.get("polish")).toBeNull();
    await expect.poll(() => new URL(page.url()).searchParams.get("quality")).toBeNull();
    await steady(page);

    await page.getByRole("button", { name: "검색", exact: true }).click();
    const results = page.getByRole("region", { name: "매물", exact: true });
    const rows = results.getByRole("listitem").filter({ hasText: "테스트 장신구" });
    await expect(rows.first()).toBeVisible();
    // No polish condition went out, and no listing shows its 연마 lines (the answer may still carry them).
    expect(asked).toHaveLength(1);
    expect(JSON.parse(asked[0]).polish).toEqual([]);
    expect(JSON.parse(asked[0]).minQuality).toBeNull();
    await expect(results.getByRole("list", { name: "연마 효과" })).toHaveCount(0);
    // No '품질 —' fact on a listing (PM 총괄 P3); the other facts stay.
    await expect(rows.first().locator("dt").filter({ hasText: /^품질$/ })).toHaveCount(0);
    await expect(rows.first().locator("dt").filter({ hasText: /^깨달음$/ })).toHaveCount(1);
    const open = rows.first().locator("strong").getByRole("button");
    await open.click();
    const detail = page.locator(`#${await open.getAttribute("aria-controls")}`);
    await expect(detail).toBeVisible();
    await expect(detail).not.toContainText("연마 효과");
    await expect(detail).not.toContainText("품질");
  });

  test(`${width}: 직업 통계의 깨달음 항목 설명은 남은 트리만 부른다`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await watchShifts(page);
    await page.goto(`/stats/classes/${encodeURIComponent("블레이드")}`);
    await expect(page.getByText("아크 패시브 깨달음", { exact: true })).toBeVisible();
    await expect(page.getByText("깨달음 포인트 값별 인원", { exact: true })).toBeVisible();
    await expect(page.getByText(/진화·|·도약/)).toHaveCount(0);
    await steady(page);
  });
}
