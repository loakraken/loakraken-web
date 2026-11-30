// 스킬별 치명타 적중률 (PM 총괄 11-30): the rows the crit-speed api already sends, one card a skill with the rate it
// lands at and how it is made. Behind CRIT_SPEED_SKILLS (on here, off on production until 계산 검증 passes the rows).
// Mock rows (synthetic numbers, the api's shape; observed 25.71 %): 급소 찌르기 back attack + tripod + node past the
// cap, 회전 베기 a tripod and a conditional one (not added), 돌진 nothing added, and a long-named head-attack skill
// capped at 80 (뭉툭한 가시).
import { test, expect, expectNoHorizontalOverflow } from "../support/fixtures.mjs";

const skills = (page) => page.getByRole("list", { name: "스킬별 치명타 적중률" });
const card = (page, name) => skills(page).getByRole("listitem").filter({ hasText: name });

async function calculate(page, name) {
  await page.goto("/tools/crit-speed");
  await page.getByRole("textbox", { name: "캐릭터 이름" }).fill(name);
  await page.getByRole("button", { name: "계산하기" }).click();
  await expect(page.getByText(/규칙 crit-speed-v\d+/)).toBeVisible();
}

for (const width of [320, 1280])
  test(`${width}: 스킬마다 적용 치명타 적중률과 더한 항목, 상한, 넣지 않은 조건부 트라이포드 @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await calculate(page, "상세");
    await expect(page.getByRole("region", { name: "스킬별 치명타 적중률" })).toBeVisible();
    await expect(skills(page).getByRole("listitem")).toHaveCount(4);
    // Back attack + tripod + node: 105.71 % capped at 100 %, each part named.
    const first = card(page, "급소 찌르기");
    await expect(first).toContainText("백 어택");
    await expect(first.locator("b")).toHaveText("100%");
    await expect(first).toContainText("기본 25.71% · 백 어택 +10% · 트라이포드 +40%(급소 공략) · 노드 +30%(적룡필살)");
    await expect(first).toContainText("합계 105.71%에서 상한 100%");
    // A conditional tripod is named, not added.
    const second = card(page, "회전 베기");
    await expect(second.locator("b")).toHaveText("37.71%");
    await expect(second).toContainText("조건이 붙어 넣지 않은 트라이포드: 결정타");
    await expect(second).not.toContainText("백 어택");
    // Nothing added: the observed rate alone.
    const third = card(page, "돌진");
    await expect(third.locator("b")).toHaveText("25.71%");
    await expect(third).toContainText("기본 25.71%");
    await expect(third).not.toContainText("상한");
    // A cap other than 100 (뭉툭한 가시's 80), on a long name that wraps inside its card.
    const long = card(page, "아주 긴 이름의 각성기");
    await expect(long).toContainText("헤드 어택");
    await expect(long.locator("b")).toHaveText("80%");
    await expect(long).toContainText("합계 85.71%에서 상한 80%");
    const fits = await long.evaluate((li) => {
      const r = li.getBoundingClientRect();
      return [...li.querySelectorAll("strong, b")].every((el) => el.getBoundingClientRect().right <= r.right + 1);
    });
    expect(fits, "긴 이름도 카드 안에서 줄바꿈, 적용 값은 카드 안").toBe(true);
    if (width === 320) await expectNoHorizontalOverflow(page);
  });

// Each row is built on the crit stat: when the api could not read it, no rows, one plain line instead (codex P2 on #2077).
test("치명 스탯을 읽지 못하면 스킬별 줄 대신 한 줄로 알린다 @regression", async ({ page }) => {
  await calculate(page, "치명못읽음");
  await expect(page.getByRole("region", { name: "치명타 적중률", exact: true })).toContainText("치명 스탯을 읽지 못해 치명타 적중률을 계산하지 않았어요.");
  const region = page.getByRole("region", { name: "스킬별 치명타 적중률" });
  await expect(region).toContainText("치명 스탯을 읽지 못해 스킬별 치명타 적중률도 보여 드리지 않아요.");
  await expect(skills(page)).toHaveCount(0);
  await expect(page.getByText("급소 찌르기")).toHaveCount(0);
});

test("스킬이 없으면 빈 목록 대신 한 줄로 알린다 @regression", async ({ page }) => {
  await calculate(page, "스킬없음");
  const region = page.getByRole("region", { name: "스킬별 치명타 적중률" });
  await expect(region).toContainText("레벨 2 이상인 스킬이 없어 스킬별로 보여 드릴 게 없어요.");
  await expect(skills(page)).toHaveCount(0);
});
