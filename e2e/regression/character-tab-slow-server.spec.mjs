// 회귀(#2498): 캐릭터 화면에서 탭을 바꾸면 서버가 페이지를 다시 그린다. 백엔드 답이 150ms 안에 오면 서버는 내용을
// 바로 그리고, 늦으면 조회 중 화면 길로 그린다. 두 길의 페이지 모양이 달라, 탭을 바꿀 때 길이 바뀌면 브라우저가 캐릭터
// 화면 전체를 새로 만들었다. 그러면 이미 본 탭 표시를 잃어 통계 탭의 기록 선이 다시 그려졌다(charts-draw-once가 5번에
// 1번쯤 빨강). 여기서는 첫 답만 빠르고 그 뒤 답은 1.8초 늦은 이름(목 '나중느림…')으로 그 경우를 매번 만든다.
import { test, expect, characterPath, gotoReady } from "../support/fixtures.mjs";

// A name no other spec reads: the mock counts searches by name, and only its first answer is quick.
const fresh = () => `나중느림${test.info().workerIndex}${Date.now().toString(36)}`;

/** Draw/grow parts inside `root` and how many of their transitions run now. */
const parts = (root) =>
  root.evaluate((el) => {
    const list = [...el.querySelectorAll(".k-draw, .k-grow, .k-grow-x")];
    return {
      count: list.length,
      running: list.reduce((n, part) => n + part.getAnimations().filter((a) => a.playState === "running").length, 0),
    };
  });

test("늦은 서버 답으로 탭을 바꿔도 캐릭터 화면은 그대로: 다른 탭에 갔다 오면 기록 선이 다시 그려지지 않는다 @regression", async ({ page }) => {
  test.skip(test.info().project.name !== "desktop-1440", "한 번이면 된다(서버 동작)");
  await page.setViewportSize({ width: 1280, height: 900 });
  await gotoReady(page, characterPath(fresh(), "stats"));
  const panel = page.locator("main");
  // The first showing draws, then comes to rest.
  await expect.poll(async () => (await parts(panel)).count).toBeGreaterThan(0);
  await expect.poll(async () => (await parts(panel)).running, { timeout: 3000 }).toBe(0);
  const tabs = page.getByRole("navigation", { name: "캐릭터 정보 탭" });
  // The tab bar itself, held: the same node after both switches means the character view was kept, not made anew.
  const bar = await tabs.elementHandle();
  // Each switch is a server render that now answers 1.8 s late.
  await tabs.getByRole("link", { name: "스킬", exact: true }).click();
  await expect(page).toHaveURL(/\?tab=skills$/);
  await tabs.getByRole("link", { name: "통계", exact: true }).click();
  await expect(page).toHaveURL(/\?tab=stats$/);
  await expect.poll(async () => (await parts(panel)).count).toBeGreaterThan(0);
  expect((await parts(panel)).running, "통계 탭으로 돌아옴: 다시 그려짐").toBe(0);
  expect(await bar.evaluate((el) => el.isConnected), "탭을 바꾸는 동안 캐릭터 화면이 새로 만들어짐").toBe(true);
});
