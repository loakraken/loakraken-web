// 회귀(#2243 리뷰, PM 총괄 12-02): 캐릭터 화면의 '불러오지 못했어요' 칸(QueryProblem)이 불러오는 줄 뒤에 늦게 와도 아래가
// 움직이지 않는다 — 불러오는 줄 · 문제 · 빈 줄이 문제 칸 높이로 잡아 둔 한 칸 안에 있다(#2229 모양). 통계 탭의 칭호 기록과
// 원정대 탭의 칭호를 본다. 원정대 캐릭터 목록은 캐릭터 답에 실려 와 브라우저에서 실패를 낼 수 없어 같은 칸만 쓴다.
import { test, expect, characterPath } from "../support/fixtures.mjs";
import { shiftMark, shiftsSince, watchShifts } from "../support/shifts.mjs";

/** The browser route's own failure shape (lib/character/client.ts getJson): no envelope, the error's code and status. */
const failure = { status: 502, contentType: "application/json", body: JSON.stringify({ ok: false, error: { code: "LOST_ARK_API_ERROR", status: 502 } }) };

test.use({ allowConsoleErrors: true });

/** Holds the titles answer until released, then fails it: the problem lands after the loading line is drawn. */
async function holdTitles(page) {
  let release;
  const held = new Promise((r) => (release = r));
  await page.route("**/api/characters/titles**", async (route) => {
    await held;
    await route.fulfill(failure);
  });
  return () => release();
}

/** The loading line drawn and settled: the shift mark and the panel's height then (below the fold a move is not counted, so the height is checked too). */
async function landsStill(page, region) {
  await expect(region.getByRole("status")).toContainText("칭호 기록을 불러오고 있어요.");
  await page.waitForTimeout(600);
  return { mark: await shiftMark(page), height: (await region.boundingBox()).height };
}

async function expectStill(page, region, before) {
  await page.waitForTimeout(600);
  const { all, moved } = await shiftsSince(page, before.mark);
  expect(all, `문제가 와서 흔들림 (${moved})`).toBe(0);
  expect((await region.boundingBox()).height, "문제가 와서 칸 높이가 바뀜").toBe(before.height);
}

for (const width of [320, 1280]) {
  test(`${width} 통계 탭 칭호 기록: 문제가 늦게 와도 흔들림 0 @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const release = await holdTitles(page);
    await watchShifts(page);
    await page.goto(characterPath("상세", "stats"));
    const region = page.getByRole("region", { name: "칭호 기록", exact: true });
    // At the top of the screen, so what is under it is in view (a move out of view is not counted).
    await region.evaluate((el) => el.scrollIntoView({ block: "start" }));
    const before = await landsStill(page, region);
    release();
    await expect(region.getByRole("alert")).toContainText("칭호 기록을 불러오지 못했어요");
    await expect(region.getByRole("button", { name: "다시 시도" })).toBeVisible();
    await expectStill(page, region, before);
  });

  // PM-프론트 #2249 gate: the room is problem-tall from the first paint, so a short list (one title) must keep it too,
  // or the content below is pulled up when the list lands.
  test(`${width} 원정대 탭 칭호: 한 줄 목록이 늦게 와도 흔들림 0 @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    let release;
    const held = new Promise((r) => (release = r));
    await page.route("**/api/characters/titles**", async (route) => {
      await held;
      const response = await route.fetch();
      const json = await response.json();
      json.envelope.data.titles = json.envelope.data.titles.slice(0, 1);
      await route.fulfill({ response, json });
    });
    await watchShifts(page);
    await page.goto(characterPath("상세", "siblings"));
    await page.getByRole("tab", { name: "칭호", exact: true }).click();
    const region = page.getByRole("region", { name: "원정대 칭호", exact: true });
    const before = await landsStill(page, region);
    release();
    await expect(region.getByRole("status")).toHaveCount(0);
    await expect(region.getByRole("listitem")).toHaveCount(1);
    await expectStill(page, region, before);
  });

  test(`${width} 원정대 탭 칭호: 문제가 늦게 와도 흔들림 0 @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const release = await holdTitles(page);
    await watchShifts(page);
    await page.goto(characterPath("상세", "siblings"));
    await page.getByRole("tab", { name: "칭호", exact: true }).click();
    const region = page.getByRole("region", { name: "원정대 칭호", exact: true });
    const before = await landsStill(page, region);
    release();
    await expect(region.getByRole("alert")).toContainText("칭호 기록을 불러오지 못했어요");
    await expectStill(page, region, before);
  });
}
