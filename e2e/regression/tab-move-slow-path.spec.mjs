// 회귀(#2506): 캐릭터 화면에서 다른 탭으로 가면 포커스가 새 탭 제목으로 가야 하는데, CI에서 10번에 1번쯤 가지 않았다
// (scroll-top.spec.mjs:7). 탭 이동은 서버가 페이지를 다시 그리는데, 캐릭터와 순위가 150ms 안에 오면 바로 그린 화면,
// 늦으면 불러오는 화면을 거친 화면을 보낸다. 첫 로드와 탭 이동이 서로 다른 길로 가면 화면의 틀이 달라져 캐릭터 화면이
// 통째로 새로 만들어지고(펼친 것 · 입력한 것도 사라짐), 새로 만들어진 화면은 처음 들어온 것으로 보아 포커스를 옮기지 않았다.
// 목의 '순위둘째늦음…'은 첫 순위 요청에 바로, 그 뒤(탭 이동)에는 0.4초 늦게 답해 탭 이동만 느린 길로 보낸다.
import { test, expect, characterPath, gotoReady } from "../support/fixtures.mjs";

test("탭 이동이 불러오는 화면 쪽 길로 가도 캐릭터 화면은 그대로이고 포커스는 새 탭 제목으로 간다 @regression", async ({ page }, info) => {
  // Its own name per run: the mock counts rank asks per name.
  // One name per run on the shared mock: a name another run already opened would take the slow path on load too and pass
  // on broken code (code review P3 on #2511). The worker, repeat and retry, plus the time, never repeat.
  const name = `순위둘째늦음${info.workerIndex}${info.repeatEachIndex}${info.retry}${Date.now()}`;
  await gotoReady(page, characterPath(name));
  const skip = page.getByRole("link", { name: "본문으로 건너뛰기" });
  await expect(skip).toBeAttached();
  // The character view's own root (the skip link's parent): the same node after the move, or the view was made anew.
  await skip.evaluate((link) => (link.parentElement.dataset.kept = "before"));
  await page.getByRole("navigation", { name: "캐릭터 정보 탭" }).getByRole("link", { name: /스킬/ }).click();
  await expect(page).toHaveURL(/tab=skills/);
  await expect(page.getByRole("heading", { name: "스킬 탭" })).toBeFocused();
  expect(await skip.evaluate((link) => link.parentElement.dataset.kept ?? "new"), "캐릭터 화면이 새로 만들어지지 않음").toBe("before");
});
