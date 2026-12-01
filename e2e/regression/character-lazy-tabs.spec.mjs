// 캐릭터 화면의 시뮬레이터 · 스펙업 · 길드 · 내실 · 아바타 탭 코드는 처음 쓸 때 온다: 첫 방문(전투
// 탭)이 받는 스크립트가 줄어든다. 탭에 마우스를 올리거나 초점이 가면 미리 받고, 첫 화면이 자리 잡은 뒤(불러오기 5초 뒤) 한가할 때 모두 받는다
// (데이터 절약 모드 · 2G는 빼고). 코드가 늦게 와도 탭 패널은 높이를 그대로 두고 오브를 보인다.
import { test, expect, gotoReady } from "../support/fixtures.mjs";

const NAME = "전투력계산";
const chunk = (r) => /\/_next\/static\/chunks\/.+\.js(\?|$)/.test(r.url());
const tabs = (page) => page.getByRole("navigation", { name: "캐릭터 정보 탭" });

/** Save-Data on: no idle fetch, so only a hover, focus or the tab itself brings the code. */
const saveData = (page) =>
  page.addInitScript(() => Object.defineProperty(navigator, "connection", { value: { saveData: true, effectiveType: "4g" } }));

test("첫 방문은 시뮬레이터 탭 코드를 받지 않고, 탭에 마우스를 올리면 받는다 @regression", async ({ page }) => {
  await saveData(page);
  await gotoReady(page, `/character/${encodeURIComponent(NAME)}`);
  await page.waitForLoadState("networkidle");
  const ahead = page.waitForRequest(chunk, { timeout: 5_000 });
  await tabs(page).getByRole("link", { name: "시뮬레이터", exact: true }).hover();
  await ahead;
  await tabs(page).getByRole("link", { name: "시뮬레이터", exact: true }).click();
  await expect(page.getByRole("combobox", { name: "투구 품질" })).toBeVisible();
});

test("한가할 때 받아 두어, 탭을 열 때 기다림(오브) 없이 바로 그린다 @regression", async ({ page }) => {
  await gotoReady(page, `/character/${encodeURIComponent(NAME)}`);
  await page.waitForLoadState("networkidle");
  // The idle fetch starts 5 s past the load event, within its 4 s idle cap.
  await page.waitForTimeout(9_500);
  await page.waitForLoadState("networkidle");
  // Any waiting panel drawn from now on is counted (a tab's own data loading has its own look).
  await page.evaluate(() => {
    window.__waited = 0;
    new MutationObserver((records) => {
      for (const r of records)
        for (const node of r.addedNodes)
          if (node instanceof Element && (node.matches('[class*="tabCodeLoading"]') || node.querySelector('[class*="tabCodeLoading"]')))
            window.__waited++;
    }).observe(document.body, { childList: true, subtree: true });
  });
  // A hover only starts fetching at the click, too late to skip the wait: no orb means the idle fetch brought the code.
  await tabs(page).getByRole("link", { name: "시뮬레이터", exact: true }).click();
  await expect(page.getByRole("combobox", { name: "투구 품질" })).toBeVisible();
  await tabs(page).getByRole("link", { name: "내실", exact: true }).click();
  await expect(page.getByRole("heading", { name: "내실 탭" })).toBeAttached();
  await tabs(page).getByRole("link", { name: "스펙업", exact: true }).click();
  await expect(page.getByRole("heading", { name: "스펙업 탭" })).toBeAttached();
  expect(await page.evaluate(() => window.__waited)).toBe(0);
});

test("코드가 늦게 와도 탭 패널은 화면 높이를 지키고 오브를 보인 뒤 탭을 그린다 @regression", async ({ page }) => {
  await saveData(page);
  await page.setViewportSize({ width: 360, height: 800 });
  await gotoReady(page, `/character/${encodeURIComponent(NAME)}`);
  await page.waitForLoadState("networkidle");
  // Every script asked for from now on comes 1.5 s late.
  await page.route((url) => /\/_next\/static\/chunks\/.+\.js(\?|$)/.test(url.href), async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1_500));
    await route.continue();
  });
  await tabs(page).getByRole("link", { name: "시뮬레이터", exact: true }).click();
  const waiting = page.locator('[class*="tabCodeLoading"]');
  await expect(waiting).toBeVisible();
  const panel = await waiting.evaluate((el) => el.closest('[class*="tabPanel"]').getBoundingClientRect().height);
  expect(panel).toBeGreaterThanOrEqual(800);
  await expect(page.getByRole("combobox", { name: "투구 품질" })).toBeVisible({ timeout: 15_000 });
  await expect(waiting).toHaveCount(0);
});
