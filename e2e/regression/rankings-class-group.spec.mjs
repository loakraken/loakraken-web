// 랭킹 직업군(M19, PM 총괄 12-01): 직업 옆의 직업군을 고르면 그 직업군의 직업들만(api에는 className 여러 개), 주소에는
// classGroup이 남아 새로 열어도 그대로다. 직업과 직업군은 둘 중 하나: 직업을 고르면 직업군이 풀린다. 320 · 1280, 흔들림 ·
// 가로 넘침 없음.
import { test, expect, chooseOption, gotoReady, expectNoHorizontalOverflow } from "../support/fixtures.mjs";
import { shiftsSince, watchShifts } from "../support/shifts.mjs";

// No \b: Hangul is not a regex word character, so \b never matches after a class name.
const ASSASSINS = /^(블레이드|데모닉|리퍼|소울이터)(?:\s|$)/;
const table = (page) => page.locator("main table").first();
// 순위 · 캐릭터(행 머리) · 서버 · 직업: the class is the third data cell.
const classCells = (page) => table(page).locator("tbody tr").locator("td:nth-of-type(3)");

for (const width of [320, 1280])
  test(`${width}: 직업군을 고르면 그 직업들만, 주소에 남고, 직업을 고르면 직업군이 풀린다 @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await watchShifts(page);
    await gotoReady(page, "/rankings");
    const group = page.getByRole("combobox", { name: "직업군" });
    const cls = page.getByRole("combobox", { name: "직업", exact: true });
    await expect(group).toHaveText("전체");
    await expectNoHorizontalOverflow(page);
    await page.waitForTimeout(400);
    const { all, moved } = await shiftsSince(page, 0);
    expect(all, `흔들림 (${moved})`).toBe(0);

    await chooseOption(page, group, "암살자");
    await expect(page).toHaveURL(/[?&]classGroup=%EC%95%94%EC%82%B4%EC%9E%90(&|$)/);
    await expect(classCells(page).first()).toHaveText(ASSASSINS);
    const texts = await classCells(page).allTextContents();
    expect(texts.length).toBeGreaterThan(3);
    expect(texts.every((text) => ASSASSINS.test(text.trim())), texts.slice(0, 6).join(" | ")).toBe(true);
    // The classes rotate over the group (className repeated reached the api), not one class.
    expect(new Set(texts.map((text) => text.trim().split(" ")[0])).size).toBe(4);

    // The address keeps it.
    await page.reload();
    await expect(page.getByRole("combobox", { name: "직업군" })).toHaveText("암살자");
    await expect(classCells(page).first()).toHaveText(ASSASSINS);

    // 직업 picked: the group goes (one or the other).
    await chooseOption(page, page.getByRole("combobox", { name: "직업", exact: true }), "바드");
    await expect(page).not.toHaveURL(/classGroup=/);
    await expect(page.getByRole("combobox", { name: "직업군" })).toHaveText("전체");
    await expect(page).toHaveURL(/className=%EB%B0%94%EB%93%9C/);
    // And back: a group clears the class.
    await chooseOption(page, page.getByRole("combobox", { name: "직업군" }), "헌터");
    await expect(page).not.toHaveURL(/className=/);
    await expect(cls).toHaveText("전체");
    await expectNoHorizontalOverflow(page);
  });
