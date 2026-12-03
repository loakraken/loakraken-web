// 통계 B4 구성: 직업 표 아래 역할 · 직업군 · 서포터 직업별 역할. 역할 칸 합은 표본과 같고,
// '서포터 직업 딜러' 뜻은 ⓘ로 열린다. 320·360·1280에서 옆 넘침·잘린 숫자·흔들림이 없다.
import { test, expect, gotoReady, expectNoHorizontalOverflow } from "../support/fixtures.mjs";
import { shiftsDuring, watchShifts } from "../support/shifts.mjs";

const block = (page) => page.getByRole("region", { name: "표본 구성" });
const part = (page, name) => block(page).getByRole("group", { name, exact: true });
/**
 * The cells whose text runs past their box: text nodes only (not scrollWidth: the ⓘ's 44px tap area, an invisible
 * ::after on phones, reaches past the cell without cutting anything; nor the ⓘ's own box; QA live 11-28).
 */
const cutCells = (el) =>
  el.evaluate((root) =>
    [...root.querySelectorAll("li > span")]
      .filter((s) => {
        const r = s.getBoundingClientRect();
        const walker = document.createTreeWalker(s, NodeFilter.SHOW_TEXT);
        for (let t = walker.nextNode(); t; t = walker.nextNode()) {
          if (!t.textContent.trim()) continue;
          const range = document.createRange();
          range.selectNodeContents(t);
          const b = range.getBoundingClientRect();
          if (b.right > r.right + 1 || b.left < r.left - 1) return true;
        }
        return false;
      })
      .map((s) => s.textContent.trim()),
  );

// The check itself (A37): a cell cut by a one-line ellipsis is still reported, so a no-cut pass below means something.
test("통계 구성 블록: 잘림 확인은 말줄임으로 잘린 칸을 잡는다 @320 @regression", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 900 });
  await gotoReady(page, "/stats");
  await expect(block(page)).toBeVisible();
  const long = "서포터 직업 딜러 서포터 직업 딜러 서포터 직업 딜러 서포터 직업 딜러";
  await block(page).evaluate((root, text) => {
    const s = root.querySelector("li > span");
    s.textContent = text;
    Object.assign(s.style, { display: "block", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", maxWidth: "120px" });
  }, long);
  expect(await cutCells(block(page)), "말줄임 잘림").toContain(long);
});

for (const width of [1280, 360, 320])
  test(`통계 구성 블록 @${width} @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await watchShifts(page);
    await gotoReady(page, "/stats");
    await expect(block(page)).toBeVisible();
    // 역할: 딜러 직업 · 서포터 직업 딜러 · 서포터 (목에는 미확인 0명), 인원 합 = 표본 카드의 숫자.
    const roles = part(page, "역할").getByRole("listitem");
    await expect(roles).toHaveCount(3);
    await expect(roles.nth(1)).toContainText("서포터 직업 딜러");
    const people = async (items) =>
      (await items.locator("small").allTextContents()).reduce((sum, t) => sum + Number(t.replace(/[^\d]/g, "")), 0);
    // The card's figure (its note shares the <dd> since the a11y audit P3-4).
    const sample = Number((await page.locator("dl dd > span").first().textContent()).replace(/[^\d]/g, ""));
    expect(await people(roles), "역할 인원 합 = 표본").toBe(sample);
    // 직업군: 공식 직업군만(목의 직업은 모두 알려진 직업), 인원 합도 표본.
    const groups = part(page, "직업군").getByRole("listitem");
    expect(await groups.count()).toBeGreaterThanOrEqual(5);
    await expect(part(page, "직업군")).not.toContainText("기타");
    expect(await people(groups), "직업군 인원 합 = 표본").toBe(sample);
    // 서포터 직업: 네 직업, 각각 서포터·딜러 비율.
    const support = part(page, "서포터 직업별 역할").getByRole("listitem");
    await expect(support).toHaveCount(4);
    await expect(support.first()).toContainText(/서포터 [\d.]+% · 딜러 [\d.]+%/);
    // 뜻 풀이는 누르면 열린다(휴대폰 포함).
    await block(page).getByRole("button", { name: "서포터 직업 딜러 설명" }).click();
    await expect(page.getByRole("dialog")).toContainText("딜러로 확인된 캐릭터");
    await page.keyboard.press("Escape");
    // 숫자·이름이 잘리지 않고, 화면 밖으로 나가지 않는다.
    const cut = await cutCells(block(page));
    expect(cut, "잘린 칸").toEqual([]);
    await expectNoHorizontalOverflow(page);
    // 다른 탭에 갔다 오면 제자리(흔들림 0).
    const moved = await shiftsDuring(page, async () => {
      await page.getByRole("tab", { name: "서버" }).click();
      await page.getByRole("tab", { name: "직업" }).click();
      await expect(block(page)).toBeVisible();
    });
    expect(moved.all, `흔들림 (${moved.moved})`).toBe(0);
  });
