// 랭킹 길드(M19, api #1271): 길드 이름은 서버를 고른 뒤에만 쓸 수 있고(api가 서버 없이는 거절), 이름을 다 쓰면 그 길드 캐릭터만,
// 주소에 남아 새로 열어도 그대로다. 그때 표의 서버 칸은 길드 칸이 되고(모든 줄이 그 서버라, 칸 폭은 그대로) 서버를 바꾸면
// 길드가 풀린다. 서버가 없을 때는 보기 글이 말하고(막대 높이는 그대로), 서버를 고르면 안내 줄 자리가 생겨 길드 이름이 될 수 없는
// 글일 때 칸에 묶인 줄이 말한다(그 뒤 입력으로는 아무것도 움직이지 않음). 32자를 넘게는 들어가지 않는다. 320 · 1280, 흔들림 ·
// 가로 넘침 없음.
import { test, expect, chooseOption, gotoReady, expectNoHorizontalOverflow } from "../support/fixtures.mjs";
import { shiftMark, shiftsSince, watchShifts } from "../support/shifts.mjs";

const table = (page) => page.locator("main table").first();
const heads = (page) => table(page).locator("thead th");

for (const width of [320, 1280])
  test(`${width}: 서버를 고른 뒤 길드 이름으로 거르고, 서버 칸이 길드 칸이 되며, 서버를 바꾸면 풀린다 @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await watchShifts(page);
    await gotoReady(page, "/rankings");
    const guild = page.getByRole("textbox", { name: "길드" });
    // No server: the field cannot be used (the api asks for one); its placeholder says so, and the bar has no extra line
    // (its height as before the guild field came).
    await expect(guild).toBeDisabled();
    await expect(guild).toHaveAttribute("placeholder", "서버를 먼저 골라 주세요");
    const line = page.getByRole("form", { name: "랭킹 조건" }).locator("p[aria-live]");
    await expect(line).toHaveCount(0);
    await expect(heads(page).nth(2)).toHaveText("서버");
    await expectNoHorizontalOverflow(page);
    await page.waitForTimeout(400);
    const { all, moved } = await shiftsSince(page, 0);
    expect(all, `흔들림 (${moved})`).toBe(0);

    await chooseOption(page, page.getByRole("combobox", { name: "서버" }), "아만");
    await expect(guild).toBeEnabled();
    // With a server (the user's own pick) the line's room comes, empty; from here typing moves nothing.
    await expect(guild).toHaveAttribute("placeholder", "길드 이름");
    await expect(line).toHaveCount(1);
    await expect(line).toHaveText("");
    const noteHeight = await line.evaluate((el) => el.getBoundingClientRect().height);
    expect(noteHeight).toBeGreaterThan(0);

    // Text that cannot be a guild name: said, not silently ignored; nothing filtered; the line's room unchanged.
    const before = await shiftMark(page);
    await guild.fill("길 드");
    await expect(line).toHaveText("길드 이름은 띄어쓰기·기호 없이 글자와 숫자(32자까지)로 입력해 주세요.");
    await expect(guild).toHaveAttribute("aria-invalid", "true");
    await expect(guild).toHaveAccessibleDescription("길드 이름은 띄어쓰기·기호 없이 글자와 숫자(32자까지)로 입력해 주세요.");
    await page.waitForTimeout(400);
    await expect(page).not.toHaveURL(/guild=/);
    expect(await line.evaluate((el) => el.getBoundingClientRect().height)).toBe(noteHeight);
    const typed = await shiftsSince(page, before);
    expect(typed.all, `안내 줄이 바뀔 때 흔들림 (${typed.moved})`).toBe(0);
    // No more than 32 characters go in.
    await guild.fill("가".repeat(40));
    await expect(guild).toHaveValue("가".repeat(32));

    await guild.fill("테스트길드");
    await expect(line).toHaveText("");
    await expect(page).toHaveURL(/[?&]guild=%ED%85%8C%EC%8A%A4%ED%8A%B8%EA%B8%B8%EB%93%9C(&|$)/);
    await expect(heads(page).nth(2)).toHaveText("길드");
    const cells = table(page).locator("tbody tr").locator("td:nth-of-type(2)");
    await expect(cells.first()).toHaveText("테스트길드");
    // The guild's members only (24 in the mock), every row naming it.
    expect(new Set((await cells.allTextContents()).map((text) => text.trim()))).toEqual(new Set(["테스트길드"]));
    await expectNoHorizontalOverflow(page);

    // The address keeps it.
    await page.reload();
    await expect(page.getByRole("textbox", { name: "길드" })).toHaveValue("테스트길드");
    await expect(heads(page).nth(2)).toHaveText("길드");

    // Another server: the guild goes (a name is unique per server only).
    await chooseOption(page, page.getByRole("combobox", { name: "서버" }), "카단");
    await expect(page).not.toHaveURL(/guild=/);
    await expect(page.getByRole("textbox", { name: "길드" })).toHaveValue("");
    await expect(heads(page).nth(2)).toHaveText("서버");
  });

test("서버 없이 길드만 든 주소는 길드를 버리고 연다 @regression", async ({ page }) => {
  await gotoReady(page, "/rankings?guild=테스트길드&role=SUPPORT");
  await expect(page.getByRole("textbox", { name: "길드" })).toBeDisabled();
  await expect(page.getByRole("textbox", { name: "길드" })).toHaveValue("");
  await expect(heads(page).nth(2)).toHaveText("서버");
  await expect(table(page).locator("tbody tr").first()).toBeVisible();
});
