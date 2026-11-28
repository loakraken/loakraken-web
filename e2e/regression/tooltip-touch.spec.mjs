// 회귀(web #1984, PM-프론트 11-28 다시 검토 #1940 P2): 설명 툴팁은 터치로도 열린다. 공용 툴팁은 마우스 올림 · 키보드
// 초점에서만 열리고 누르면 취소해서, 휴대폰에서는 용어의 설명을 볼 수 없었다. 터치 흉내(hasTouch · isMobile, 320)에서 초점이
// 아니라 누름(tap)으로: 누르면 열리고, 다시 누르면 닫히고, 바깥을 누르면 닫힌다. 보스 피해 환산(캐릭터 머리 · 시뮬레이터 띠),
// 팔찌 효율.
import { test, expect, characterPath, gotoReady } from "../support/fixtures.mjs";

test.use({ hasTouch: true, isMobile: true, viewport: { width: 320, height: 800 } });

const NOTE =
  "아크 그리드 효율을 젬 옵션 ‘보스 피해’ 레벨로 바꿔 나타낸 값이에요. 보스 피해 1레벨을 1/12%로 보고 효율에 12를 곱해 셈해요.";
const tip = (page) => page.locator("[data-slot=tooltip-content]");
// Open, and still open once any fade is over (web #2001): on CI a tap opened it and it faded out at once, while a
// check right after the tap still found the fading popup.
const expectStaysOpen = async (page, text = NOTE) => {
  await expect(tip(page)).toHaveText(text);
  await page.waitForTimeout(300);
  await expect(tip(page)).toHaveAttribute("data-open", "");
  await expect(tip(page)).toBeVisible();
};

test("캐릭터 머리 보스 피해 환산: 누르면 열리고, 다시 누르면 · 바깥을 누르면 닫힌다 @regression", async ({ page }) => {
  await gotoReady(page, characterPath("상세"));
  const term = page.getByRole("button", { name: /^보스 피해 환산/ }).first();
  await term.tap();
  await expectStaysOpen(page);
  await term.tap();
  await expect(tip(page)).toHaveCount(0);
  await term.tap();
  await expectStaysOpen(page);
  // A tap away from it (the page heading area) closes it.
  await page.getByRole("heading", { level: 1 }).first().tap();
  await expect(tip(page)).toHaveCount(0);
});

test("시뮬레이터 결과 띠 보스 피해 환산: 누르면 열린다 @regression", async ({ page }) => {
  await gotoReady(page, `/tools/combat-power?character=${encodeURIComponent("전투력젬바꿈")}`);
  const term = page.getByText(/^지금 아크 그리드 효율/).getByRole("button", { name: /^보스 피해 환산/ });
  await term.tap();
  await expectStaysOpen(page);
});

test("팔찌 효율: 누르면 열린다 @regression", async ({ page }) => {
  await gotoReady(page, characterPath("상세"));
  await page.getByRole("button", { name: /^팔찌 효율/ }).tap();
  await expectStaysOpen(page, /\S/);
});

// web #1995 (#1987 review P3s): a quick re-tap while it closes opens it again; a touch that became a scroll (pointerdown
// → pointercancel, no click) opens nothing and leaves nothing marked, so a mouse click on a touch-and-mouse device still
// closes it; Escape closes it.
const term = (page) => page.getByRole("button", { name: /^보스 피해 환산/ }).first();
const cancelledTouch = (locator) =>
  locator.evaluate((el) => {
    const init = { bubbles: true, cancelable: true, pointerType: "touch", pointerId: 7, isPrimary: true };
    el.dispatchEvent(new PointerEvent("pointerdown", init));
    el.dispatchEvent(new PointerEvent("pointercancel", init));
  });

test("닫히는 중에 다시 누르면 다시 열린다 @regression", async ({ page }) => {
  await gotoReady(page, characterPath("상세"));
  await term(page).tap();
  await expectStaysOpen(page);
  // Close, then tap again at once, during the close animation.
  await term(page).tap();
  await term(page).tap();
  await expectStaysOpen(page);
});

// web #2001: a touch press that never became a tap (held, no click) leaves it as it was. Base UI's press-close for it
// was ignored but not cancelled, so Base UI's own state closed while the tooltip's stayed open, and the popup faded out.
test("탭이 되지 않은 터치 누름은 열린 툴팁을 닫지 않는다 @regression", async ({ page }) => {
  await gotoReady(page, characterPath("상세"));
  await term(page).tap();
  await expectStaysOpen(page);
  await term(page).evaluate((el) => {
    el.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, cancelable: true, pointerType: "touch", pointerId: 9, isPrimary: true }));
  });
  await expectStaysOpen(page);
  // The next tap still closes it.
  await term(page).tap();
  await expect(tip(page)).toHaveCount(0);
});

// web #2001: where the tap's focus counts as focus-visible (the CI browser), Base UI opened the tooltip on that focus and
// the same tap's toggle shut it again, so it faded out at once. A tap is one toggle, whatever its focus looks like.
test("탭이 준 초점이 focus-visible이어도 탭 한 번에 열린다 @regression", async ({ page }) => {
  await gotoReady(page, characterPath("상세"));
  const focusVisible = await term(page).evaluate((el) => {
    const init = { bubbles: true, cancelable: true, pointerType: "touch", pointerId: 11, isPrimary: true };
    el.dispatchEvent(new PointerEvent("pointerdown", init));
    el.focus({ focusVisible: true });
    const matched = el.matches(":focus-visible");
    el.dispatchEvent(new PointerEvent("pointerup", init));
    el.click();
    return matched;
  });
  expect(focusVisible, "이 판이 재현하는 조건").toBe(true);
  await expectStaysOpen(page);
});

test("스크롤로 끝난 터치는 열지 않고, 그 뒤 마우스 클릭으로 닫힌다 · Escape로도 닫힌다 @regression", async ({ page }) => {
  await gotoReady(page, characterPath("상세"));
  await cancelledTouch(term(page));
  await page.waitForTimeout(300);
  await expect(tip(page)).toHaveCount(0);
  // Open by tap, a touch that becomes a scroll, then a mouse click on the trigger closes it.
  await term(page).tap();
  await expectStaysOpen(page);
  await cancelledTouch(term(page));
  await term(page).click();
  await expect(tip(page)).toHaveCount(0);
  // Escape.
  await term(page).tap();
  await expectStaysOpen(page);
  await page.keyboard.press("Escape");
  await expect(tip(page)).toHaveCount(0);
});