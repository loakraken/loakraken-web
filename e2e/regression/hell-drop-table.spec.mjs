// 지옥 보상 드랍 표(backlog row 11): 고른 종류 · 열쇠 단계의 단계별 고정 보상 수량, 데이터 파일 그대로(값 계산 없음). 0~10단계가
// 열, 보상이 줄, 고른 단계 열은 바탕으로 표시. 320에서는 표만 그 상자 안에서 옆으로 넘기고(페이지는 옆으로 안 넘침), 단계를 바꿔도
// 칸이 움직이지 않는다(굵게 하지 않음). 나락은 기본 보상 줄이 없다.
import { test, expect, expectNoHorizontalOverflow, gotoReady, chooseOption } from "../support/fixtures.mjs";
import { shiftMark, shiftsSince, watchShifts } from "../support/shifts.mjs";

const drops = (page) => page.getByRole("table", { name: /단계별 고정 보상 수량/ });
// A row of the box rewards (the first body); `group` 1 is the base items, where the same item name can be again.
const rowOf = (page, name, group = 0) =>
  drops(page)
    .locator("tbody")
    .nth(group)
    .getByRole("row")
    .filter({ has: page.getByRole("rowheader", { name: new RegExp(`^${name}`) }) });
// A cell's place inside its table: the result above changes height with the stage (other boxes), which moves the whole
// table on the user's own choice; what must hold is that the columns are not measured again (no cell moves in it).
const box = (locator) =>
  locator.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const t = el.closest("table").getBoundingClientRect();
    return { x: Math.round(r.x - t.x), y: Math.round(r.y - t.y), width: Math.round(r.width) };
  });

for (const width of [320, 1280])
  test(`${width}: 단계별 수량이 데이터 그대로, 고른 단계 열 표시, 단계를 바꿔도 칸이 움직이지 않는다 @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await watchShifts(page);
    await gotoReady(page, "/tools/hell-reward?level=1750");
    await expect(page.getByRole("heading", { name: "지옥 1750 단계별 드랍 표" })).toBeVisible();
    await expect(drops(page).locator("thead").getByRole("columnheader")).toHaveText(["보상", ...Array.from({ length: 11 }, (_, s) => `${s}단계`)]);
    // The file's amounts (hell 1750): 0단계 600 · 10단계 18,000 운명의 파괴석 결정, the other of its pair named.
    const stone = rowOf(page, "운명의 파괴석 결정");
    await expect(stone.getByRole("cell").first()).toHaveText("600");
    await expect(stone.getByRole("cell").last()).toHaveText("18,000");
    await expect(stone.getByRole("rowheader")).toContainText("운명의 수호석 결정과 둘 중 하나");
    await expect(rowOf(page, "팔찌 상자").getByRole("cell").first()).toHaveText("고대 4");
    // A reward a stage does not have reads as 없음.
    await expect(rowOf(page, "천상 도전권").getByRole("cell").first()).toHaveText("–없음");
    await expect(drops(page).getByRole("columnheader", { name: "0단계", exact: true })).toHaveAttribute("aria-current", "true");
    const cells = await Promise.all([stone.getByRole("cell").nth(3), stone.getByRole("cell").last()].map(box));
    const mark = await shiftMark(page);
    await chooseOption(page, page.getByRole("combobox", { name: "클리어 단계" }), "10단계");
    await expect(drops(page).getByRole("columnheader", { name: "10단계", exact: true })).toHaveAttribute("aria-current", "true");
    await expect(drops(page).getByRole("columnheader", { name: "0단계", exact: true })).not.toHaveAttribute("aria-current", "true");
    expect(await Promise.all([stone.getByRole("cell").nth(3), stone.getByRole("cell").last()].map(box)), "칸 자리 그대로").toEqual(cells);
    // The result above grows with the stage on the user's own choice (input); nothing moves without input (CLS).
    await page.waitForTimeout(500);
    const { quiet, moved } = await shiftsSince(page, mark);
    expect(quiet, `입력 없이 움직임 (${moved})`).toBe(0);
    if (width === 320) {
      // The table scrolls in its own box, the page does not.
      const scroll = page.getByRole("region", { name: "단계별 드랍 표 (옆으로 넘겨 볼 수 있음)" });
      expect(await scroll.evaluate((el) => el.scrollWidth > el.clientWidth), "표 상자 안에서 넘김").toBe(true);
      await expect(scroll).toHaveAttribute("tabindex", "0");
      await expectNoHorizontalOverflow(page);
    }
  });

test("기본 보상 줄은 지옥에만, 나락은 그 단계 보상만 @regression", async ({ page }) => {
  await gotoReady(page, "/tools/hell-reward?level=1750");
  await expect(drops(page).getByText("기본 보상(어느 상자든 함께)", { exact: true })).toBeVisible();
  await expect(rowOf(page, "운명의 파편", 1).getByRole("cell").first()).toHaveText("5,200");
  await gotoReady(page, "/tools/hell-reward?level=1750&kind=abyss");
  await expect(page.getByRole("heading", { name: "나락 1750 단계별 드랍 표" })).toBeVisible();
  await expect(drops(page).getByText("기본 보상(어느 상자든 함께)", { exact: true })).toHaveCount(0);
  await expect(rowOf(page, "전설 카드팩").getByRole("cell").last()).toHaveText("7");
});

// 지옥 1730: the in-game text shows its four materials as bound (the data file's per-level `bound`), so their rows say
// (귀속); 1750 does not (codex P2 on #2061).
test("지옥 1730은 귀속으로 보이는 재료 넷에 (귀속), 1750은 없음 @regression", async ({ page }) => {
  const BOUND_1730 = ["운명의 파괴석 결정", "운명의 수호석 결정", "위대한 운명의 돌파석", "상급 아비도스 융화 재료"];
  await gotoReady(page, "/tools/hell-reward?level=1730");
  await expect(page.getByRole("heading", { name: "지옥 1730 단계별 드랍 표" })).toBeVisible();
  for (const name of BOUND_1730) await expect(rowOf(page, name).getByRole("rowheader")).toContainText(`${name} (귀속)`);
  await expect(rowOf(page, "전이 돌파석").getByRole("rowheader")).not.toContainText("(귀속)");
  await gotoReady(page, "/tools/hell-reward?level=1750");
  for (const name of BOUND_1730) await expect(rowOf(page, name).getByRole("rowheader")).not.toContainText("(귀속)");
});

test("첫 HTML에 표가 있다(나중에 오지 않음) @regression", async ({ page }) => {
  const html = await (await page.request.get("/tools/hell-reward?level=1750")).text();
  expect(html).toContain("단계별 드랍 표");
  expect(html).toContain("운명의 수호석 결정과 둘 중 하나");
});
