// 회귀(N1, PM 총괄 12-02): 목표 전투력의 답 자리는 첫 그림부터 잡혀 있다(3단계 자리, 누르기 전에는 '목표를 넣으면 여기에 단계가
// 나와요.'). 누른 뒤 답이 늦게 와도 아래 목록이 움직이지 않는다(320, 딜러 둘, 짧은 답 · 긴 답). 긴 답은 들어가는 만큼의 단계와
// '단계 모두 보기'를 보이고, 그 단추를 누른 뒤에만 자리가 늘어난다(사용자의 입력 직후라 흔들림이 아니라 입력으로 셈).
import { test, expect, specUpListPath } from "../support/fixtures.mjs";
import { shiftMark, shiftsSince, watchShifts } from "../support/shifts.mjs";

const SHORT = "13000";
// tests/mock/spec-up.mjs: 13001 answers twelve steps.
const LONG = "13001";

for (const name of ["전투력계산", "대세블레이드"])
  for (const [kind, target] of [
    ["짧은 답", SHORT],
    ["긴 답", LONG],
  ])
    test(`320 ${name} ${kind}: 누른 뒤 답이 와도 흔들림 0, 답은 잡힌 자리 안 @regression`, async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 800 });
      await watchShifts(page);
      await page.goto(specUpListPath(name));
      const goal = page.getByRole("region", { name: "목표 전투력" });
      // Soft: without the room this fails too, and the run goes on to the shift it is for.
      await expect.soft(goal.getByText("목표를 넣으면 여기에 단계가 나와요.", { exact: true })).toBeVisible();
      await page.waitForLoadState("networkidle");
      await page.waitForTimeout(600);
      // The list's own line below the goal: where it sits before the press.
      const below = page.locator("p[role=status][tabindex='-1']").first();
      const top = await below.evaluate((el) => el.getBoundingClientRect().top + scrollY);

      await goal.getByRole("textbox", { name: "목표 전투력" }).fill(target);
      const mark = await shiftMark(page);
      await goal.getByRole("button", { name: "경로 찾기" }).click();
      const steps = goal.getByRole("list", { name: "효율 순으로 고른 경로" }).getByRole("listitem");
      await expect(steps.first()).toBeVisible();
      await page.waitForTimeout(800);
      // From the press to the answer: nothing moved, input or not.
      const answered = await shiftsSince(page, mark);
      expect(answered.all, `누른 뒤 흔들림 (${answered.moved})`).toBe(0);
      expect(await below.evaluate((el) => el.getBoundingClientRect().top + scrollY)).toBe(top);

      const more = goal.getByRole("button", { name: "단계 모두 보기" });
      if (target === LONG) {
        // Some steps in the room, the rest behind the button.
        const count = await steps.count();
        expect(count).toBeGreaterThan(0);
        expect(count).toBeLessThan(12);
        await expect(more).toBeVisible();
        // The tap grows the room: that move comes right after the user's own input (counted as input, not a shift).
        const tapped = await shiftMark(page);
        await more.click();
        await expect(steps).toHaveCount(12);
        // The button goes away on its own tap: focus is on the first step it showed, not lost to the page.
        await expect(steps.nth(count).getByRole("button").first()).toBeFocused();
        await page.waitForTimeout(400);
        const grown = await shiftsSince(page, tapped);
        expect(grown.quiet, `단추를 누른 뒤 입력 밖 흔들림 (${grown.moved})`).toBe(0);
        expect(await below.evaluate((el) => el.getBoundingClientRect().top + scrollY)).toBeGreaterThan(top);
      } else {
        await expect(more).toHaveCount(0);
      }
    });

// PM 총괄 P3 on #2211: a 재화 가치 chip asks the goal again. The grown list folds back on the tap itself (the user's
// input), so the new answer, coming later, lands in the held room: nothing moves outside the tap's input window.
for (const width of [320, 1280])
test(`${width} 펼친 긴 답에서 재화 가치 칩을 누르면 그 자리에서 접히고, 새 답이 와도 입력 밖 흔들림 0 @regression`, async ({ page }) => {
  await page.setViewportSize({ width, height: 800 });
  await watchShifts(page);
  await page.goto(specUpListPath("전투력계산"));
  const goal = page.getByRole("region", { name: "목표 전투력" });
  await goal.getByRole("textbox", { name: "목표 전투력" }).fill(LONG);
  await goal.getByRole("button", { name: "경로 찾기" }).click();
  const steps = goal.getByRole("list", { name: "효율 순으로 고른 경로" }).getByRole("listitem");
  const more = goal.getByRole("button", { name: "단계 모두 보기" });
  await more.click();
  await expect(steps).toHaveCount(12);
  await page.waitForTimeout(600);

  // The chip's answer comes late (past the tap's 500 ms input window), as a real one may: a list left grown would move
  // the page then, outside any input.
  const chipGoal = (url) => url.pathname === "/api/characters/spec-up/goal" && url.searchParams.has("freeCurrencies");
  await page.route(
    (url) => chipGoal(url),
    async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 900));
      await route.continue();
    },
  );
  const answered = page.waitForResponse((r) => chipGoal(new URL(r.url())));
  // The list's own line below the goal, on the page (not the viewport): it may be out of view, where no shift is counted.
  const below = page.locator("p[role=status][tabindex='-1']").first();
  const pageTop = () => below.evaluate((el) => el.getBoundingClientRect().top + scrollY);
  const tapped = await shiftMark(page);
  await page.getByRole("group", { name: "0골드로 셀 재료" }).getByRole("button", { name: "재련 책", exact: true }).click();
  // Right after the tap (in its input window), before the late answer.
  await page.waitForTimeout(200);
  const atTap = await pageTop();
  await answered;
  await page.waitForTimeout(300);
  // The late answer moves nothing below, in view or not.
  expect.soft(await pageTop(), "늦은 답에 아래 줄이 움직임").toBe(atTap);
  // Folded back into the held room, '단계 모두 보기' again (soft: a red run goes on to the shift it is for).
  await expect.soft(more).toBeVisible();
  expect.soft(await steps.count()).toBeLessThan(12);
  await page.waitForTimeout(800);
  const after = await shiftsSince(page, tapped);
  expect(after.quiet, `칩을 누른 뒤 입력 밖 흔들림 (${after.moved})`).toBe(0);
});

// PM-프론트 on #2211 @5d019fe6 (a): 갱신 reads the character again and the goal with it, later. The list folds on the
// press itself, so nothing moves outside its input window until the new answer is drawn.
for (const width of [320, 1280])
test(`${width} 펼친 긴 답에서 갱신을 누르면 그 자리에서 접히고, 새 답이 와도 입력 밖 흔들림 0 @regression`, async ({ page }) => {
  await page.setViewportSize({ width, height: 800 });
  await watchShifts(page);
  await page.goto(specUpListPath("전투력계산"));
  const goal = page.getByRole("region", { name: "목표 전투력" });
  await goal.getByRole("textbox", { name: "목표 전투력" }).fill(LONG);
  await goal.getByRole("button", { name: "경로 찾기" }).click();
  const steps = goal.getByRole("list", { name: "효율 순으로 고른 경로" }).getByRole("listitem");
  const more = goal.getByRole("button", { name: "단계 모두 보기" });
  await more.click();
  await expect(steps).toHaveCount(12);
  await page.waitForTimeout(600);

  const tapped = await shiftMark(page);
  await page.getByRole("button", { name: "갱신", exact: true }).click();
  await expect(page.getByText("갱신이 완료됐어요.", { exact: true })).toBeAttached();
  // Folded back into the held room on the press (soft: a red run goes on to the shift it is for).
  await expect.soft(more).toBeVisible();
  await page.waitForTimeout(800);
  const after = await shiftsSince(page, tapped);
  expect(after.quiet, `갱신을 누른 뒤 입력 밖 흔들림 (${after.moved})`).toBe(0);
});
