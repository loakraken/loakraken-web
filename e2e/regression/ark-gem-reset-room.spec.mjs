// 회귀(v0.3.18 스위치 켜기 전 점검 (C), 12-01): 전투력 시뮬레이터 아크 그리드 젬 편집에서 처음 바꾸는 순간 '지금 젬으로
// 되돌리기' 단추가 새로 생겨, 320에서는 그 단추가 한 줄을 따로 차지하며 아래 젬 줄을 모두 40px 밀었다. 편집기가 열려 있는
// 동안 단추 자리는 늘 잡혀 있고(바꾸기 전에는 보이지 않고 누를 수 없음), 바꿔도 젬 줄은 움직이지 않는다. 되돌리면 단추가
// 다시 숨으므로 초점은 그 젬 줄(요약)로 간다.
import { test, expect, gotoReady, chooseOption } from "../support/fixtures.mjs";
import { watchShifts, shiftMark, shiftsSince } from "../support/shifts.mjs";

const NAME = "전투력젬바꿈";
const GEM = "살상연희 젬 1";
const simulate = (r) => r.url().includes("/api/combat-power/simulate") && r.request().method() === "POST";
const gemCard = (page) => page.getByRole("region", { name: "아크 그리드 젬", exact: true });
const centre = (locator) => locator.evaluate((el) => el.scrollIntoView({ block: "center" }));

for (const width of [320, 1280])
  test(`${width}: 젬을 처음 바꿔도 아래 젬 줄이 움직이지 않고, 되돌리면 초점이 그 젬 줄로 @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await watchShifts(page);
    await gotoReady(page, `/tools/combat-power?character=${encodeURIComponent(NAME)}`);
    const card = gemCard(page);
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

    await centre(level);
    const mark = await shiftMark(page);
    const answered = page.waitForResponse(simulate);
    await chooseOption(page, level, "4");
    await answered;
    await expect(reset).toBeVisible();
    await page.waitForTimeout(500);
    const shift = await shiftsSince(page, mark);
    // Counted with input shifts too (A7): no gem row moves. (The first swap also brings in '바꿔 본 젬 순위' under the
    // gems, which moves the cards after the gem card: a separate finding, not this button.)
    expect(shift.moved, `젬 줄 흔들림 (${shift.moved})`).not.toMatch(/gemRow|gemSummary|gemEditor|gemDetails/);

    await reset.click();
    await expect(reset).toBeHidden();
    await expect(summary).toBeFocused();
    await expect(summary).toContainText("안정 · 공격력 Lv.2 · 추가 피해 Lv.3 · 의지력 효율 4 · 5P");
  });
