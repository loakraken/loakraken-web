// #2415 — 통계 조건 막대에서 고른 레벨이 주소에서 온 반대쪽 범위 값과 맞지 않으면, 고른 값이 남고 반대쪽 값은 버린다.
// 예전에는 막대가 고른 값을 보이는 동안 요청은 두 값 모두 없이 나갔거나(프록시가 뒤집힌 쌍을 버림), api가 최소를
// 1,640으로 읽어 400을 돌려줬다. 막대 · 주소 · 요청이 같은 조건을 말하는지 본다.
import { test, expect, gotoReady, chooseOption } from "../support/fixtures.mjs";

const level = (page) => page.getByRole("form", { name: "통계 조건" }).getByRole("combobox", { name: "레벨" });
// The address is read value by value (#2419): a pattern like /itemLevelMin=1750/ also matches 17500.
const address = (page) => new URL(page.url()).searchParams;
const summary = (page, match) =>
  page.waitForRequest((r) => r.url().includes("/api/stats/summary?") && match(new URL(r.url()).searchParams));

test("주소의 최대 1,700 위로 최소 1,750을 고르면 1,750으로 묻고 최대는 버린다 @regression", async ({ page }) => {
  await gotoReady(page, "/stats?itemLevelMin=1680&itemLevelMax=1700");
  await expect(level(page)).toContainText("1680 이상");
  const asked = summary(page, (p) => p.get("itemLevelMin") === "1750");
  await chooseOption(page, level(page), "1750 이상");
  expect(new URL((await asked).url()).searchParams.get("itemLevelMax"), "요청에 남은 최대값").toBeNull();
  await expect.poll(() => address(page).get("itemLevelMin")).toBe("1750");
  expect(address(page).get("itemLevelMax"), "주소에 남은 최대값").toBeNull();
  await expect(level(page)).toContainText("1750 이상");
});

test("주소의 1,600 ~ 1,620에서 최소를 1,640(전체)으로 바꾸면 1,640 아래 최대도 버린다 @regression", async ({ page }) => {
  await gotoReady(page, "/stats?itemLevelMin=1600&itemLevelMax=1620");
  await expect(level(page)).toContainText("1600 이상");
  const asked = summary(page, (p) => !p.has("itemLevelMin"));
  await chooseOption(page, level(page), "1640 이상");
  expect(new URL((await asked).url()).searchParams.get("itemLevelMax"), "요청에 남은 최대값(api는 최소를 1,640으로 읽어 400)").toBeNull();
  await expect.poll(() => [...address(page).keys()].filter((key) => key.startsWith("itemLevel"))).toEqual([]);
  await expect(level(page)).toContainText("1640 이상");
});
