// 랭킹 길드(M19, api #1271): 길드 이름은 서버를 고른 뒤에만 쓸 수 있고(api가 서버 없이는 거절), 이름을 다 쓰면 그 길드 캐릭터만,
// 주소에 남아 새로 열어도 그대로다. 그때 표의 서버 칸은 길드 칸이 되고(모든 줄이 그 서버라, 칸 폭은 그대로) 서버를 바꾸면
// 길드가 풀린다. 서버가 없을 때는 보기 글이 말한다. 칸은 길드 이름이 가질 수 있는 글자(글자 · 숫자, 32자까지)만 받고, 나머지를
// 빼면 숨은 안내 줄이 읽어 준다(화면에 줄은 없음, 막대 높이 그대로). 320 · 1280, 흔들림 · 가로 넘침 없음.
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
    // No server: the field cannot be used (the api asks for one); its placeholder says so. No line is drawn in any state:
    // the only message is a hidden live line (read out, never shown), so the bar is as high as before.
    await expect(guild).toBeDisabled();
    await expect(guild).toHaveAttribute("placeholder", "서버를 먼저 골라 주세요");
    const form = page.getByRole("form", { name: "랭킹 조건" });
    const spoken = form.locator("[aria-live]");
    await expect(spoken).toHaveCount(1);
    await expect(spoken).toHaveText("");
    await expect(spoken).toHaveClass(/\bsr-only\b/);
    await expect(heads(page).nth(2)).toHaveText("서버");
    await expectNoHorizontalOverflow(page);
    await page.waitForTimeout(400);
    const { all, moved } = await shiftsSince(page, 0);
    expect(all, `흔들림 (${moved})`).toBe(0);

    await chooseOption(page, page.getByRole("combobox", { name: "서버" }), "아만");
    await expect(guild).toBeEnabled();
    await expect(guild).toHaveAttribute("placeholder", "길드 이름");

    // What a guild name cannot hold is taken out as typed or pasted (real names: letters and digits only); the hidden
    // line says why, tied to the field; the bar does not move.
    const formHeight = await form.evaluate((el) => el.getBoundingClientRect().height);
    const before = await shiftMark(page);
    await guild.fill("길 드#!");
    await expect(guild).toHaveValue("길드");
    await expect(spoken).toHaveText("길드 이름은 띄어쓰기·기호 없이 글자와 숫자(32자까지)로 입력해 주세요.");
    await expect(guild).toHaveAccessibleDescription("길드 이름은 띄어쓰기·기호 없이 글자와 숫자(32자까지)로 입력해 주세요.");
    await page.waitForTimeout(400);
    expect(await form.evaluate((el) => el.getBoundingClientRect().height)).toBe(formHeight);
    const typed = await shiftsSince(page, before);
    expect(typed.all, `입력 뒤 흔들림 (${typed.moved})`).toBe(0);
    // No more than 32 characters go in.
    await guild.fill("가".repeat(40));
    await expect(guild).toHaveValue("가".repeat(32));

    await guild.fill("테스트길드");
    await expect(spoken).toHaveText("");
    await expect(page).toHaveURL(/[?&]guild=%ED%85%8C%EC%8A%A4%ED%8A%B8%EA%B8%B8%EB%93%9C(&|$)/);
    await expect(heads(page).nth(2)).toHaveText("길드");
    const cells = table(page).locator("tbody tr").locator("td:nth-of-type(2)");
    await expect(cells.first()).toHaveText("테스트길드");
    // The guild's members only (60 in the mock), every row naming it.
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

// 한글 입력기(#2203 리뷰 P2): 마지막 글자는 Enter · 띄어쓰기 · 칸을 떠날 때까지 조합 중이라, 조합 중에도 길드가 적용돼야 한다.
// fill()은 조합을 만들지 않으므로 Chrome의 입력기 흉내(CDP Input.imeSetComposition)로 진짜 조합 이벤트를 낸다.
test("한글 입력기: 마지막 글자를 조합하는 동안에도 길드가 적용되고, 조합이 끝나면 그대로 @regression", async ({ page, browserName }) => {
  test.skip(browserName !== "chromium", "CDP input method");
  await gotoReady(page, `/rankings?server=${encodeURIComponent("아만")}`);
  const guild = page.getByRole("textbox", { name: "길드" });
  await guild.click();
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Input.insertText", { text: "테스트길" });
  // '드' still composing: compositionstart / compositionupdate and input events with isComposing.
  await cdp.send("Input.imeSetComposition", { text: "드", selectionStart: 1, selectionEnd: 1 });
  expect(await guild.evaluate((el) => el.value)).toBe("테스트길드");
  // Without Enter, a space or leaving the field, the name applies (300 ms after typing).
  await expect(page).toHaveURL(/[?&]guild=%ED%85%8C%EC%8A%A4%ED%8A%B8%EA%B8%B8%EB%93%9C(&|$)/);
  await expect(heads(page).nth(2)).toHaveText("길드");
  // Committing it (compositionend) keeps the name.
  await cdp.send("Input.insertText", { text: "드" });
  await expect(guild).toHaveValue("테스트길드");
  await expect(guild).toBeFocused();
});

test("뺀 글자가 있어도 커서는 그 자리에 남는다 @regression", async ({ page }) => {
  await gotoReady(page, `/rankings?server=${encodeURIComponent("아만")}`);
  const guild = page.getByRole("textbox", { name: "길드" });
  await guild.fill("테스트길드");
  await guild.evaluate((el) => el.setSelectionRange(2, 2));
  // A symbol typed after '테스': taken out, the caret stays after '테스' (not at the end).
  await page.keyboard.type("#");
  await expect(guild).toHaveValue("테스트길드");
  expect(await guild.evaluate((el) => [el.selectionStart, el.selectionEnd])).toEqual([2, 2]);
  await page.keyboard.type("X");
  await expect(guild).toHaveValue("테스X트길드");
});

test("서버 없이 길드만 든 주소는 길드를 버리고 연다 @regression", async ({ page }) => {
  await gotoReady(page, "/rankings?guild=테스트길드&role=SUPPORT");
  await expect(page.getByRole("textbox", { name: "길드" })).toBeDisabled();
  await expect(page.getByRole("textbox", { name: "길드" })).toHaveValue("");
  await expect(heads(page).nth(2)).toHaveText("서버");
  await expect(table(page).locator("tbody tr").first()).toBeVisible();
});
