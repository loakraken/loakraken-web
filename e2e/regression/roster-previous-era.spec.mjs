// 회귀(api #1325, PM 총괄 12-04, 2부 날): 원정대 전투력에서 개편 전 기록만 있는 캐릭터(previousEra)는 0이나 '기록 없음'이
// 아니라 '전투력 — · 개편 전 정보예요.' / '불러오기를 누르면 새로 받아요.'를 그 줄의 두 고정 줄에 보이고, 불러오기 단추가 있다.
// 줄이 접혀 그 행만 높아지지 않고(320 · 360 · 1280), 기록이 와도 흔들리지 않으며, 불러오면 새 값으로 바뀐다. previousEra가
// 없거나 false인 행은 지금과 같다(roster-combat-power.spec).
import { test, expect, characterPath, gotoReady, expectNoHorizontalOverflow } from "../support/fixtures.mjs";
import { watchShifts, shiftMark, shiftsSince } from "../support/shifts.mjs";

const NAME = "원정대개편전";
const rows = (page) => page.locator("ul[class*=siblingGrid]").first().locator("li");
const row = (page, name) => rows(page).filter({ has: page.locator("strong", { hasText: new RegExp(`^${name}$`) }) });

for (const width of [320, 360, 1280])
  test(`${width} 개편 전 기록: 값 대신 두 줄 안내와 불러오기, 행 높이 그대로, 흔들림 0 @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await watchShifts(page);
    await gotoReady(page, characterPath(NAME, "siblings"));
    const old = row(page, "전투력셋");
    const lines = old.locator("span[class*=siblingPower], span[class*=siblingBest]");
    await expect(lines).toHaveText([/^전투력 —\s*없음 · 개편 전 정보예요\.$/, "불러오기를 누르면 새로 받아요."]);
    // The dash is read as '없음' (PM 총괄): the '—' hidden from screen readers, the word only for them.
    await expect(lines.first().locator('[aria-hidden="true"]')).toHaveText("—");
    await expect(lines.first().locator("span[class*=srOnly]")).toHaveText("없음");
    // Not '기록 없음' and never a 0 for it; a character without any record still reads as before.
    await expect(old).not.toContainText("기록 없음");
    await expect(row(page, "전투력다섯")).toContainText("전투력 기록 없음");
    await expect(row(page, "전투력둘")).toContainText("최고 전투력 2,012.4");
    // The line says to press it: the button is there (missingCount counts it).
    const button = page.getByRole("button", { name: "전투력 불러오기" });
    await expect(button).toBeVisible();
    // Each line on one line, so the row is as tall as one without a record (no row grows).
    const heights = await lines.evaluateAll((spans) => spans.map((span) => span.getBoundingClientRect().height));
    const plain = await row(page, "전투력다섯")
      .locator("span[class*=siblingPower], span[class*=siblingBest]")
      .evaluateAll((spans) => spans.map((span) => span.getBoundingClientRect().height));
    expect(heights).toEqual(plain);
    expect((await old.boundingBox()).height).toBe((await row(page, "전투력다섯").boundingBox()).height);
    await expectNoHorizontalOverflow(page);
    const shift = await shiftsSince(page);
    expect(shift.quiet, `흔들림 (${shift.moved})`).toBe(0);

    // A read brings the new value; the notice goes, and the row keeps its height: nothing moves when it fills.
    const before = (await old.boundingBox()).height;
    const mark = await shiftMark(page);
    await button.click();
    await expect(row(page, "전투력셋")).toContainText("전투력 2,650.1", { timeout: 10_000 });
    await expect(page.getByText("개편 전 정보예요.")).toHaveCount(0);
    expect((await row(page, "전투력셋").boundingBox()).height).toBe(before);
    const filled = await shiftsSince(page, mark);
    expect(filled.quiet, `불러온 뒤 흔들림 (${filled.moved})`).toBe(0);
  });
