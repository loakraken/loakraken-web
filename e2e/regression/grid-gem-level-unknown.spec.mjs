// api #1156: an ark grid gem option can come with level null (the tooltip's level was not read). Both renders — the
// gem row under its core and the gem's detail card — say ' Lv.?' (not the name alone, which read as an option with no
// level), and never 'Lv.null'. Mock '젬레벨모름': the first gem's first option (공격력) has level null.
import { test, expect, characterPath, expectNoHorizontalOverflow } from "../support/fixtures.mjs";

const GEM = "질서의 젬 : 안정";

for (const width of [320, 1280]) {
  test(`${width}: 레벨을 읽지 못한 젬 옵션은 ' Lv.?'로 보이고 'Lv.null'은 어디에도 없다 @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(characterPath("젬레벨모름", "combat"));
    await page.getByRole("button", { name: "아크 그리드 코어 전체 펼치기" }).click();
    // As the touch spec finds it on this tab: the visible gem button, then its own row.
    const button = page.locator(`button[aria-label="${GEM} 상세 보기"]:visible`).first();
    const row = button.locator("xpath=ancestor::li[1]");
    await expect(row).toContainText("공격력 Lv.?");
    // The other option keeps its number.
    await expect(row).toContainText("보스 피해 Lv.2");
    await expect(page.locator("body")).not.toContainText("Lv.null");

    // No new ellipsis at this width: nothing in the row is cut short (A37).
    const cut = await row.evaluate((li) =>
      [li, ...li.querySelectorAll("*")]
        .filter((el) => getComputedStyle(el).textOverflow === "ellipsis" && el.scrollWidth > el.clientWidth + 1)
        .map((el) => el.textContent?.trim()),
    );
    expect(cut, "말줄임으로 잘린 칸").toEqual([]);
    await expectNoHorizontalOverflow(page);

    // The detail card says the same.
    await button.scrollIntoViewIfNeeded();
    await button.click();
    await expect(page.getByText("[공격력] Lv.?", { exact: true })).toBeVisible();
    await expect(page.locator("body")).not.toContainText("Lv.null");
  });
}
