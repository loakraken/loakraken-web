// 회귀(사용자 10-31, 11-01): 스킬 탭 트라이포드 — 단계마다 1·2·3 중 몇 번째를 골랐는지(숫자 하나, 점 대신),
// 마우스를 올리거나(넓은 화면) 누르면(휴대폰) 효과 카드(이름, 'N단계 · M번째', 공식 효과 글). 효과가 없는
// 옛 캐시는 자리 줄만. 스킬 종류 표시(백엔드 #773 skillType, 응답 설명과 공식 툴팁 제목 줄 기준): 100 각성기,
// 101 초각성기, 그 밖의 값이나 값이 없으면 일반 스킬. 1은 이름이 없어(제목 줄이 직업의 스킬 분류) 표시하지 않는다(#1107).
// 카드를 열어도 흔들림 0, 가로 넘침 0.
// 핫픽스 v0.3.5.1: 각성기·초각성기는 둘 다 목록에 오고 장착한 쪽을 알 수 없어 기본 목록에서 빼고
// '전체 스킬 보기'에서만 보인다. SkillType 1은 일반 규칙.
import { test, expect, characterPath, gotoReady, expectNoHorizontalOverflow } from "../support/fixtures.mjs";
import { shiftsDuring, shiftsSince, watchShifts } from "../support/shifts.mjs";

const skillRow = (page, name) => page.locator("li").filter({ has: page.getByText(name, { exact: true }) }).first();
// The button's spoken name: the name, its level when the official armory page
// gives one (the mock serves levels when that switch is on), then the place.
const tripodLabel = (name, place) => new RegExp(`^${name}( 레벨 \\d+)?, ${place} 상세 보기$`);
const chips = (row) => row.getByRole("list", { name: "스킬 정보" }).getByRole("listitem");

test("1280: 고른 자리 숫자, 올리면 효과 카드, 스킬 종류 표시 @regression", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await watchShifts(page);
  await gotoReady(page, characterPath("상세", "skills"));

  const kind = /^(각성기|초각성기|초각성 스킬|초각성)$/;
  // Default list: 1 / 0 / missing are normal skills, 1 without a name of its own (#1107);
  // no 각성기 (100) or 초각성기 (101) — the equipped one of each pair is unknown.
  const expand = page.getByRole("button", { name: /전체 \d+개 스킬 보기/ });
  await expect(expand).toHaveAttribute("aria-expanded", "false");
  // Exact chip text: '각성기' is a substring of '초각성기', so a contains check would pass a swap.
  const chip = (name, label) => chips(skillRow(page, name)).getByText(label, { exact: true });
  await expect(skillRow(page, "합성 화염").getByText(kind)).toHaveCount(0);
  await expect(page.getByText("초각성 스킬", { exact: true })).toHaveCount(0);
  await expect(skillRow(page, "합성 중력").getByText(kind)).toHaveCount(0);
  await expect(skillRow(page, "합성 포격").getByText(kind)).toHaveCount(0);
  for (const name of ["합성 각성", "합성 초각성기", "기본 스킬"])
    await expect(page.getByText(name, { exact: true })).toHaveCount(0);
  // Expanded: the pair shows with its own labels; a plain Lv.1 skill has none.
  // The toggle is renamed once open (aria-expanded spec).
  await expand.click();
  const collapse = page.getByRole("button", { name: "사용 중인 스킬만 보기" });
  await expect(collapse).toHaveAttribute("aria-expanded", "true");
  await expect(chip("합성 각성", "각성기")).toBeVisible();
  await expect(skillRow(page, "합성 각성").getByText(kind)).toHaveCount(1);
  await expect(chip("합성 초각성기", "초각성기")).toBeVisible();
  await expect(skillRow(page, "합성 초각성기").getByText(kind)).toHaveCount(1);
  await expect(skillRow(page, "기본 스킬").getByText(kind)).toHaveCount(0);
  await collapse.click();
  await expect(expand).toHaveAttribute("aria-expanded", "false");

  // 연발 포격 = 2단계 2번째: the number 2 after the name (no dots), the place read in words.
  const cannon = skillRow(page, "합성 포격");
  // The button's label replaces its text for screen readers: the place is in it.
  const trigger = cannon.getByRole("button", { name: tripodLabel("연발 포격", "2단계 · 2번째") });
  const slot = trigger.locator("[class*=tripodSlot]");
  await expect(slot).toHaveText("2");
  await expect(slot).toHaveAttribute("aria-hidden", "true");
  await expect(trigger.locator("i")).toHaveCount(0);
  // Every tripod's number in the row (1단계 1번째 … as the mock gives them).
  await expect(cannon.locator("[class*=tripodSlot]")).toHaveText(["1", "2", "1"]);

  const shifts = await shiftsDuring(page, () => trigger.hover(), 400);
  const card = page.getByLabel("연발 포격", { exact: true });
  await expect(card).toBeVisible();
  await expect(card).toContainText("2단계 · 2번째");
  await expect(card).toContainText("포격이 2회 연속 발사된다.");
  expect(shifts.all, `카드 열 때 흔들림 (${shifts.moved})`).toBe(0);
  // User 11-08: no underline under the name on hover (the card above still opens).
  // The name's own span (after the icon; it may carry a hidden ' 레벨 N').
  const tripodName = trigger.locator("[class*=tripodRow] > span:nth-child(2)");
  await expect(tripodName).toContainText("연발 포격");
  expect(await tripodName.evaluate((el) => getComputedStyle(el).textDecorationLine), "올렸을 때 이름 밑줄").toBe("none");
  // The keyboard focus ring stays: focused after a key press (keyboard use, as Tab is), it draws an outline.
  await page.mouse.move(0, 0);
  await page.keyboard.press("Shift");
  await trigger.focus();
  await expect(trigger).toBeFocused();
  expect(
    await trigger.evaluate((el) => el.matches(":focus-visible") && getComputedStyle(el).outlineStyle !== "none"),
    "키보드 초점 테두리",
  ).toBe(true);

  // An old cache without the effect: the place line only.
  await skillRow(page, "합성 화염").getByRole("button", { name: tripodLabel("장전", "1단계 · 2번째") }).hover();
  const old = page.getByLabel("장전", { exact: true });
  await expect(old).toContainText("1단계 · 2번째");
  await expectNoHorizontalOverflow(page);
});

test.describe("휴대폰", () => {
  test.use({ viewport: { width: 360, height: 800 }, hasTouch: true, isMobile: true });

  test("360: 트라이포드를 누르면 효과 카드, 넘침 0 @regression", async ({ page }) => {
    await gotoReady(page, characterPath("상세", "skills"));
    const trigger = skillRow(page, "합성 포격").getByRole("button", { name: tripodLabel("화약 추가", "3단계 · 1번째") });
    await trigger.scrollIntoViewIfNeeded();
    await trigger.tap();
    const sheet = page.getByRole("dialog", { name: "화약 추가" });
    await expect(sheet).toBeVisible();
    await expect(sheet).toContainText("3단계 · 1번째");
    await expect(sheet).toContainText("포격 피해가 30.0% 증가한다.");
    await expectNoHorizontalOverflow(page);
  });
});

// #1107: the 각성기 · 초각성기 chips in the full list are whole (not cut) at every width, light and dark, the page does
// not move while it loads, and nothing is wider than the screen.
for (const scheme of ["light", "dark"])
  for (const width of [320, 360, 390, 1280])
    test(`${width} ${scheme}: 각성기 · 초각성기 표시가 잘리지 않음, 흔들림 0 (#1107) @regression`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.emulateMedia({ colorScheme: scheme });
      await watchShifts(page);
      await gotoReady(page, characterPath("상세", "skills"));
      const loaded = await shiftsSince(page);
      expect(loaded.all, `불러오는 동안 흔들림 (${loaded.moved})`).toBe(0);

      await page.getByRole("button", { name: /전체 \d+개 스킬 보기/ }).click();
      for (const [name, label] of [["합성 각성", "각성기"], ["합성 초각성기", "초각성기"]]) {
        const row = skillRow(page, name);
        const chip = chips(row).getByText(label, { exact: true });
        await expect(chip).toBeVisible();
        // Whole: its text fits its own box, and the box sits inside the skill's row (an ancestor's overflow could cut it).
        const text = await chip.evaluate((el) => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight);
        const [box, rowBox] = [await chip.boundingBox(), await row.boundingBox()];
        const inside =
          box.x >= rowBox.x - 0.5 && box.x + box.width <= rowBox.x + rowBox.width + 0.5 &&
          box.y >= rowBox.y - 0.5 && box.y + box.height <= rowBox.y + rowBox.height + 0.5;
        const fit = { text, inside };
        expect(fit, `${name}의 '${label}' 표시`).toEqual({ text: true, inside: true });
        await expect(chips(row).getByText("초각성 스킬", { exact: true })).toHaveCount(0);
      }
      await expect(skillRow(page, "합성 화염").getByText(/^(각성기|초각성기|초각성 스킬|초각성)$/)).toHaveCount(0);
      await expectNoHorizontalOverflow(page);
    });