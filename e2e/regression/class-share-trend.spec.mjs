// 회귀(api #1287, PM 총괄 12-02): 통계 '전체 인구' 직업별의 직업 비율 추이 — 고르기 단추는 위 직업별 목록 순서로 답 전부터 있고, 처음에는 최근 비율(null 아닌 마지막 값)이 큰
// 5개, 8개까지 고르기, 범례(고르기 단추)에 이름과 최근 비율, 기간 칩, 빈 날은 건너뜀. 기록이 하루뿐이면 '이틀 이상 쌓이면'.
// 서버를 고르면(그 서버의 직업별) 그리지 않는다(추이는 전체 서버 값). 칸 높이는 상태마다 같아 아무것도 움직이지 않는다.
import { test, expect, gotoReady, expectNoHorizontalOverflow } from "../support/fixtures.mjs";
import { shiftMark, shiftsSince, watchShifts } from "../support/shifts.mjs";

const panel = (page) => page.getByRole("tabpanel");
const trend = (page) => page.getByRole("region", { name: "직업 비율 추이" });
const picker = (page) => trend(page).getByRole("list", { name: /그릴 직업/ }).getByRole("button");

async function openClasses(page) {
  await gotoReady(page, "/stats?tab=population");
  await panel(page).getByRole("group", { name: "전체 인구 보기" }).getByRole("button", { name: "직업별" }).click();
}

for (const width of [320, 1280])
  test(`${width}: 처음 5개(최근 비율 순), 8개까지, 기간 칩, 흔들림 0 @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    // The trend's own answer, held: nothing moves when it lands (the tab's load before it is not this test's).
    let release;
    const held = new Promise((r) => (release = r));
    await page.route("**/api/stats/class-share-trend*", async (route) => {
      await held;
      await route.continue();
    });
    await watchShifts(page);
    const asked = page.waitForRequest((r) => r.url().includes("/api/stats/class-share-trend"));
    await openClasses(page);
    await expect(trend(page).getByText("직업 비율 추이를 불러오고 있어요.")).toBeVisible();
    await asked;
    await page.waitForTimeout(600);
    const mark = await shiftMark(page);
    release();
    await expect(trend(page).getByRole("img", { name: /직업 비율 추이/ })).toBeVisible();
    await page.waitForTimeout(600);
    const landed = await shiftsSince(page, mark);
    expect(landed.all, `답이 와서 흔들림 (${landed.moved})`).toBe(0);
    const pressed = picker(page).and(page.locator('[aria-pressed="true"]'));
    await expect(pressed).toHaveCount(5);
    // The 5 largest latest shares in the mock's order.
    for (const name of ["바드", "블래스터", "소울이터", "기상술사", "슬레이어"])
      await expect(picker(page).filter({ hasText: name })).toHaveAttribute("aria-pressed", "true");
    // A colour follows its class: unpicking one never repaints the others, and picking it again takes its slot back.
    const blaster = picker(page).filter({ hasText: "블래스터" });
    const blasterColour = await blaster.getAttribute("style");
    const bard = picker(page).filter({ hasText: "바드" });
    const bardColour = await bard.getAttribute("style");
    await bard.click();
    await expect(bard).toHaveAttribute("aria-pressed", "false");
    await expect(blaster).toHaveAttribute("style", blasterColour);
    await bard.click();
    await expect(bard).toHaveAttribute("style", bardColour);
    await expect(pressed).toHaveCount(5);
    // Up to 8: three more, then the rest cannot be pressed and say why.
    for (const name of ["도화가", "버서커", "홀리나이트"]) await picker(page).filter({ hasText: name }).click();
    await expect(pressed).toHaveCount(8);
    const ninth = picker(page).filter({ hasText: "환수사" });
    await expect(ninth).toHaveAttribute("aria-disabled", "true");
    await ninth.click({ force: true });
    await expect(pressed).toHaveCount(8);
    // The chart names its classes (not colour alone); the 8th, grey slot is also dashed.
    await expect(trend(page).getByRole("img", { name: /홀리나이트/ })).toBeVisible();
    await expect(trend(page).locator("path[data-dashed]")).toHaveCount(1);
    // A day chip asks for its own answer; until it lands the last chart stays, dimmed and busy, and nothing moves.
    let releaseWeek;
    const heldWeek = new Promise((r) => (releaseWeek = r));
    await page.route(/\/api\/stats\/class-share-trend\?days=7(&|$)/, async (route) => {
      await heldWeek;
      await route.continue();
    });
    const askedWeek = page.waitForRequest((r) => r.url().includes("/api/stats/class-share-trend?days=7"));
    const chipMark = await shiftMark(page);
    await trend(page).getByRole("group", { name: "기간" }).getByRole("button", { name: "7일" }).click();
    await askedWeek;
    await expect(trend(page).getByRole("group", { name: "기간" }).getByRole("button", { name: "7일" })).toHaveAttribute("aria-pressed", "true");
    const busy = trend(page).locator('[aria-busy="true"]');
    await expect(busy).toHaveCount(1);
    await expect(busy.getByRole("img", { name: /직업 비율 추이/ })).toBeVisible();
    releaseWeek();
    await expect(busy).toHaveCount(0);
    await expect(trend(page).getByRole("img", { name: /직업 비율 추이/ })).toBeVisible();
    await page.waitForTimeout(600);
    const chipShifts = await shiftsSince(page, chipMark);
    expect(chipShifts.all, `기간 칩으로 흔들림 (${chipShifts.moved})`).toBe(0);
    if (width === 320) await expectNoHorizontalOverflow(page);
  });

test("기록이 하루뿐이면 '이틀 이상 쌓이면 보여 드려요', 고르기 없음 @regression", async ({ page }) => {
  await page.route("**/api/stats/class-share-trend*", (route) =>
    route.fulfill({
      json: {
        ok: true,
        envelope: {
          code: "STATS_CLASS_SHARE_TREND_SUCCESS",
          message: "",
          data: { days: 30, dates: [{ date: "2026-12-02", population: 10, classes: [{ className: "바드", characters: 10, dealers: null, supports: null, share: 100 }] }] },
        },
      },
    }),
  );
  await openClasses(page);
  await expect(trend(page)).toContainText("기록이 이틀 이상 쌓이면 보여 드려요.");
  await expect(trend(page).getByRole("list", { name: /그릴 직업/ })).toHaveCount(0);
});

test("api에 추이 경로가 아직 없으면(404) 차트를 빼고 오류를 보이지 않는다 @regression", async ({ page }) => {
  await page.route("**/api/stats/class-share-trend*", (route) =>
    route.fulfill({ status: 404, json: { ok: false, error: { code: "NOT_FOUND", status: 404 } } }),
  );
  const answered = page.waitForResponse((r) => r.url().includes("/api/stats/class-share-trend"));
  await openClasses(page);
  await answered;
  await expect(panel(page).getByText("바드").first()).toBeVisible();
  await expect(trend(page)).toHaveCount(0);
  await expect(page.getByText("직업 비율 추이를 불러오지 못했어요.")).toHaveCount(0);
});

test("서버를 고른 직업별에는 추이를 그리지 않는다(전체 서버 값) @regression", async ({ page }) => {
  await gotoReady(page, `/stats?tab=population&server=${encodeURIComponent("루페온")}`);
  await panel(page).getByRole("group", { name: "전체 인구 보기" }).getByRole("button", { name: "직업별" }).click();
  await expect(panel(page).getByText("바드").first()).toBeVisible();
  await expect(trend(page)).toHaveCount(0);
});
