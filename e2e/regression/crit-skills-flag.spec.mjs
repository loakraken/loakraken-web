// 회귀(PM 총괄 11-30): 치적·뭉가·음돌의 '스킬별 치명타 적중률'은 CRIT_SPEED_SKILLS로만 보인다. 운영 호스트에서는
// 숨기고(=on이 우선), 도구가 꺼지면 함께 꺼진다. 평소 실행(로컬 · CI · 스테이징)은 보이고, 웹 서버를 CRIT_SPEED_SKILLS=off
// (또는 SITE_URL=운영 호스트)로 띄우면 영역도 목록도 없고 나머지 결과는 그대로다(계산 검증 통과 전 운영 모습).
import { test, expect } from "../support/fixtures.mjs";

const site = (process.env.SITE_URL ?? "").trim().toLowerCase();
const flag = (process.env.CRIT_SPEED_SKILLS ?? "").trim().toLowerCase();
const tool = (process.env.CRIT_SPEED_TOOL ?? "").trim().toLowerCase();
const production = /^https?:\/\/(www\.)?loakraken\.gg(\/|:|$)/.test(site);
const toolOn = tool === "on" || (tool !== "off" && !production);
const hidden = !toolOn || flag === "off" || (flag !== "on" && production);

test(`@flag 스킬별 치명타 적중률: ${hidden ? "스위치가 꺼지면 영역이 통째로 없음" : "평소에는 보임"} @regression`, async ({ page }) => {
  test.skip(!toolOn, "the crit-speed tool itself is off on this server");
  await page.goto("/tools/crit-speed");
  await page.getByRole("textbox", { name: "캐릭터 이름" }).fill("상세");
  await page.getByRole("button", { name: "계산하기" }).click();
  // The rest of the result is there either way.
  await expect(page.getByText(/규칙 crit-speed-v\d+/)).toBeVisible();
  await expect(page.getByRole("region", { name: "치명타 적중률", exact: true })).toBeVisible();
  const region = page.getByRole("region", { name: "스킬별 치명타 적중률" });
  const list = page.getByRole("list", { name: "스킬별 치명타 적중률" });
  if (!hidden) {
    await expect(region).toBeVisible();
    await expect(list.getByRole("listitem")).toHaveCount(3);
    return;
  }
  await expect(region).toHaveCount(0);
  await expect(list).toHaveCount(0);
  await expect(page.getByText("급소 찌르기")).toHaveCount(0);
});
