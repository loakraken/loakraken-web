// #2419 — 캐릭터 랭킹 · 효율 랭킹에서 넣은 레벨이 주소에서 온 최대값과 맞지 않으면, 넣은 값이 남고 최대값은 버린다
// (통계 조건 막대는 #2418). 예전에는 칸이 1,750을 보이는 동안 요청에 1,750 · 1,700이 함께 나가 프록시가 둘 다 버렸다.
// 통계 전투력 칸은 입력이 멈추고 400ms 뒤에 적용되는데, 그 사이 고른 탭이 주소와 화면에 남는지도 본다.
import { test, expect, gotoReady } from "../support/fixtures.mjs";

const address = (page) => new URL(page.url()).searchParams;
const asked = (page, path, match) =>
  page.waitForRequest((r) => {
    const url = new URL(r.url());
    return url.pathname === path && match(url.searchParams);
  });

for (const [board, open, path] of [
  ["캐릭터 랭킹", "/rankings?", "/api/rankings"],
  ["효율 랭킹", "/rankings?type=bracelets&", "/api/rankings/efficiency"],
])
  test(`${board}: 주소의 최대 1,700 위로 레벨 1,750을 넣으면 1,750으로 묻고 최대는 버린다 @regression`, async ({ page }) => {
    await gotoReady(page, `${open}itemLevelMin=1680&itemLevelMax=1700`);
    const level = page.getByRole("textbox", { name: "아이템 레벨 이상" });
    await expect(level).toHaveValue("1680");
    const request = asked(page, path, (p) => p.get("itemLevelMin") === "1750");
    await level.fill("1750");
    const sent = new URL((await request).url()).searchParams;
    expect(sent.get("itemLevelMax"), "요청에 남은 최대값").toBeNull();
    await expect.poll(() => address(page).get("itemLevelMin")).toBe("1750");
    expect(address(page).get("itemLevelMax"), "주소에 남은 최대값").toBeNull();
    await expect(level).toHaveValue("1750");
  });

test("통계: 전투력을 넣고 400ms 안에 탭을 바꿔도 바꾼 탭이 주소와 화면에 남는다 @regression", async ({ page }) => {
  // The page's timers move only when the test moves them (#2422 review): the tab is surely picked before the 400 ms
  // apply, on any runner, so develop (the apply of the typed render, with its old tab) cannot pass by being slow.
  await page.clock.install();
  await gotoReady(page, "/stats");
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1_000));
  await page.getByRole("textbox", { name: "전투력 최소" }).fill("2000");
  await page.getByRole("tab", { name: "서버" }).click();
  await expect(page.getByRole("tab", { name: "서버", selected: true })).toBeVisible();
  expect(address(page).get("tab"), "탭을 고른 뒤 주소의 탭").toBe("servers");
  expect(address(page).get("combatPowerMin"), "늦은 적용 전").toBeNull();
  // The summary is asked on every tab: it waits for the late apply whichever tab it writes.
  const request = asked(page, "/api/stats/summary", (p) => p.get("combatPowerMin") === "2000");
  await page.clock.runFor(500);
  await request;
  expect(address(page).get("combatPowerMin")).toBe("2000");
  // Before #2419 the late apply wrote the tab of the moment it was typed: the address went back to the first tab.
  expect(address(page).get("tab"), "주소의 탭").toBe("servers");
  await expect(page.getByRole("tab", { name: "서버", selected: true })).toBeVisible();
});
