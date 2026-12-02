// 회귀(Wave B #3): 목표 전투력 경로도 후보 목록처럼 1분마다 다시 읽는다(비용은 그때 시세). 조용히: 단추는 '경로 찾기' 그대로
// ('계산하는 중…' 아님), 보이는 경로는 남고 아무것도 움직이지 않는다. 실패한 뒤에는 다시 묻지 않는다.
import { test, expect, characterPath, specUpListPath } from "../support/fixtures.mjs";
import { shiftsSince, watchShifts } from "../support/shifts.mjs";

const isGoal = (url) => new URL(url).pathname === "/api/characters/spec-up/goal";

test("경로 찾기 답을 1분마다 조용히 다시 읽고, 실패하면 멈춤 @regression", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.clock.install();
  await watchShifts(page);
  let asked = 0;
  let slow = false;
  let fail = false;
  await page.route(
    (url) => isGoal(url.href),
    async (route) => {
      asked++;
      if (fail) return route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ ok: false, error: { code: "INTERNAL_ERROR", status: 500 } }) });
      if (slow) await new Promise((resolve) => setTimeout(resolve, 800));
      return route.continue();
    },
  );
  await page.goto(characterPath("스펙순서", "specup"));
  const goal = page.getByRole("region", { name: "목표 전투력" });
  await goal.getByRole("textbox", { name: "목표 전투력" }).fill("12400");
  await goal.getByRole("button", { name: "경로 찾기" }).click();
  const steps = goal.getByRole("list", { name: "효율 순으로 고른 경로" }).getByRole("listitem");
  await expect(steps).toHaveCount(3);
  expect(asked).toBe(1);

  // A minute on: asked again, held 800 ms — the button keeps its name, the path stays, nothing moves.
  slow = true;
  const mark = await page.evaluate(() => performance.now());
  await page.clock.runFor(61_000);
  await expect.poll(() => asked).toBe(2);
  await expect(goal.getByRole("button", { name: "경로 찾기" })).toBeVisible();
  await expect(goal.getByRole("button", { name: "계산하는 중…" })).toHaveCount(0);
  await expect(steps).toHaveCount(3);
  await page.waitForTimeout(1000);
  await expect(steps).toHaveCount(3);
  expect((await shiftsSince(page, mark)).all, "1분 새로 고침이 민 것").toBe(0);

  // A failed refresh stops the refreshes (as the list's).
  slow = false;
  fail = true;
  await page.clock.runFor(61_000);
  await expect.poll(() => asked).toBeGreaterThanOrEqual(3);
  const afterFailure = asked;
  await page.clock.runFor(130_000);
  await page.waitForTimeout(300);
  expect(asked, "실패 뒤 다시 묻지 않음").toBe(afterFailure);
});

// PM-프론트 P3 on #2251: a list the user expanded ('단계 모두 보기') has no held room, so the minute refresh leaves it
// alone (a new answer with other steps would resize it under the reader).
test("펼친 경로는 1분 새로 고침을 쉼 @regression", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.clock.install();
  let asked = 0;
  page.on("request", (r) => isGoal(r.url()) && asked++);
  await page.goto(specUpListPath("전투력계산"));
  const goal = page.getByRole("region", { name: "목표 전투력" });
  await goal.getByRole("textbox", { name: "목표 전투력" }).fill("13001");
  await goal.getByRole("button", { name: "경로 찾기" }).click();
  const steps = goal.getByRole("list", { name: "효율 순으로 고른 경로" }).getByRole("listitem");
  await goal.getByRole("button", { name: "단계 모두 보기" }).click();
  await expect(steps).toHaveCount(12);
  const before = asked;
  await page.clock.runFor(130_000);
  await page.waitForTimeout(300);
  expect(asked, "펼친 동안 다시 묻지 않음").toBe(before);
  await expect(steps).toHaveCount(12);
});
