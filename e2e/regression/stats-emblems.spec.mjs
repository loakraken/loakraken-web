// 회귀(Wave C #19, api #697 · #1291, PM 총괄 12-02): 통계 '휘장' 탭 — 확인한 캐릭터 중 그 휘장을 장착한 캐릭터의 비율.
// 이름이 없어 공식 아이콘으로만, 5명 미만 휘장은 숨김 줄 하나(합 비율), 표본이 짧으면 참고값, 서버와 기간 조건만 쓴다.
// 첫 HTML에 들어 있어 첫 로드 흔들림 0. 스위치(EMBLEM_STATS)가 꺼진 서버는 armor-off/emblems-off.spec.
import { test, expect, gotoReady, expectNoHorizontalOverflow } from "../support/fixtures.mjs";
import { shiftsSince, watchShifts } from "../support/shifts.mjs";

const list = (page) => page.getByRole("list", { name: "휘장 장착 비율" });

for (const width of [320, 1280])
  test(`${width}: 휘장 탭 — 아이콘 · 비율 · 수, 숨김 줄, 요약, 첫 로드 흔들림 0 @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await watchShifts(page);
    await gotoReady(page, "/stats?tab=emblems");
    await expect(page.getByRole("tab", { name: "휘장", selected: true })).toBeVisible();
    await expect(list(page).getByRole("listitem")).toHaveCount(5);
    const first = list(page).getByRole("listitem").first();
    // No name in the official profile: the icon, named by its rank.
    await expect(first.getByRole("img", { name: "1위 휘장" })).toHaveCount(1);
    await expect(first).toContainText("43.33%");
    await expect(first).toContainText("520명");
    await expect(page.getByText("휘장 5종 · 확인한 캐릭터 1,200명 · 휘장 없음 240명")).toBeVisible();
    await expect(page.getByText(/공식 정보에는 휘장 이름이 없어 아이콘으로만 보여 드려요\. 한 캐릭터가 휘장을 여러 개 달 수 있어/)).toBeVisible();
    await expect(page.getByText("장착 캐릭터가 5명 미만인 휘장은 숨겼어요 · 숨긴 휘장 비율 합 0.58%.")).toBeVisible();
    await expect(page.getByText(/표본 30명 미만이라 참고값/)).toHaveCount(0);
    await page.waitForTimeout(600);
    const { all, moved } = await shiftsSince(page);
    expect(all, `첫 로드 흔들림 (${moved})`).toBe(0);
    if (width === 320) await expectNoHorizontalOverflow(page);
  });

test("짧은 표본은 참고값, 휘장이 없으면 빈 문장, 다른 조건은 쓰지 않는다고 말한다 @regression", async ({ page }) => {
  await gotoReady(page, `/stats?tab=emblems&server=${encodeURIComponent("아만")}`);
  await expect(list(page).getByRole("listitem")).toHaveCount(2);
  await expect(page.getByText(/표본 30명 미만이라 참고값\./)).toBeVisible();
  await gotoReady(page, `/stats?tab=emblems&server=${encodeURIComponent("니나브")}`);
  await expect(page.getByText("아직 확인한 휘장이 없어요.")).toBeVisible();
  await expect(page.getByText(/숨겼어요/)).toHaveCount(0);
  await gotoReady(page, "/stats?tab=emblems&role=SUPPORT");
  await expect(page.getByText(/휘장은 서버와 기간 조건만 써요\./)).toBeVisible();
});
