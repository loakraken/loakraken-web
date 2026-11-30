// 회귀(v0.3.18 스위치 켜기 전 점검 (C), 12-01): 전투력 시뮬레이터 아크 그리드 젬을 처음 바꾸는 순간 두 가지가 새로 생겨
// 화면을 밀었다. (F-C1) '지금 젬으로 되돌리기' 단추: 320에서 한 줄을 따로 차지하며 아래 젬 줄을 모두 40px 밀었다.
// (F-C2) '바꿔 본 젬 순위' 카드: 젬 카드 아래에 새로 생기며 그 아래 카드(젬 가공 순위 등)를 밀었다(1280에서 162px).
// 이제 편집기가 열려 있는 동안 단추 자리가 잡혀 있고(바꾸기 전에는 보이지 않고 누를 수 없음), 순위 카드는 처음부터 있으며
// 한 줄('젬을 바꿔 보면 여기에 순위가 나와요.')이 첫 줄 자리를 잡아 둔다. 첫 편집에 아무것도 움직이지 않는다(320 · 1280).
// 되돌리면 단추가 다시 숨으므로 초점은 그 젬 줄(요약)로 간다.
import { test, expect, gotoReady, chooseOption } from "../support/fixtures.mjs";
import { watchShifts, shiftMark, shiftsSince } from "../support/shifts.mjs";

const NAME = "전투력젬바꿈";
const GEM = "살상연희 젬 1";
const EMPTY = "젬을 바꿔 보면 여기에 순위가 나와요.";
const simulate = (r) => r.url().includes("/api/combat-power/simulate") && r.request().method() === "POST";
const gemCard = (page) => page.getByRole("region", { name: "아크 그리드 젬", exact: true });
const ranking = (page) => page.getByRole("region", { name: "바꿔 본 젬 순위", exact: true });
const centre = (locator) => locator.evaluate((el) => el.scrollIntoView({ block: "center" }));
const pageTop = (locator) => locator.evaluate((el) => el.getBoundingClientRect().top + window.scrollY);

for (const width of [320, 1280])
  test(`${width}: 젬을 처음 바꿔도 아무것도 움직이지 않고, 되돌리면 초점이 그 젬 줄로 @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await watchShifts(page);
    await gotoReady(page, `/tools/combat-power?character=${encodeURIComponent(NAME)}`);
    const card = gemCard(page);
    // Before any swap: the ranking is there with its one line, and nothing of a row is read out.
    await expect(ranking(page)).toBeVisible();
    await expect(ranking(page).getByRole("listitem")).toContainText(EMPTY);

    const summary = card.locator("summary").filter({ has: page.getByText(GEM, { exact: true }) });
    await centre(summary);
    await summary.click();
    const level = card.getByRole("combobox", { name: `${GEM} 옵션 1 레벨`, exact: true });
    await expect(level).toBeVisible();
    // Unchanged: the button's room is there, the button is not (unseen, so not reachable by role or Tab).
    const reset = card.locator("button", { hasText: "지금 젬으로 되돌리기" });
    await expect(reset).toHaveCount(1);
    await expect(reset).toBeHidden();
    await expect(card.getByRole("button", { name: "지금 젬으로 되돌리기" })).toHaveCount(0);

    // Measured directly in page coordinates, and by the shift record (input shifts counted, A7): the next gem's line
    // (F-C1) and the card after the ranking (F-C2).
    const nextGem = card.locator("summary").filter({ has: page.getByText("살상연희 젬 2", { exact: true }) });
    const after = page.getByRole("region", { name: "젬 가공 순위", exact: true });
    await centre(level);
    const before = { gem: await pageTop(nextGem), card: await pageTop(after) };
    const mark = await shiftMark(page);
    const answered = page.waitForResponse(simulate);
    await chooseOption(page, level, "4");
    await answered;
    await expect(reset).toBeVisible();
    // The first swap's row takes the line's place once its own answer is in.
    const row = ranking(page).getByRole("listitem");
    await expect(row).toHaveCount(1);
    await expect(row).toContainText(GEM);
    await expect(row).toContainText(/\d+\.\d{2}%/);
    await expect(ranking(page)).not.toContainText(EMPTY);
    expect(await pageTop(nextGem), "다음 젬 줄이 그대로").toBe(before.gem);
    expect(await pageTop(after), "순위 아래 카드가 그대로").toBe(before.card);
    const shift = await shiftsSince(page, mark);
    expect(shift.all, `흔들림 (${shift.moved})`).toBe(0);

    await reset.click();
    await expect(reset).toBeHidden();
    await expect(summary).toBeFocused();
    await expect(summary).toContainText("안정 · 공격력 Lv.2 · 추가 피해 Lv.3 · 의지력 효율 4 · 5P");
    // Back to no swap: the line again.
    await expect(ranking(page).getByRole("listitem")).toContainText(EMPTY);
  });
