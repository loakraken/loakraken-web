// 회귀(#2551): 스펙업 '적용해 보기'는 탭 링크(#2498)처럼 그 자리에서 시뮬레이터 탭으로 바뀐다. 보통 링크일 때는 누를 때마다
// 서버가 페이지를 다시 그렸고, 백엔드 답이 늦으면 그 그림이 조회 중 화면 길로 가서(구조가 다름) 캐릭터 화면 전체가 새로
// 만들어졌다. 그러면 '탭을 바꾸면 맨 위에서 시작'이 탭이 바뀐 것을 몰라 스크롤이 목록에서 누른 자리에 남았고, 320에서는 바닥글이
// 보이는 채로 시뮬레이터 답이 와 '바꾼 것' 목록이 생기며 바닥글이 밀렸다(spec-up-core-rows 320이 가끔 빨강). 여기서는 첫 답만
// 빠르고 그 뒤 답은 1.8초 늦은 이름(목 '나중느림…')으로 그 경우를 매번 만든다.
import { test, expect, characterPath, gotoReady, specUpListPath } from "../support/fixtures.mjs";

// A name no other spec reads: the mock counts searches by name, and only its first answer is quick.
const fresh = () => `나중느림${test.info().workerIndex}${Date.now().toString(36)}`;

for (const width of [320, 1280])
  test(`${width}: 늦은 서버 답에도 '적용해 보기'는 캐릭터 화면을 그대로 두고 시뮬레이터를 맨 위에서 연다 @regression`, async ({ page }) => {
    test.skip(test.info().project.name !== "desktop-1440", "한 번이면 된다(서버 동작, 너비는 이 시험이 정함)");
    await page.setViewportSize({ width, height: 900 });
    await gotoReady(page, `${characterPath(fresh(), "specup")}&sort=EFFICIENCY`);
    const table = page.getByRole("table", { name: /스펙업 후보/ });
    // Any row: this test is about the move, not the answer (the mock's generic list names parts this mock character's
    // simulator does not hold, so it asks nothing; spec-up-core-rows covers the request).
    const link = table.getByRole("link", { name: /시뮬레이터에서 적용해 보기$/ }).first();
    await expect(link).toBeVisible();
    const tabs = page.getByRole("navigation", { name: "캐릭터 정보 탭" });
    // The tab bar itself, held: the same node after the move means the character view was kept, not made anew.
    const bar = await tabs.elementHandle();
    // A server render of the page (the move itself, not a link's prefetch).
    const renders = [];
    page.on("request", (r) => {
      const h = r.headers();
      if ((r.isNavigationRequest() || h.rsc) && !h["next-router-prefetch"]) renders.push(r.url());
    });
    // Pressed where the list put it (below the first screen at 320): the simulator must still start at the top.
    await link.click();
    await expect(page).toHaveURL(/\?tab=simulator&try=/);
    await expect(tabs.getByRole("link", { name: "시뮬레이터", exact: true })).toHaveAttribute("aria-current", "page");
    // The simulator is up with the row's change in its history (초기화 open), both ways.
    const reset = page.getByRole("toolbar", { name: "입력 기록" }).getByRole("button", { name: "초기화" });
    await expect(reset).toBeVisible();
    await expect(reset).not.toHaveAttribute("aria-disabled", "true");
    expect.soft(await bar.evaluate((el) => el.isConnected), "캐릭터 화면이 새로 만들어짐").toBe(true);
    expect.soft(await page.evaluate(() => window.scrollY), "시뮬레이터는 맨 위에서 시작").toBe(0);
    expect.soft(renders, "서버가 페이지를 다시 그림").toEqual([]);
  });
/** Server renders of the page from now on (a move through the server, not a link's prefetch). */
function watchRenders(page) {
  const renders = [];
  page.on("request", (r) => {
    const h = r.headers();
    if ((r.isNavigationRequest() || h.rsc) && !h["next-router-prefetch"]) renders.push(r.url());
  });
  return renders;
}

/** Clicks a link into the simulator and checks it moved in place: the simulator tab with ?try=, the same character view. */
async function opensInPlace(page, link) {
  const tabs = page.getByRole("navigation", { name: "캐릭터 정보 탭" });
  const bar = await tabs.elementHandle();
  const renders = watchRenders(page);
  await link.click();
  await expect(page).toHaveURL(/\?tab=simulator&try=/);
  await expect(tabs.getByRole("link", { name: "시뮬레이터", exact: true })).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("toolbar", { name: "입력 기록" })).toBeVisible();
  expect.soft(await bar.evaluate((el) => el.isConnected), "캐릭터 화면이 새로 만들어짐").toBe(true);
  expect.soft(renders, "서버가 페이지를 다시 그림").toEqual([]);
}

// The two other ways into the simulator from the spec-up tab go the same way (code review on #2552). A quick name: the
// move through the server shows as its request, whichever way that render goes.
test("추천 순서의 '이 순서를 시뮬레이터에서 열기'도 그 자리에서 시뮬레이터로 @regression", async ({ page }) => {
  test.skip(test.info().project.name !== "desktop-1440", "한 번이면 된다(서버 동작)");
  await gotoReady(page, characterPath("스펙순서", "specup"));
  await expect(page.getByRole("table", { name: /^추천 순서, / })).toBeVisible();
  await opensInPlace(page, page.getByRole("link", { name: "이 순서를 시뮬레이터에서 열기" }));
});

test("목표 전투력의 '이 경로를 시뮬레이터에서 열기'도 그 자리에서 시뮬레이터로 @regression", async ({ page }) => {
  test.skip(test.info().project.name !== "desktop-1440", "한 번이면 된다(서버 동작)");
  await gotoReady(page, specUpListPath("전투력계산"));
  const goal = page.getByRole("region", { name: "목표 전투력" });
  await goal.getByRole("textbox", { name: "목표 전투력" }).fill("12450");
  await goal.getByRole("button", { name: "경로 찾기" }).click();
  await expect(goal).toContainText("9레벨 → 10레벨");
  await opensInPlace(page, goal.getByRole("link", { name: "이 경로를 시뮬레이터에서 열기" }));
});
