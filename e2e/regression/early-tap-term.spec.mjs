// 회귀(web #2588): 휴대폰에서 페이지가 깨어나기 전에 설명이 있는 용어를 탭하면, 깨어난 뒤에도 그 설명이 열리지 않았다.
// 깨어나기 전 누름은 기억했다가 깨어난 뒤 한 번 다시 누르는데(#2575), 다시 누를 때는 터치가 아닌 클릭이라 용어의 열고
// 닫기(터치로 누른 것만 셈)가 그것을 몰랐다. 이제 기억할 때 터치였는지도 적어 두어, 깨어난 뒤 설명이 한 번 열린다(두 번
// 눌려 닫히지 않음). 마우스로 누른 것은 전처럼 열지 않는다(마우스는 올려서 연다).
import { test, expect, characterPath } from "../support/fixtures.mjs";
import { attachedNotAwake, holdChunk } from "../support/hold-roster-chunk.mjs";

const tip = (page) => page.locator("[data-slot=tooltip-content]");
const term = (page) => page.getByRole("button", { name: /^보스 피해 환산/ }).first();
// The combat tab's own code (where the term is): the page cannot wake without it, and the term is in the server HTML.
const COMBAT_CODE = "줄마다 그 옵션 하나만의 효율";

/** The character page shown, React attached, the page not awake yet (the combat tab's code held back). */
async function beforeWake(page) {
  const hold = await holdChunk(page, COMBAT_CODE);
  await page.goto(characterPath("상세"), { waitUntil: "commit" });
  await term(page).waitFor();
  await attachedNotAwake(page, hold);
  return hold;
}

test.describe("터치", () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 320, height: 800 } });

  test("깨어나기 전에 탭한 용어: 깨어난 뒤 설명이 한 번 열린다 @regression", async ({ page }) => {
    const hold = await beforeWake(page);
    await term(page).tap();
    hold.release();
    await page.waitForFunction(() => window.__lkHydrated);
    await expect(tip(page)).toBeVisible();
    // Still open once any fade is over: a press counted twice would close it again.
    await page.waitForTimeout(300);
    await expect(tip(page)).toHaveAttribute("data-open", "");
    await expect(tip(page)).toBeVisible();
  });
});

test("마우스: 깨어나기 전에 누른 용어는 깨어난 뒤에도 열지 않는다 @regression", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  const hold = await beforeWake(page);
  await term(page).click();
  hold.release();
  await page.waitForFunction(() => window.__lkHydrated);
  // The replayed press mounts the term and leaves it closed, as before (a mouse opens it by coming onto it).
  await page.waitForTimeout(300);
  await expect(tip(page)).toHaveCount(0);
});
