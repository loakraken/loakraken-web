// 설명 툴팁은 처음 쓰일 때 붙는다(캐릭터 페이지 첫 렌더 연구 4단계, 두 번째 자르기). 그 전의 용어는 같은 표시의 보통
// 버튼이다. 처음 마우스를 올리거나, 키보드 초점이 오거나, 탭한 그 한 번으로 설명이 열려야 하고(첫 동작을 잃지 않음),
// 버튼이 바뀌어도 이름 · 역할 · 속성 · 크기가 그대로여야 한다. 자기 동작이 있는 트리거(시세 갱신)는 한 번 눌러 한 번 돈다.
import { test, expect, characterPath, gotoReady } from "../support/fixtures.mjs";
import { shiftsDuring, watchShifts } from "../support/shifts.mjs";

const NOTE =
  "아크 그리드 효율을 젬 옵션 ‘보스 피해’ 레벨로 바꿔 나타낸 값이에요. 보스 피해 1레벨을 1/12%로 보고 효율에 12를 곱해 셈해요.";
const tip = (page) => page.locator("[data-slot=tooltip-content]");
const term = (page) => page.getByRole("button", { name: /^보스 피해 환산/ }).first();
// Base UI gives every trigger it mounts an id; the plain stand-in has none.
const mounted = (page) => page.locator("[data-slot=tooltip-trigger][id]");

/** What a reader and the layout see of a trigger: its attributes (without Base UI's id), its text and its box. */
const snapshot = (locator) =>
  locator.evaluate((el) => {
    const r = el.getBoundingClientRect();
    return {
      attributes: [...el.attributes].filter((a) => a.name !== "id").map((a) => `${a.name}=${a.value}`).sort(),
      text: el.textContent,
      box: [r.x + scrollX, r.y + scrollY, r.width, r.height].map((v) => Math.round(v * 100) / 100),
    };
  });

// Open, and still open once any fade is over; closed, and still closed a moment later (tooltip-touch's checks).
const expectStaysOpen = async (page, text = NOTE) => {
  await expect(tip(page)).toHaveText(text);
  await page.waitForTimeout(300);
  await expect(tip(page)).toHaveAttribute("data-open", "");
};
const expectStaysClosed = async (page) => {
  await expect(tip(page)).toHaveCount(0);
  await page.waitForTimeout(300);
  await expect(tip(page)).toHaveCount(0);
};

test("1280: 툴팁은 처음 올린 용어에만 붙고, 한 번 올린 것만으로 열림, 표시 · 크기는 그대로 @regression", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await gotoReady(page, characterPath("상세"));
  await expect(term(page)).toBeVisible();
  await expect(mounted(page), "깨어난 뒤 붙은 툴팁").toHaveCount(0);
  await term(page).evaluate((el) => el.scrollIntoView({ block: "center" }));
  const before = await snapshot(term(page));

  const box = await term(page).boundingBox();
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  expect(await term(page).evaluate((el, [px, py]) => el.contains(document.elementFromPoint(px, py)), [x, y]), "포인터 자리를 다른 요소가 가림").toBe(true);
  await page.mouse.move(x, y);
  await expectStaysOpen(page);
  await expect(mounted(page), "올린 용어에만 붙음").toHaveCount(1);

  await page.mouse.move(x, y + 200);
  await expectStaysClosed(page);
  expect(await snapshot(term(page))).toEqual(before);
});

test("1280: 처음 온 키보드 초점으로 열리고 초점 · 초점 표시는 그대로, Escape로 닫힘 @regression", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await gotoReady(page, characterPath("상세"));
  await expect(mounted(page)).toHaveCount(0);
  // A key press alone mounts nothing; keyboard focus on the term mounts that one tooltip.
  await page.keyboard.press("Shift");
  await page.waitForTimeout(200);
  await expect(mounted(page), "키만 눌러서는 붙지 않음").toHaveCount(0);
  // Tab to the term from the nearest element before it that is not a tooltip term, as a keyboard user reaches it: every
  // term Tab passes on the way is mounted, and no other.
  const steps = await term(page).evaluate((el) => {
    const all = [...document.querySelectorAll("a[href], button, input, select, textarea, [tabindex]")].filter(
      (e) => !e.disabled && e.tabIndex >= 0 && e.getClientRects().length > 0
    );
    let i = all.indexOf(el) - 1;
    while (i >= 0 && all[i].matches("[data-slot=tooltip-trigger]")) i--;
    if (i < 0) return 0;
    all[i].focus();
    return all.indexOf(el) - i;
  });
  expect(steps, "용어 앞의 초점 자리").toBeGreaterThan(0);
  for (let i = 0; i < steps; i++) await page.keyboard.press("Tab");
  // A term passed on the way closes as focus leaves it; its closing panel goes once the fade is over.
  await expect(page.locator("[data-slot=tooltip-content][data-closed]"), "지나간 용어의 설명이 닫힘").toHaveCount(0);
  await expectStaysOpen(page);
  await expect(mounted(page), "초점이 지나간 용어에만 붙음").toHaveCount(steps);
  // The trigger that took over has focus, shown as keyboard focus.
  expect(await term(page).evaluate((el) => el === document.activeElement && el.matches(":focus-visible"))).toBe(true);
  await page.keyboard.press("Escape");
  await expectStaysClosed(page);
  expect(await term(page).evaluate((el) => el === document.activeElement)).toBe(true);
});

test.describe("터치", () => {
  test.use({ hasTouch: true, isMobile: true });

  for (const width of [320, 360])
    test(`${width}: 처음 탭은 보통 버튼에서 시작해 한 번에 열림, 다시 탭하면 닫힘, 흔들림 0 @regression`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await watchShifts(page);
      await gotoReady(page, characterPath("상세"));
      await expect(mounted(page)).toHaveCount(0);
      const before = await snapshot(term(page));
      const shifts = await shiftsDuring(page, () => term(page).tap(), 600);
      expect(shifts.all, `탭하는 동안 흔들림: ${shifts.moved}`).toBe(0);
      await expectStaysOpen(page);
      await term(page).tap();
      await expectStaysClosed(page);
      expect(await snapshot(term(page))).toEqual(before);
    });

  test("시세 갱신: 처음 탭 한 번에 한 번 다시 받고, 설명이 열림 @regression", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await refreshOnce(page, (button) => button.tap());
    await expectStaysOpen(page, /\S/);
  });
});

test("1280 시세 갱신: 처음 클릭 한 번에 한 번 다시 받음 @regression", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await refreshOnce(page, (button) => button.click());
});

// Focus moved with no key (as assistive tech moves it): the term it lands on is mounted then, and keeps focus.
test("1280: 키 없이 온 초점에도 그 용어만 붙고 초점은 그대로 @regression", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await gotoReady(page, characterPath("상세"));
  await expect(mounted(page)).toHaveCount(0);
  await term(page).evaluate((el) => el.focus({ focusVisible: false }));
  await expect(mounted(page), "초점이 온 용어만 붙음").toHaveCount(1);
  expect(await term(page).evaluate((el) => el === document.activeElement && el.id !== ""), "초점은 붙은 트리거에").toBe(true);
});

// A trigger that got focus with no key (a script, assistive tech): its own key press is not lost to a swap, and focus
// stays on it.
for (const [key, name] of [["Enter", "Enter"], [" ", "Space"]])
  test(`1280 시세 갱신: 붙기 전에 초점이 와 있던 버튼에서 ${name} 한 번에 한 번 다시 받고, 초점은 그대로 @regression`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    const button = await refreshOnce(page, async (button) => {
      await button.evaluate((el) => el.focus({ focusVisible: false }));
      await page.keyboard.press(key);
    });
    expect(await button.evaluate((el) => el === document.activeElement), "초점은 시세 갱신 버튼에").toBe(true);
  });

/** The market board, past the 30 s rest after its data came; `press` the refresh button once: exactly one more request. */
async function refreshOnce(page, press) {
  const api = /\/api\/markets\/board$/;
  await page.clock.install();
  const asked = [];
  page.on("request", (r) => api.test(new URL(r.url()).pathname) && asked.push(r.url()));
  await gotoReady(page, "/market");
  const button = page.getByRole("button", { name: "시세 갱신" });
  await expect(button).toBeVisible();
  await expect(mounted(page)).toHaveCount(0);
  // Past the rest (30 s), short of the minute refresh; then let any answer land.
  await page.clock.runFor(31_000);
  await expect(button).not.toHaveAttribute("aria-disabled", "true");
  await page.waitForTimeout(500);
  const first = asked.length;
  await press(button);
  await expect.poll(() => asked.length, { message: "누른 뒤 다시 받음" }).toBe(first + 1);
  await page.waitForTimeout(800);
  expect(asked.length, "한 번 눌러 한 번").toBe(first + 1);
  return button;
}
