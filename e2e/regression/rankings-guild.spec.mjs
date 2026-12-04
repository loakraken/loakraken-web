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
    // The whole name (QA v0.3.19 C-5 P3-3): the api matches it entire, a part finds nothing.
    await expect(guild).toHaveAttribute("placeholder", "길드 이름 전체");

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

// QA v0.3.19 C-5 P3-3: a guild name that finds no one asks for the whole name and points to the guild tab, where a part works.
test("길드 이름으로 0명이면 이름 전체를 쓰라고 하고 길드 랭킹으로 잇는다 @regression", async ({ page }) => {
  await gotoReady(page, `/rankings?server=${encodeURIComponent("아만")}&guild=${encodeURIComponent("없는길드")}`);
  const note = page.locator("main p", { hasText: "길드 이름을 끝까지 모두 입력해 주세요." });
  await expect(note).toHaveText("길드 이름을 끝까지 모두 입력해 주세요. 이름 일부로 찾으려면 길드 랭킹에서 찾아보세요.");
  await expect(page.getByText("조건에 맞는 캐릭터가 없어요.")).toHaveCount(0);
  const link = note.getByRole("link", { name: "길드 랭킹" });
  await expect(link).toHaveAttribute("href", "/rankings?type=guilds");
  // Drawn as a link (underlined), not as the grey line around it.
  await expect(link).toHaveCSS("text-decoration-line", "underline");
  await link.click();
  await expect(page).toHaveURL(/[?&]type=guilds(&|$)/);
  await expect(page.getByRole("searchbox", { name: "길드 찾기" })).toBeVisible();
});

// QA v0.3.19 C-5 P3-3: under the sample minimum the ranks are listed as reference (not promised for later), and each row
// carries the reference attribute (no visual mark) as on the guild, roster and collectible tabs; a full sample has neither.
test("표본이 30명보다 적으면 순위는 참고용이라고 말하고 줄마다 참고 표시를 단다 @regression", async ({ page }) => {
  let status = "READY";
  await page.route((url) => url.pathname === "/api/rankings", async (route) => {
    const response = await route.fetch();
    const json = await response.json();
    json.envelope.data.meta.sampleStatus = status;
    await route.fulfill({ response, json });
  });
  await gotoReady(page, "/rankings");
  const rows = page.locator("main table").first().locator("tbody tr");
  await expect(rows.first()).toBeVisible();
  await expect(page.locator("main tbody tr[data-reference]")).toHaveCount(0);
  await expect(page.getByText("순위는 참고용이에요")).toHaveCount(0);

  status = "COLLECTING";
  await page.reload();
  await expect(page.getByText("표본이 30명보다 적어서 순위는 참고용이에요.", { exact: false })).toBeVisible();
  await expect(page.getByText("모이면 순위를 보여 드려요")).toHaveCount(0);
  await expect(rows.first()).toHaveAttribute("data-reference", "true");
  expect(await rows.evaluateAll((list) => list.every((row) => row.hasAttribute("data-reference")))).toBe(true);
});

// #2345 review: the COLLECTING line is longer than the old one. At 320 with the longest conditions the api can name
// (period, both levels, server, role, representative only, a 7-digit count), each ranking tab's notice keeps the same
// height in READY and COLLECTING, and the table under it does not move.
const NOTICE_LISTS = [
  { name: "캐릭터", path: "/rankings", api: "/api/rankings", tail: "표본이 30명보다 적어서 순위는 참고용이에요." },
  { name: "길드", path: "/rankings?type=guilds", api: "/api/rankings/guilds", tail: "표본이 30개 길드보다 적어서 순위는 참고용이에요." },
  { name: "원정대", path: "/rankings?type=roster", api: "/api/rankings/rosters", tail: "표본이 30개 원정대보다 적어서 순위는 참고용이에요." },
  { name: "수집품", path: "/rankings?type=collectibles", api: "/api/rankings/collectibles", tail: "표본이 30개 원정대보다 적어서 순위는 참고용이에요." },
];
for (const list of NOTICE_LISTS)
  test(`320 ${list.name} 랭킹: 가장 긴 조건에서도 표본이 적을 때와 찼을 때 안내 줄 높이가 같고 표가 움직이지 않는다 @regression`, async ({ page }) => {
    let status = "READY";
    await page.setViewportSize({ width: 320, height: 900 });
    await page.route((url) => url.pathname === list.api, async (route) => {
      const response = await route.fetch();
      const json = await response.json();
      const meta = json.envelope.data.meta;
      meta.sampleStatus = status;
      meta.population = 1234567;
      meta.conditions = { ...meta.conditions, activeDays: 90, itemLevelMin: 1640, itemLevelMax: 1720, server: "아브렐슈드", role: "SUPPORT", representativeOnly: true };
      await route.fulfill({ response, json });
    });
    const measure = async () => {
      await expect(page.locator("main p", { hasText: "공식 랭킹이 아니에요" })).toContainText("1,234,567");
      return page.evaluate(() => {
        const p = [...document.querySelectorAll("main p")].find((el) => el.textContent.includes("공식 랭킹이 아니에요"));
        const table = document.querySelector("main table");
        return { notice: Math.round(p.getBoundingClientRect().height), tableTop: Math.round(table.getBoundingClientRect().top + scrollY) };
      });
    };
    await gotoReady(page, list.path);
    const ready = await measure();
    status = "COLLECTING";
    await page.reload();
    await expect(page.getByText(list.tail, { exact: false })).toBeVisible();
    expect(await measure(), "표본이 적을 때 안내 줄 높이 · 표 자리").toEqual(ready);
  });
