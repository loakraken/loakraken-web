// 스펙업 추천 순서 '점수 효율'(sort=KRAKEN, api #1222): 빈 보석 칸을 채우거나 채운 칸을 올리는 단계는 크라켄 점수가 그
// 보석을 어느 스킬에 넣는다고 보고 셈했는지 api의 문장(두 가지, PM 총괄 승인)을 단계 상세 카드에 그대로 보인다. 줄바꿈되고
// 말줄임이 없다(320). 문장은 경로 줄에서 오므로 카드가 열리는 첫 그림부터 있다(단계 상세를 기다리지 않음, 열린 뒤 아무것도
// 움직이지 않음). null인 단계와 다른 기준의 순서에는 없다. 목 '점수순서빈칸': 1단계 문장 A, 2단계 문장 B.
import { test, expect, characterPath, expectNoHorizontalOverflow } from "../support/fixtures.mjs";
import { watchShifts, shiftMark, shiftsSince } from "../support/shifts.mjs";

const A = "크라켄 점수는 이 보석을 테스트 스킬에 넣는다고 보고 셈해요.";
const B = "크라켄 점수는 남은 피해 보석 자리가 없어 이 보석의 기본 공격력 효과만 셈해요.";
const rule = (page) => page.getByRole("group", { name: "추천 순서 고르는 기준" });
const answer = (page) => page.getByRole("region", { name: "추천 순서", exact: true });
const row = (page, i) => answer(page).locator("tbody tr:not([data-collapsed])").nth(i);
const open = (page, i) => row(page, i).locator('[data-cell="target"]').getByRole("button").first().click();
const pathAsked = (sort) => (r) => r.url().includes("/api/characters/spec-up/path?") && new URL(r.url()).searchParams.get("sort") === sort;

async function krakenPath(page, name) {
  await page.goto(characterPath(name, "specup"));
  await expect(rule(page).getByRole("button", { name: "점수 효율" })).toBeVisible();
  const asked = page.waitForResponse(pathAsked("KRAKEN"));
  await rule(page).getByRole("button", { name: "점수 효율" }).click();
  await asked;
  await expect(answer(page).getByRole("table")).toHaveAccessibleName("추천 순서, 크라켄 점수 기준");
}

for (const width of [320, 1280])
  test(`${width}: 빈 보석 칸 단계의 카드에 점수가 셈한 기준 문장(A · B), 줄바꿈 · 말줄임 없음 · 열린 뒤 흔들림 0 @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await watchShifts(page);
    await krakenPath(page, "점수순서빈칸");
    for (const [i, sentence, other] of [[0, A, B], [1, B, A]]) {
      await open(page, i);
      const card = page.getByRole("dialog");
      await expect(card).toBeVisible();
      // Shifts count from the card's first frame (the note comes with the path row): nothing may move once it is open.
      const mark = await shiftMark(page);
      const note = card.getByText(sentence, { exact: true });
      await expect(note).toBeVisible();
      await expect(card).not.toContainText(other);
      // Read once, after the opening has finished (no starting style, its own finite animations done), so a note that
      // is cut or out of place while it opens is not passed by a retry that waits for it to settle.
      await expect(card).not.toHaveAttribute("data-starting-style");
      await card.evaluate((el) =>
        Promise.all(
          el
            .getAnimations({ subtree: true })
            .filter((a) => a.effect?.getComputedTiming().iterations !== Infinity)
            .map((a) => a.finished.catch(() => {}))
        )
      );
      // Wrapped inside the card, never cut (A37): no ellipsis, nothing scrolled away, inside the card's box.
      const fit = await note.evaluate((el) => {
        const box = el.getBoundingClientRect();
        const cardBox = el.closest('[role="dialog"]').getBoundingClientRect();
        const style = getComputedStyle(el);
        return {
          cut: el.scrollWidth > el.clientWidth + 1 || style.textOverflow === "ellipsis" || style.whiteSpace === "nowrap",
          inside: box.left >= cardBox.left - 0.5 && box.right <= cardBox.right + 0.5,
        };
      });
      expect(fit, "문장은 카드 안에서 줄바꿈, 말줄임 없음").toEqual({ cut: false, inside: true });
      await page.waitForTimeout(400);
      const shift = await shiftsSince(page, mark);
      expect(shift.all, `흔들림 (${shift.moved})`).toBe(0);
      await page.keyboard.press("Escape");
      await expect(card).toBeHidden();
    }
    if (width === 320) await expectNoHorizontalOverflow(page);
  });

test("문장이 null인 단계(같은 api의 다른 캐릭터)와 다른 기준의 순서에는 문장이 없다 @regression", async ({ page }) => {
  // The same dealer path, sort=KRAKEN, every krakenScoreNote null or absent.
  await krakenPath(page, "점수순서딜러");
  await open(page, 0);
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(page.getByRole("dialog")).not.toContainText("크라켄 점수는");
  await page.keyboard.press("Escape");
  // 점수순서빈칸 in 효율 우선 (sort=EFFICIENCY): the api sends the sentence on KRAKEN steps only.
  await page.goto(characterPath("점수순서빈칸", "specup"));
  await expect(answer(page).getByRole("table")).toHaveAccessibleName("추천 순서, 효율 우선 기준");
  await open(page, 0);
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(page.getByRole("dialog")).not.toContainText("크라켄 점수는");
});
