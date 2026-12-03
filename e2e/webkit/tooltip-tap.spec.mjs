// web #2001 follow-up (review note): the shared tooltip's touch handling on real WebKit (Safari engine), iPhone size.
// #2001 dropped the tap-focus marking because a tap's focus is not focus-visible in Chromium; Safari does not focus a
// button on tap at all. Here on WebKit: a tap opens it and it stays open once any fade is over, a second tap closes it,
// a quick re-tap while it closes opens it again, a tap outside closes it. Only the opt-in 'webkit-phone' project runs
// this folder (E2E_WEBKIT=1, the CI job 'e2e webkit').
import { test, expect, characterPath, gotoReady } from "../support/fixtures.mjs";

const NOTE =
  "아크 그리드 효율을 젬 옵션 ‘보스 피해’ 레벨로 바꿔 나타낸 값이에요. 보스 피해 1레벨을 1/12%로 보고 효율에 12를 곱해 셈해요.";
const tip = (page) => page.locator("[data-slot=tooltip-content]");
const term = (page) => page.getByRole("button", { name: /^보스 피해 환산/ }).first();
// Open, and still open once any fade is over; closed, and still closed a moment later.
const expectStaysOpen = async (page) => {
  await expect(tip(page)).toHaveText(NOTE);
  await page.waitForTimeout(300);
  await expect(tip(page)).toHaveAttribute("data-open", "");
  await expect(tip(page)).toBeVisible();
};
const expectStaysClosed = async (page) => {
  await expect(tip(page)).toHaveCount(0);
  await page.waitForTimeout(300);
  await expect(tip(page)).toHaveCount(0);
};

test("툴팁: 누르면 열리고 그대로, 다시 누르면 닫힘, 닫히는 중 다시 누르면 열림, 바깥을 누르면 닫힘 @webkit", async ({ page }) => {
  await gotoReady(page, characterPath("상세"));
  await term(page).tap();
  await expectStaysOpen(page);
  await term(page).tap();
  await expectStaysClosed(page);
  // Open, then close and tap again at once, during the close animation.
  await term(page).tap();
  await expectStaysOpen(page);
  await term(page).tap();
  // Still there and closing (its exit fade): an instant close would make the re-tap below an ordinary open.
  await expect(tip(page)).toHaveAttribute("data-closed", "", { timeout: 1000 });
  await term(page).tap();
  await expectStaysOpen(page);
  // A tap away from it (the page heading) closes it.
  await page.getByRole("heading", { level: 1 }).first().tap();
  await expectStaysClosed(page);
});
