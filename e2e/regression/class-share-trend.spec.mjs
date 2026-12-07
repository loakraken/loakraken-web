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
    // The chart names its classes (not colour alone). A line wears its class's 직업군 colour (the legend above means
    // the same), and classes of one group differ by dash: 슬레이어 · 버서커 · 홀리나이트 are all 전사.
    await expect(trend(page).getByRole("img", { name: /홀리나이트/ })).toBeVisible();
    await expect(picker(page).filter({ hasText: "바드" })).toHaveAttribute("style", /--group-mage\b/);
    await expect(picker(page).filter({ hasText: "버서커" })).toHaveAttribute("style", /--group-warrior\b/);
    const looks =await trend(page).evaluate((root) => {
      const ink = (token) => {
        const probe = document.createElement("i");
        probe.style.color = `var(${token})`;
        root.append(probe);
        const value = getComputedStyle(probe).color;
        probe.remove();
        return value;
      };
      const of = (name) => {
        const path = root.querySelector(`path[data-class="${name}"]`);
        return { stroke: getComputedStyle(path).stroke, dash: path.getAttribute("stroke-dasharray") ?? "" };
      };
      return { mage: ink("--group-mage"), warrior: ink("--group-warrior"), bard: of("바드"), w: ["슬레이어", "버서커", "홀리나이트"].map(of) };
    });
    expect(looks.bard.stroke, "바드는 마법사 색").toBe(looks.mage);
    for (const w of looks.w) expect(w.stroke, "전사 색").toBe(looks.warrior);
    expect(new Set(looks.w.map((w) => w.dash)).size, "같은 직업군은 점선 모양이 다름").toBe(3);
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

// Every line unpicked: a plain note in the same box (no error, nothing moves), and picking again draws (PM-프론트 #2304
// delta P2: an empty chart read a first date that was not there and threw).
for (const width of [320, 1280])
  test(`${width}: 다 빼면 같은 칸에 '골라 주세요', 오류 없이 다시 고를 수 있고 흔들림 0 @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await watchShifts(page);
    await openClasses(page);
    await expect(trend(page).getByRole("img", { name: /직업 비율 추이/ })).toBeVisible();
    const pressed = picker(page).and(page.locator('[aria-pressed="true"]'));
    await expect(pressed).toHaveCount(5);
    await trend(page).evaluate((el) => el.scrollIntoView({ block: "start" }));
    await page.waitForTimeout(600);
    const mark = await shiftMark(page);
    for (const name of ["바드", "블래스터", "소울이터", "기상술사", "슬레이어"]) await picker(page).filter({ hasText: name }).click();
    await expect(pressed).toHaveCount(0);
    await expect(trend(page)).toContainText("아래에서 그릴 직업을 골라 주세요.");
    await expect(trend(page).getByRole("img", { name: /직업 비율 추이/ })).toHaveCount(0);
    await page.waitForTimeout(600);
    const emptied = await shiftsSince(page, mark);
    expect(emptied.all, `다 빼서 흔들림 (${emptied.moved})`).toBe(0);
    await picker(page).filter({ hasText: "버서커" }).click();
    await expect(trend(page).getByRole("img", { name: /버서커/ })).toBeVisible();
    await expect(page.getByText(/불러오지 못했어요|문제가 생겼어요/)).toHaveCount(0);
    if (width === 320) await expectNoHorizontalOverflow(page);
  });

const oneDay = {
  ok: true,
  envelope: {
    code: "STATS_CLASS_SHARE_TREND_SUCCESS",
    message: "",
    data: { era: 1, days: 30, dates: [{ date: "2026-12-02", population: 10, classes: [{ className: "바드", characters: 10, dealers: null, supports: null, share: 100 }] }] },
  },
};

// Answers with nothing to draw: the section, its box and the picker stay ('—', nothing to pick). They were there
// before the answer, so leaving would move the page under them (PM-프론트 #2304: P3-3 for one day; the 404 of an api
// without the path yet, the web out first, is a plain note, never an error or a retry).
const empties = [
  { name: "기록이 하루뿐이면 '이틀 이상 쌓이면 보여 드려요'", answer: { json: oneDay }, note: "기록이 이틀 이상 쌓이면 보여 드려요." },
  {
    name: "api에 추이 경로가 아직 없으면(404) 오류 없이 '곧 볼 수 있어요'",
    answer: { status: 404, json: { ok: false, error: { code: "RESOURCE_NOT_FOUND", status: 404 } } },
    note: "직업 비율 추이는 곧 볼 수 있어요.",
  },
];
for (const empty of empties)
  for (const width of [320, 1280])
    test(`${width}: ${empty.name}, 영역 · 고르기('—')는 남고 흔들림 0 @regression`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      let release;
      const held = new Promise((r) => (release = r));
      await page.route("**/api/stats/class-share-trend*", async (route) => {
        await held;
        await route.fulfill(empty.answer);
      });
      await watchShifts(page);
      const asked = page.waitForRequest((r) => r.url().includes("/api/stats/class-share-trend"));
      await openClasses(page);
      await expect(trend(page).getByText("직업 비율 추이를 불러오고 있어요.")).toBeVisible();
      await asked;
      // The picker's end and what follows it in view (a move out of view is not counted; at 320 the picker is tall).
      await trend(page)
        .getByRole("list", { name: /그릴 직업/ })
        .evaluate((list) => list.lastElementChild.scrollIntoView({ block: "center" }));
      await page.waitForTimeout(600);
      const mark = await shiftMark(page);
      const answered = page.waitForResponse((r) => r.url().includes("/api/stats/class-share-trend"));
      release();
      await answered;
      await page.waitForTimeout(600);
      const landed = await shiftsSince(page, mark);
      expect(landed.all, `답이 와서 흔들림 (${landed.moved})`).toBe(0);
      await expect(trend(page)).toContainText(empty.note);
      await expect(picker(page).first()).toBeVisible();
      await expect(picker(page).and(page.locator('[aria-pressed="true"]'))).toHaveCount(0);
      await expect(picker(page).filter({ hasText: "바드" })).toHaveAttribute("aria-disabled", "true");
      await expect(picker(page).filter({ hasText: "바드" })).toContainText("—");
      await expect(trend(page).getByRole("button", { name: /다시 시도/ })).toHaveCount(0);
      await expect(page.getByText(/불러오지 못했어요/)).toHaveCount(0);
      if (width === 320) await expectNoHorizontalOverflow(page);
    });

test("추이를 못 불러오면 탭의 오류 상자(다시 시도)로, 다시 시도하면 그린다 @regression", async ({ page }) => {
  let fail = true;
  await page.route("**/api/stats/class-share-trend*", async (route) => {
    if (!fail) return route.continue();
    await route.fulfill({ status: 503, json: { ok: false, error: { code: "STATS_UNAVAILABLE", status: 503 } } });
  });
  await openClasses(page);
  const retry = trend(page).getByRole("button", { name: "다시 시도" });
  await expect(retry).toBeVisible();
  fail = false;
  await retry.click();
  await expect(trend(page).getByRole("img", { name: /직업 비율 추이/ })).toBeVisible();
});

test("서버를 고른 직업별에는 추이를 그리지 않는다(전체 서버 값) @regression", async ({ page }) => {
  await gotoReady(page, `/stats?tab=population&server=${encodeURIComponent("루페온")}`);
  await panel(page).getByRole("group", { name: "전체 인구 보기" }).getByRole("button", { name: "직업별" }).click();
  await expect(panel(page).getByText("바드").first()).toBeVisible();
  await expect(trend(page)).toHaveCount(0);
});
