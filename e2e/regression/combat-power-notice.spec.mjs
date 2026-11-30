// 전투력 시뮬레이터 도구 줄 아래 안내(role=status). 저장 · 불러오기 · 예전 방식 저장값 안내가 나와도 그 아래(바꾼 것 · 카드)는
// 움직이지 않는다. 안내 자리는 한 줄만 잡혀 있어서(#509) 두 문장 안내(장비가 바뀌어 건너뜀, 예전 방식)가 320에서 줄을 넘기면
// 아래가 밀렸다(#2037 검증 중 발견). 모든 흔들림을 센다(입력 직후 것도).
import { test, expect, gotoReady, expectNoHorizontalOverflow, chooseOption } from "../support/fixtures.mjs";
import { shiftsSince, watchShifts } from "../support/shifts.mjs";

const NAME = "전투력계산";
const KEY = `loakraken:combat-power:saved:${NAME}`;
const URL = `/tools/combat-power?character=${encodeURIComponent(NAME)}`;

/** Clicks `button`, waits for the notice that matches `text`, and returns every shift from the click on. */
async function shiftsAround(page, button, text) {
  // The notice's slot: the status whose box also holds the hidden longest-notice copies.
  const slotHeight = () =>
    page.evaluate(() => {
      const note = [...document.querySelectorAll('[role="status"]')].find((el) => el.parentElement?.querySelector(':scope > [aria-hidden="true"]'));
      return note ? note.parentElement.getBoundingClientRect().height : -1;
    });
  const before = await slotHeight();
  expect(before, "안내 자리").toBeGreaterThan(0);
  const mark = await page.evaluate(() => performance.now());
  await button.click();
  const note = page.getByRole("status").filter({ hasText: text });
  await expect(note).toBeVisible();
  await page.waitForTimeout(400);
  // Where nothing sits below the notice to move (1280), the slot itself must not grow.
  expect(await slotHeight(), "안내 자리 높이").toBe(before);
  // The whole notice shows: no cut, nothing past its box.
  expect(await note.evaluate((el) => el.scrollHeight <= el.clientHeight + 1 && el.scrollWidth <= el.clientWidth + 1), "안내가 잘림").toBe(true);
  return shiftsSince(page, mark);
}

for (const width of [320, 1280]) {
  test.describe(`${width} 도구 줄 안내 @regression`, () => {
    test.beforeEach(async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await watchShifts(page);
    });

    test("입력 저장 안내가 나와도 아래가 움직이지 않음", async ({ page }) => {
      await gotoReady(page, URL);
      await chooseOption(page, page.getByRole("combobox", { name: "투구 품질" }), "100");
      await expect(page.getByRole("region", { name: "바꾼 것" })).toBeVisible();
      await page.waitForTimeout(400);
      const { all, moved } = await shiftsAround(page, page.getByRole("button", { name: "입력 저장" }), "입력을 저장했어요");
      expect(all, `흔들림 (${moved})`).toBe(0);
      await expectNoHorizontalOverflow(page);
    });

    test("장비가 바뀌어 건너뛴 불러오기 안내(두 문장)가 나와도 아래가 움직이지 않음", async ({ page }) => {
      await gotoReady(page, URL);
      await chooseOption(page, page.getByRole("combobox", { name: "투구 품질" }), "100");
      await page.getByRole("button", { name: "입력 저장" }).click();
      await expect(page.getByRole("status").filter({ hasText: "입력을 저장했어요" })).toBeVisible();
      // The gear the saved quality pointed at is gone: every saved target now names something else.
      await page.evaluate((key) => {
        const saved = JSON.parse(localStorage.getItem(key));
        for (const part of Object.keys(saved.targets.quality)) saved.targets.quality[part] = "다른 장비";
        localStorage.setItem(key, JSON.stringify(saved));
      }, KEY);
      await page.reload();
      await expect(page.getByRole("button", { name: "저장한 입력 불러오기" })).toBeVisible();
      await page.waitForTimeout(400);
      const { all, moved } = await shiftsAround(page, page.getByRole("button", { name: "저장한 입력 불러오기" }), /1개는 불러오지 않았어요/);
      expect(all, `흔들림 (${moved})`).toBe(0);
      await expectNoHorizontalOverflow(page);
    });

    test("예전 방식 저장값 안내(두 문장)가 나와도 아래가 움직이지 않음", async ({ page }) => {
      await page.addInitScript((key) => {
        localStorage.setItem(key, JSON.stringify({ edits: { gemAll: null, gems: {}, refine: {}, quality: { 1: 100 }, advanced: {}, polish: {}, bracelet: {}, engraving: {}, stone: {}, arkPassive: {}, core: {} }, savedAt: "2026-10-11T10:00:00.000Z" }));
      }, KEY);
      await gotoReady(page, URL);
      await expect(page.getByRole("button", { name: "저장한 입력 불러오기" })).toBeVisible();
      await page.waitForTimeout(400);
      const { all, moved } = await shiftsAround(page, page.getByRole("button", { name: "저장한 입력 불러오기" }), "다시 저장해 주세요");
      expect(all, `흔들림 (${moved})`).toBe(0);
      await expectNoHorizontalOverflow(page);
    });
  });
}
