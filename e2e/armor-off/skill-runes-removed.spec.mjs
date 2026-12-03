// 2부 날(WEB_REMOVED_KINDS SKILL_RUNE, 공지 13608: 스킬 룬 삭제). 직업 상세의 스킬 카드는 '스킬별 트라이포드'로 룬 없이
// 트라이포드만, 셈 문장에도 룬 말이 없다. 표본이 짧을 때 자리표시 이름은 '스킬 · 트라이포드'. 흔들림 없음(320 · 1280).
import { test, expect } from "@playwright/test";
import { shiftsSince, watchShifts } from "../support/shifts.mjs";

const BLADE = `/stats/classes/${encodeURIComponent("블레이드")}`;

for (const width of [320, 1280])
  test(`${width}: 직업 상세의 스킬 카드에 룬이 없고 트라이포드는 그대로`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await watchShifts(page);
    await page.goto(BLADE);
    const card = page.getByRole("region", { name: "스킬별 트라이포드", exact: true });
    await expect(card.getByRole("heading", { level: 3 })).toHaveText(["1단계", "2단계", "3단계"]);
    await expect(card.getByText("이 스킬을 2레벨 이상 올린 캐릭터 486명으로 셌어요.", { exact: true })).toBeVisible();
    await expect(card).not.toContainText("룬");
    await expect(page.getByRole("region", { name: "스킬별 트라이포드 · 룬" })).toHaveCount(0);
    await expect(page.getByRole("region", { name: "스킬 채용", exact: true }).getByRole("listitem")).toHaveCount(3);
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(400);
    const { all, moved } = await shiftsSince(page, 0);
    expect(all, `흔들림 (${moved})`).toBe(0);
  });

test("표본이 짧을 때 자리표시는 '스킬 · 트라이포드'", async ({ page }) => {
  await page.goto(`${BLADE}?classEngraving=${encodeURIComponent("버스트")}&activeDays=7`);
  const upcoming = page.getByRole("list", { name: "표본이 모이면 보여 드릴 항목" });
  await expect(upcoming.getByRole("listitem").last()).toContainText("스킬 · 트라이포드");
  await expect(upcoming).not.toContainText("룬");
  // CARD is listed on this server too (removed-columns.spec): no 카드 세트 placeholder either.
  await expect(upcoming).not.toContainText("카드 세트");
  await expect(upcoming).toContainText("피해 증가 보석");
});
