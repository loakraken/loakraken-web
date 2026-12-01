// 회귀(#2125 리뷰 P3 둘, W-G 켜기 전): '바꿔 본 젬 순위'의 첫 줄이 잡아 둔 한 줄보다 커져 아래 카드를 밀던 두 경우.
// (1) 첫 편집이 '계산하지 않음'으로 오면 그 줄에 이유 한 줄이 더 붙었다. (2) 320에서 이름이 긴 젬을 처음 바꾸면 그 이름과
// 젬 글이 잡아 둔 줄(첫 젬 견본)보다 더 많은 줄로 감겼다. 이제 줄이 없거나 하나일 때는 숨은 바닥 줄(이 캐릭터의 가장 긴 젬
// 이름 · 가장 넓은 젬 글 · '계산하지 않음' · 이유 한 줄)이 높이를 잡아, 첫 줄이 어떤 모양이어도 목록이 커지지 않는다.
import { test, expect, gotoReady, chooseOption } from "../support/fixtures.mjs";
import { watchShifts, shiftMark, shiftsSince } from "../support/shifts.mjs";

const NAME = "전투력젬바꿈";
const API_REASONS = [
  "젬을 바꾸면 그 코어의 의지력이 모자라 어느 젬이 꺼질지 알 수 없어 계산하지 않았어요.",
  "같은 코어의 젬 교체 가운데 계산할 수 없는 것이 있어 그 코어의 교체는 모두 계산하지 않았어요(의지력은 코어의 교체 전부를 함께 봐요).",
];
const simulate = (r) => r.url().includes("/api/combat-power/simulate") && r.request().method() === "POST";
const gemCard = (page) => page.getByRole("region", { name: "아크 그리드 젬", exact: true });
const ranking = (page) => page.getByRole("region", { name: "바꿔 본 젬 순위", exact: true });
const centre = (locator) => locator.evaluate((el) => el.scrollIntoView({ block: "center" }));
const pageTop = (locator) => locator.evaluate((el) => el.getBoundingClientRect().top + window.scrollY);

/** Opens `gem`'s editor, picks `option` in its `field`, and returns how the card after the ranking and the shifts moved. */
async function firstSwap(page, gem, field, option) {
  const card = gemCard(page);
  const summary = card.locator("summary").filter({ has: page.getByText(gem, { exact: true }) });
  await centre(summary);
  await summary.click();
  const select = card.getByRole("combobox", { name: `${gem} ${field}`, exact: true });
  await expect(select).toBeVisible();
  const after = page.getByRole("region", { name: "젬 가공 순위", exact: true });
  await centre(select);
  const before = await pageTop(after);
  const mark = await shiftMark(page);
  const answered = page.waitForResponse(simulate);
  await chooseOption(page, select, option);
  await answered;
  const row = ranking(page).getByRole("listitem");
  await expect(row).toHaveCount(1);
  await expect(row).toContainText(gem);
  // The row's settled state (not '계산 중'), then nothing moved from the pick on (input shifts counted, A7).
  await expect(row).not.toContainText("계산 중");
  return { row, moved: (await pageTop(after)) - before, shift: await shiftsSince(page, mark) };
}

for (const width of [320, 1280]) {
  test(`${width}: 첫 편집이 '계산하지 않음'(이유 한 줄)이어도 순위 아래 카드가 움직이지 않는다 @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await watchShifts(page);
    await gotoReady(page, `/tools/combat-power?character=${encodeURIComponent(NAME)}`);
    // 의지력 효율 1 runs the core short: the api's 'not computed' with its sentence.
    const { row, moved, shift } = await firstSwap(page, "살상연희 젬 2", "의지력 효율", "1");
    // The shown value (the cell also holds an unseen copy of its widest text, which keeps its width).
    await expect(row.locator("span:not([aria-hidden])", { hasText: /^계산하지 않음$/ })).toHaveCount(1);
    await expect(row).toContainText("의지력이 모자라");
    expect(moved, "순위 아래 카드가 그대로").toBe(0);
    expect(shift.all, `흔들림 (${shift.moved})`).toBe(0);
  });

  // #2151 review P2: every reason the api can send, word for word (api develop: CombatPowerReasons.ARK_GRID_WILL_SHORT,
  // CombatPowerSimulationService.ARK_GRID_GEM_CORE_PARTIAL; the web's lib/combat-power/gem-ranking.ts API_GEM_REASONS
  // mirrors them and sizes the floor by the longest). The swap's answer is rewritten to 'not computed' with it.
  for (const reason of API_REASONS)
    test(`${width}: 첫 편집이 api 이유 ${reason.length}자로 '계산하지 않음'이어도 순위 아래 카드가 움직이지 않는다 @regression`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.route("**/api/combat-power/simulate", async (route) => {
        const response = await route.fetch();
        const body = await response.json();
        const data = body.envelope?.data ?? body.data;
        if (data?.contributions?.length) {
          data.contributions = data.contributions.map((line) => ({ ...line, status: "UNSUPPORTED", basis: reason }));
          data.deltaPercent = null;
        }
        await route.fulfill({ response, json: body });
      });
      await watchShifts(page);
      await gotoReady(page, `/tools/combat-power?character=${encodeURIComponent(NAME)}`);
      const { row, moved, shift } = await firstSwap(page, "살상연희 젬 1", "옵션 1 레벨", "4");
      await expect(row).toContainText(reason);
      expect(moved, "순위 아래 카드가 그대로").toBe(0);
      expect(shift.all, `흔들림 (${shift.moved})`).toBe(0);
    });

  test(`${width}: 이름이 가장 긴 젬을 처음 바꿔도 순위 아래 카드가 움직이지 않는다 @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await watchShifts(page);
    await gotoReady(page, `/tools/combat-power?character=${encodeURIComponent(NAME)}`);
    // The mock's longest label, not the first gem's: it wraps more at 320 than the first gem would.
    const { row, moved, shift } = await firstSwap(page, "불타는 일격 젬 1", "옵션 1 레벨", "5");
    await expect(row).toContainText(/\d+\.\d{2}%/);
    expect(moved, "순위 아래 카드가 그대로").toBe(0);
    expect(shift.all, `흔들림 (${shift.moved})`).toBe(0);
  });
}
