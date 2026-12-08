// 회귀: 2부 대비 스위치가 켜진 api가 재련 계산을 422 GAME_UPDATE_UNSUPPORTED로 멈추면, 일반 재련 · 상급 재련 · 특수 재련
// 돌파석 가치가 모두 이유를 한 문장으로 말하고 '다시 계산'을 두지 않는다(다시 물어도 같은 답). 320에서 가로로 넘치지 않는다.
// 웹 경로가 422를 그대로 넘기는 것은 단위 시험(refining-game-update)이 보고, 여기서는 화면만 본다.
import { test, expect, expectNoHorizontalOverflow, gotoReady } from "../support/fixtures.mjs";

const TITLE = "아직 계산하지 않아요";
const SENTENCE = "게임 업데이트로 재련 규칙이 바뀌어 아직 계산하지 않아요.";
const stopped = (route) =>
  route.fulfill({ status: 422, json: { ok: false, error: { code: "GAME_UPDATE_UNSUPPORTED", status: 422 } } });
const allTargets = (page) => page.getByRole("group", { name: "모든 부위 목표 단계" }).getByRole("button", { name: "+20" });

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
