// 스펙업 목록이 limit에 잘린 긴 목록(F1, issue #1274, PM 총괄 12-02): api는 순위 줄을 limit까지 주고, 순위 열쇠가 없는
// OK 줄(비용을 모르는 코어 줄 등)은 늘 그 뒤에 따로 붙이며 total에 세지 않는다. 웹은 그 꼬리 줄을 보이고,
// '계산된 후보 N개 중 위에서 M개'는 api의 total · limit만으로 말한다(꼬리 줄 수가 숫자를 바꾸지 않음). 옛 api(꼬리 없음)에도
// 같은 말이 맞다. 목 '스펙업꼬리': 순위 줄 50개(total 63, limit 50) + 코어 4개 × 4포인트 = 꼬리 16줄 — 실제 긴 목록의 모양.
import { test, expect, characterPath, expectNoHorizontalOverflow } from "../support/fixtures.mjs";
import { shiftMark, shiftsSince, watchShifts } from "../support/shifts.mjs";

const NAME = "스펙업꼬리";
const listTable = (page) => page.getByRole("table", { name: /스펙업 후보/ });
// The rank cells of the target rows: 1..50 for the ranked ones, then the 4 tail core targets with no number.
const RANKS = [...Array.from({ length: 50 }, (_, i) => `${i + 1}`), ...Array(4).fill("—순위 없음")];
// Every tail row, all 16 (4 core targets × 4 stages): the web shows one row a target with its other stages under it, so
// a target row reads '—' (순위 없음) and its 3 stages '같은 대상' — none of the 16 carries a number.
async function expectTailUnnumbered(table) {
  const tail = table.locator("tbody tr").filter({ has: table.page().locator('[data-cell="kind"]', { hasText: "아크 그리드" }) });
  await expect(tail).toHaveCount(16);
  await expect(tail.locator('[data-cell="rank"]')).toHaveText(Array(4).fill(["—순위 없음", "같은 대상", "같은 대상", "같은 대상"]).flat());
}

for (const width of [320, 1280])
  test(`${width}: 잘린 긴 목록 — 꼬리 코어 줄 16개가 보이고 '계산된 후보 63개 중 위에서 50개', 흔들림 0 @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await watchShifts(page);
    await page.goto(`${characterPath(NAME, "specup")}&sort=EFFICIENCY`);
    const table = listTable(page);
    await table.locator("tbody tr").first().waitFor();
    // The note says the api's numbers: 63 ranked before the cut, the top 50 shown (the 16 tail rows change neither).
    await expect(page.getByText("계산된 후보 63개 중 위에서 50개를 보여 드려요.", { exact: true })).toBeVisible();
    // Nothing moves once the list is drawn.
    const mark = await shiftMark(page);
    await page.waitForTimeout(800);
    const settled = await shiftsSince(page, mark);
    expect(settled.all, `흔들림 (${settled.moved})`).toBe(0);
    // The tail rows are there, after the 50 ranked rows: 4 core targets, each with its 4 stages.
    const more = table.getByRole("button", { name: /^자세히 · 다른 단계/ });
    for (let i = 0; i < 60 && (await more.count()) > 0; i += 1) await more.first().click();
    const rows = table.locator("tbody tr:not([data-collapsed])");
    const kinds = await rows.locator('[data-cell="kind"]').allInnerTexts();
    expect(kinds.filter((k) => k === "아크 그리드")).toHaveLength(16);
    // Ranked rows first, then the tail (kind order in the table).
    const firstCore = kinds.indexOf("아크 그리드");
    expect(firstCore, "꼬리 줄은 순위 줄 뒤").toBe(kinds.length - 16);
    expect(kinds.slice(0, firstCore).every((k) => k !== "아크 그리드")).toBe(true);
    await expect(table.locator("tbody tr").filter({ hasText: "꼬리 보석 50" })).toHaveCount(1);
    // 순위 only on the ranked rows (their own 1만G당 figure); the tail heads get '—', read as '순위 없음'.
    await expect(table.locator("tbody tr:not([data-sub]) [data-cell='rank']")).toHaveText(RANKS);
    await expectTailUnnumbered(table);
    if (width === 320) await expectNoHorizontalOverflow(page);
  });

// The same long list under 크라켄 점수 (F1 rule, PM 총괄 12-02): ranked = a 10만G당 점수, so the 50 ranked rows read 1..50
// and every tail row — a Δ점수 > 0 with no cost (②) or no gain (③) — reads '—', never a position that looks like a rank.
for (const width of [320, 1280])
  test(`${width}: 크라켄 점수 — 순위는 1~50, 꼬리 코어 줄은 '—'(순위 없음), '63개 중 위에서 50개 · 그중 3개'(꼬리는 안 셈) @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`${characterPath(NAME, "specup")}&sort=KRAKEN`);
    const table = listTable(page);
    await expect(table.locator("tbody tr").filter({ hasText: "꼬리 보석 50" })).toHaveCount(1);
    // '그중' is of the top 50 ranked rows: 3 there have no combat power; the 7 tail rows without it are not counted.
    await expect(page.getByText("계산된 후보 63개 중 위에서 50개를 보여 드려요. 그중 3개는 전투력을 아직 계산하지 않았어요.", { exact: true })).toBeVisible();
    await expect(table.locator("tbody tr:not([data-sub]) [data-cell='rank']")).toHaveText(RANKS);
    await expectTailUnnumbered(table);
    if (width === 320) await expectNoHorizontalOverflow(page);
  });

// The default list, 전투력 증가 (#2231 P1): the api ranks every row by its Δ (no tail), so every target is numbered as
// before — a cost-unknown core row mid-list gets its place, never '—' (which would drop every later number by one). Mock:
// the 66 rows by Δ, cut at 50 = 39 gems + 11 core rows (3 core targets) → 42 targets, the first core at 7th.
for (const width of [320, 1280])
  test(`${width}: 전투력 증가(기본) — 모든 대상에 1~42, 가운데의 비용 미확인 코어 줄도 번호, '—' 없음 @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    // The list (the tab opens on the path when no list is asked for), sorted as the dealer's first list.
    await page.goto(`${characterPath(NAME, "specup")}&sort=DELTA`);
    const table = listTable(page);
    await expect(page.getByText("계산된 후보 66개 중 위에서 50개를 보여 드려요.", { exact: true })).toBeVisible();
    await expect(table.locator("tbody tr:not([data-sub]) [data-cell='rank']")).toHaveText(Array.from({ length: 42 }, (_, i) => `${i + 1}`));
    await expect(table.locator("[data-cell='rank']").filter({ hasText: "순위 없음" })).toHaveCount(0);
    const firstCore = table.locator("tbody tr:not([data-sub])").filter({ hasText: "질서의 해 코어 : 꼬리" });
    await expect(firstCore.locator("[data-cell='rank']")).toHaveText("7");
    if (width === 320) await expectNoHorizontalOverflow(page);
  });

// Both api shapes, so the deploy window (old api still answering) never shows a wrong count: an older api cutting the
// same list (total over every OK row, no tail) reads its own numbers; the new api with a short uncut list plus a tail
// shows no note at all (46 rows on screen against total 30 is not a cut).
test("옛 api(꼬리 없이 잘림)는 '66개 중 위에서 50개', 새 api의 안 잘린 짧은 목록 + 꼬리는 안내 없음 @regression", async ({ page }) => {
  await page.goto(`${characterPath("스펙업꼬리옛", "specup")}&sort=EFFICIENCY`);
  await listTable(page).locator("tbody tr").first().waitFor();
  await expect(page.getByText("계산된 후보 66개 중 위에서 50개를 보여 드려요.", { exact: true })).toBeVisible();

  await page.goto(`${characterPath("스펙업꼬리짧음", "specup")}&sort=EFFICIENCY`);
  // The whole list first (its last ranked row and a tail row), so the 'no note' check runs on the drawn answer.
  await expect(listTable(page).locator("tbody tr").filter({ hasText: "꼬리 보석 30" })).toHaveCount(1);
  await expect(listTable(page).locator("tbody tr").filter({ hasText: "질서의 해 코어 : 꼬리" }).first()).toBeAttached();
  await expect(page.getByText(/^계산된 후보 \d+개 중/)).toHaveCount(0);
});
