// 회귀(api #1287, PM 총괄 12-02): 랭킹 어제 순위 — 비교하는 보기(조건 기본값 · 서버 하나 · 직업 하나)에서 순위 아래 작은
// 줄에 ▲3 · ▼2 · – · 새, 스크린 리더는 말로. 줄은 요청 때부터 잡아 두어(어제가 아직 없으면 빈 줄) 답이 와도 아무것도
// 움직이지 않는다. 다른 보기(기간 등)에는 줄이 없다. 표 아래 '변동은 M월 D일 순위와 비교했어요.'
import { test, expect, gotoReady, expectNoHorizontalOverflow } from "../support/fixtures.mjs";
import { shiftsSince, watchShifts } from "../support/shifts.mjs";

const table = (page) => page.getByRole("table", { name: /랭킹 1쪽/ });
const changeOf = (page, rank) => table(page).locator("tbody tr").nth(rank - 1).locator("[data-rank-change]");
const rankCell = (page, rank) => table(page).locator("tbody tr").nth(rank - 1).locator("td").first();

// The line is drawn by the element's ::before (the mark, empty alternative) and read from its ::after (the words);
// the rank cell's own text stays the rank number alone (the podium marks and table checks read it, #2304 gate).
async function expectChange(page, rank, mark, words) {
  const drawn = await changeOf(page, rank).evaluate((el) => ({
    mark: getComputedStyle(el, "::before").content,
    cell: el.closest("td").textContent.trim(),
  }));
  expect(drawn.mark, "보이는 표시").toContain(mark);
  expect(drawn.cell, "순위 칸 글은 순위 숫자뿐").toBe(String(rank));
  await expect(rankCell(page, rank)).toHaveAccessibleName(new RegExp(words));
  await expect(rankCell(page, rank)).not.toHaveAccessibleName(/[▲▼]/);
}

for (const width of [320, 1280])
  test(`${width}: 기본 보기 — 순위 아래 ▲ · ▼ · – · 새, 비교한 날, 흔들림 0 @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await watchShifts(page);
    await gotoReady(page, "/rankings");
    // Mock: rank 5 was 8 (▲3), 6 was 4 (▼2), 7 the same, 8 not ranked yesterday.
    await expect(changeOf(page, 5)).toHaveAttribute("data-direction", "up");
    await expectChange(page, 5, "▲3", "어제보다 3계단 올라감");
    await expectChange(page, 6, "▼2", "어제보다 2계단 내려감");
    await expectChange(page, 7, "–", "어제와 같음");
    await expectChange(page, 8, "새", "어제 순위에 없음");
    await expect(page.getByText(/^변동은 \d+월 \d+일 순위와 비교했어요\.$/)).toBeVisible();
    await page.waitForTimeout(600);
    expect((await shiftsSince(page)).all, "첫 로드 흔들림").toBe(0);
    if (width === 320) await expectNoHorizontalOverflow(page);
  });

test("한 서버 보기는 비교하고, 어제가 아직 없으면 줄은 비어 있다(자리 그대로) @regression", async ({ page }) => {
  await gotoReady(page, `/rankings?server=${encodeURIComponent("루페온")}`);
  await expect(changeOf(page, 5)).toHaveAttribute("data-direction", "up");
  await expectChange(page, 5, "▲3", "어제보다 3계단 올라감");
  // 니나브: the view compares, the api has no built yesterday yet — the held line, blank; no date line.
  await gotoReady(page, `/rankings?server=${encodeURIComponent("니나브")}`);
  await expect(table(page).locator("tbody tr").first()).toBeVisible();
  await expect(changeOf(page, 5)).toHaveCount(1);
  await expect(changeOf(page, 5)).not.toHaveAttribute("data-direction", /./);
  await expect(rankCell(page, 5)).toHaveText("5");
  await expect(rankCell(page, 5)).not.toHaveAccessibleName(/어제/);
  await expect(page.getByText(/순위와 비교했어요/)).toHaveCount(0);
});

test("비교하지 않는 보기(기간 7일)에는 변동 줄이 없다 @regression", async ({ page }) => {
  await gotoReady(page, "/rankings?activeDays=7");
  await expect(table(page).locator("tbody tr").first()).toBeVisible();
  await expect(table(page).locator("[data-rank-change]")).toHaveCount(0);
  await expect(page.getByText(/순위와 비교했어요/)).toHaveCount(0);
});
