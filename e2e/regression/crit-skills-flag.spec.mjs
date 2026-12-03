// 회귀(PM 총괄 11-30): 치적·뭉가·음돌의 '스킬별 치명타 적중률'은 CRIT_SPEED_SKILLS=on일 때만 보인다(어느 호스트든,
// 그 밖의 값은 모두 숨김 — PM-프론트, #2077). 도구가 꺼지면 함께 꺼진다. e2e 서버는 그 값을 on으로 띄우고(설정), 실행할 때
// CRIT_SPEED_SKILLS=off나 아무 값(yes 등)을 주면 영역도 목록도 없고 나머지 결과는 그대로다(계산 검증 통과 전 운영 모습).
import { test, expect } from "../support/fixtures.mjs";

const site = (process.env.SITE_URL ?? "").trim().toLowerCase();
// What the e2e server gets (playwright.config: this run's value, else "on").
const flag = (process.env.CRIT_SPEED_SKILLS ?? "on").trim().toLowerCase();
const tool = (process.env.CRIT_SPEED_TOOL ?? "").trim().toLowerCase();
const production = /^https?:\/\/(www\.)?loakraken\.gg(\/|:|$)/.test(site);
const toolOn = tool === "on" || (tool !== "off" && !production);
const hidden = !toolOn || flag !== "on";

test(`@flag 스킬별 치명타 적중률: ${hidden ? "스위치가 꺼지면 영역이 통째로 없음" : "평소에는 보임"} @regression`, async ({ page }) => {
  test.skip(!toolOn, "the crit-speed tool itself is off on this server");
  await page.goto("/tools/crit-speed");
  await page.getByRole("textbox", { name: "캐릭터 이름" }).fill("상세");
  await page.getByRole("button", { name: "계산하기" }).click();
  // The rest of the result is there either way.
  await expect(page.getByText(/규칙 crit-speed-v\d+/)).toBeVisible();
  await expect(page.getByRole("region", { name: "치명타 적중률", exact: true })).toBeVisible();
  const region = page.getByRole("region", { name: "스킬별 치명타 적중률" });
  const list = page.getByRole("table", { name: "스킬별 치명타 적중률" });
  if (!hidden) {
    await expect(region).toBeVisible();
    // One row a skill (K20 report; a row holds its own list of conditions, api #1189).
    await expect(list.locator("tbody > tr")).toHaveCount(4);
    return;
  }
  await expect(region).toHaveCount(0);
  await expect(list).toHaveCount(0);
  await expect(page.getByText("급소 찌르기")).toHaveCount(0);
});
