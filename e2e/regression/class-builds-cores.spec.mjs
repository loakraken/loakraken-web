// 회귀(api #1283, PM 총괄 12-02 (b)): 직업 상세의 아크 그리드 코어 — 코어 조합 한 칸과 질서·혼돈 × 해·달·별 6칸, 같은
// 조건(기간·직업 각인·아이템 레벨)으로. 코어 이름을 읽은 표본으로만 세고 그 수를 말한다. 그 표본이 짧으면(COLLECTING)
// 0이 아니라 '표본이 모이면 보여요'. 조합은 한 줄('질서 A · B · C / 혼돈 D · E · F'), 빈 칸은 '없음', 모두 비면 '코어 없음'.
import { test, expect, gotoReady, expectNoHorizontalOverflow } from "../support/fixtures.mjs";
import { shiftsSince, watchShifts } from "../support/shifts.mjs";

const BLADE = `/stats/classes/${encodeURIComponent("블레이드")}`;
const SLOTS = ["질서의 해 코어", "질서의 달 코어", "질서의 별 코어", "혼돈의 해 코어", "혼돈의 달 코어", "혼돈의 별 코어"];

for (const width of [1280, 320])
  test(`${width} 직업 상세: 코어 조합과 칸별 코어, 읽은 표본 수 @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await watchShifts(page);
    await gotoReady(page, BLADE);
    const combos = page.getByRole("region", { name: "아크 그리드 코어 조합", exact: true });
    await expect(combos.getByRole("listitem")).toHaveCount(3);
    await expect(combos.getByRole("listitem").nth(0)).toContainText("질서 현란한 공격 · 불타는 일격 · 검기 / 혼돈 공격 · 일섬 · 웨이브");
    await expect(combos.getByRole("listitem").nth(1)).toContainText("질서 일격 · 웨이브 · 없음 / 혼돈 공격 · 없음 · 없음");
    await expect(combos.getByRole("listitem").nth(2)).toContainText("코어 없음");
    // Counted on the characters whose core names were read: said once, with the share of the sample.
    // N is the combinations' own known (the mock: 528 of 880 read), the number the counts are out of; no share.
    await expect(combos).toContainText("코어 이름을 읽은 캐릭터 528명으로 셌어요.");
    await expect(combos).not.toContainText("표본의");
    await expect(combos).toContainText("표본이 적은 항목 11명은 숨김");
    for (const title of SLOTS) {
      const slot = page.getByRole("region", { name: title, exact: true });
      await expect(slot.getByRole("listitem")).toHaveCount(2);
      // The core's own name only (the slot is the title).
      await expect(slot).not.toContainText(" 코어 : ");
    }
    await expect(page.getByRole("region", { name: "질서의 해 코어", exact: true }).getByRole("listitem").first()).toContainText("현란한 공격");
    // The long combination lines wrap in their box from the first paint on: nothing moves once the page is drawn.
    await page.waitForTimeout(600);
    expect((await shiftsSince(page)).all, "첫 로드 흔들림").toBe(0);
    if (width === 320) await expectNoHorizontalOverflow(page);
  });

for (const width of [1280, 320])
  test(`${width} 직업 상세: 코어 표본이 짧으면 칸마다 '표본이 모이면 보여요'(0이 아님) @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    // A week back: the class sample is enough, the read-core sample is not.
    await gotoReady(page, `${BLADE}?activeDays=7`);
    await expect(page.getByRole("region", { name: "각인 조합", exact: true })).toBeVisible();
    for (const title of ["아크 그리드 코어 조합", ...SLOTS]) {
      const card = page.getByRole("region", { name: title, exact: true });
      await expect(card).toContainText("표본이 모이면 보여요");
      await expect(card.getByRole("listitem")).toHaveCount(0);
      await expect(card).not.toContainText("0명");
    }
    if (width === 320) await expectNoHorizontalOverflow(page);
  });
