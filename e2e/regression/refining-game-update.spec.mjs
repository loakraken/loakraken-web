// 회귀: 2부 대비 스위치가 켜진 api가 재련 계산을 422 GAME_UPDATE_UNSUPPORTED로 멈추면, 일반 재련 · 상급 재련 · 특수 재련
// 돌파석 가치가 모두 이유를 한 문장으로 말하고 '다시 계산'을 두지 않는다(다시 물어도 같은 답). 맨 위 요약도 다시 시도를
// 말하지 않는다. 돌파석 가치는 시세 값이 나온 뒤 바꾼 재료 값만 422여도 이유를 말하고 숫자를 지운다. 320에서 넘치지 않는다.
// 웹 경로가 422를 그대로 넘기는 것은 단위 시험(refining-game-update)이 보고, 여기서는 화면만 본다.
import { test, expect, expectNoHorizontalOverflow, gotoReady } from "../support/fixtures.mjs";

const TITLE = "아직 계산하지 않아요";
const SENTENCE = "게임 업데이트로 재련 규칙이 바뀌어 아직 계산하지 않아요.";
const stopped = (route) =>
  route.fulfill({ status: 422, json: { ok: false, error: { code: "GAME_UPDATE_UNSUPPORTED", status: 422 } } });
const allTargets = (page) => page.getByRole("group", { name: "모든 부위 목표 단계" }).getByRole("button", { name: "+20" });
// The summary at the top says why too, and never points at a retry there is none of.
const topSummary = (page) => page.locator("section", { has: page.locator("#top-summary-heading") });

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 900 });
});

test("일반 재련이 422면 이유 한 문장, 다시 계산 없음 @regression", async ({ page }) => {
  await page.route("**/api/refining/plans", stopped);
  await gotoReady(page, "/tools/refining");
  await allTargets(page).click();
  const notice = page.getByRole("alert").filter({ hasText: SENTENCE });
  await expect(notice).toBeVisible();
  await expect(notice.getByText(TITLE, { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: /다시 계산$/ })).toHaveCount(0);
  await expect(topSummary(page)).toContainText(SENTENCE);
  await expect(topSummary(page)).not.toContainText("다시");
  await expectNoHorizontalOverflow(page);
});

test("상급 재련만 422면 이유와 합계에서 빠졌다는 말, 상급 다시 계산 없음 @regression", async ({ page }) => {
  await page.route((url) => url.pathname === "/api/refining/advanced-plans", stopped);
  const adv = JSON.stringify({ weapon: { current: 39, target: 40 } });
  await gotoReady(page, `/tools/refining?adv=${encodeURIComponent(adv)}`);
  await allTargets(page).click();
  await expect(page.getByRole("heading", { name: "필요 재료" })).toBeVisible();
  // The 상급 card's own line names what the total above leaves out.
  await expect(page.getByRole("alert").filter({ hasText: `${SENTENCE} 위 합계에는 상급 재련이 빠져 있어요.` })).toBeVisible();
  await expect(page.getByRole("button", { name: /다시 계산$/ })).toHaveCount(0);
  await expect(topSummary(page)).toContainText("게임 업데이트로");
  await expect(topSummary(page)).not.toContainText("다시");
  await expectNoHorizontalOverflow(page);
});

test("특수 재련 돌파석 가치가 422면 이유 한 문장, 다시 계산 없음 @regression", async ({ page }) => {
  await page.route("**/api/refining/special-stone-values", stopped);
  await gotoReady(page, "/tools/refining");
  const section = page.locator("section", { has: page.getByText("특수 재련 돌파석 가치", { exact: true }) });
  await section.scrollIntoViewIfNeeded();
  const notice = section.getByRole("alert");
  await expect(notice).toContainText(SENTENCE);
  await expect(notice.getByText(TITLE, { exact: true })).toBeVisible();
  await expect(section.getByRole("button", { name: /다시 계산$/ })).toHaveCount(0);
  await expectNoHorizontalOverflow(page);
});

test("특수 재련: 시세 값이 나온 뒤 바꾼 재료 값이 422면 이유를 말하고 숫자를 지운다 @regression", async ({ page }) => {
  // The market answer comes (era 1), then the api turns to the 2부 rules: the typed-price request gets the 422.
  await page.route("**/api/refining/special-stone-values", (route) =>
    route.request().postDataJSON()?.prices ? stopped(route) : route.continue(),
  );
  await gotoReady(page, "/tools/refining");
  const section = page.locator("section", { has: page.getByText("특수 재련 돌파석 가치", { exact: true }) });
  await section.scrollIntoViewIfNeeded();
  const first = section.locator("ol > li").first();
  const gold = /\d[\d,]*\.\d\sG/;
  await expect(first).toContainText(gold);
  await section.getByText("재료 값 바꾸기").click();
  await section.getByRole("textbox", { name: "운명의 파괴석 결정" }).pressSequentially("20", { delay: 50 });
  await expect(section.getByRole("alert")).toContainText(SENTENCE);
  await expect(section.getByRole("status")).toHaveText(TITLE);
  // The values made on the old rules are gone, not left under the reason.
  await expect(first).not.toContainText(gold);
  await expect(section.getByRole("button", { name: /다시 계산$/ })).toHaveCount(0);
});
