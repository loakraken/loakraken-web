// 회귀(#2437): 캐릭터 첫 로드. 백엔드가 150ms 안에 답하면 첫 HTML에 내용이 바로 오고(조회 중 화면 없음),
// 늦으면 조회 중 화면을 먼저 보낸 뒤 같은 요청의 답으로 내용을 채운다. 어느 길이든 캐릭터 조회는 한 번이다.
import { test, expect, characterPath, gotoReady } from "../support/fixtures.mjs";

const MOCK = `http://127.0.0.1:${process.env.E2E_MOCK_PORT ?? 3201}`;
const searches = async (request, name) => ((await (await request.get(`${MOCK}/__counts`)).json())[name] ?? 0);
const LOADING = "캐릭터 정보를 조회하고 있어요";
// A name no other spec reads, so the count is this test's alone. '느린답…' answers 1.8 s late (tests/mock).
const fresh = (prefix) => `${prefix}셸${test.info().workerIndex}${Date.now().toString(36)}`;

test.describe("캐릭터 첫 로드 셸 @regression", () => {
  test.beforeEach(() => test.skip(test.info().project.name !== "desktop-1440", "한 번이면 된다(서버 동작)"));

  test("빠른 답: 첫 HTML에 내용이 있고 조회 중 화면이 없다, 조회는 한 번", async ({ page, request }) => {
    const name = fresh("빠른");
    const html = await (await request.get(characterPath(name))).text();
    // Soft: on develop's code (the red run) this fails, and the counts below still run and say what develop does.
    expect.soft(html, "조회 중 화면").not.toContain("aria-busy=\"true\"");
    expect(html).toContain("<h1");
    expect(await searches(request, name), "서버 렌더 한 번 = 조회 한 번").toBe(1);
    await page.goto(characterPath(name));
    await expect(page.locator("main h1")).toBeVisible();
    await page.waitForLoadState("networkidle");
    // The browser load is one more server render (the 2nd count); hydration reuses its answer, no client refetch.
    expect(await searches(request, name), "브라우저로 한 번 열기 = 서버 렌더의 조회 한 번만").toBe(2);
  });

  test("느린 답: 조회 중 화면을 먼저 보내고, 같은 요청의 답으로 내용을 채운다, 조회는 한 번", async ({ page, request }) => {
    const name = fresh("느린답");
    const html = await (await request.get(characterPath(name))).text();
    expect(html, "조회 중 화면이 먼저").toContain("aria-busy=\"true\"");
    expect(html.indexOf("aria-busy=\"true\""), "내용은 조회 중 화면 뒤에").toBeLessThan(html.lastIndexOf("<h1"));
    expect(await searches(request, name), "서버 렌더 한 번 = 조회 한 번(대기 뒤 다시 부르지 않는다)").toBe(1);
    await page.goto(characterPath(name), { waitUntil: "commit" });
    await expect(page.getByRole("status").filter({ hasText: LOADING })).toBeVisible();
    await expect(page.locator("main h1")).toBeVisible({ timeout: 10_000 });
    await expect(page.locator("main[aria-busy]")).toHaveCount(0);
    await page.waitForLoadState("networkidle");
    expect(await searches(request, name), "브라우저로 한 번 열기 = 서버 렌더의 조회 한 번만").toBe(2);
  });

  // PM 총괄 12-07: 기다리는 것은 캐릭터 답뿐이다. 순위가 늦어도(목 '순위늦음': 1.5초) 캐릭터가 빠르면 조회 중 화면 없이 첫
  // HTML에 내용이 오고, 순위 패널은 나중에 스스로 채운다.
  test("빠른 캐릭터 · 늦은 순위: 조회 중 화면 없이 첫 HTML에 내용, 순위는 나중에", async ({ page, request }) => {
    const started = Date.now();
    const html = await (await request.get(characterPath("순위늦음"))).text();
    const took = Date.now() - started;
    expect(html, "조회 중 화면").not.toContain("aria-busy=\"true\"");
    expect(html).toContain("<h1");
    // The page did not wait for the rank (1.5 s late; the server's own rank wait is 1 s).
    expect(took, "첫 HTML까지").toBeLessThan(900);
    await page.goto(characterPath("순위늦음"));
    await expect(page.locator("main h1")).toBeVisible();
    const rank = page.getByRole("region", { name: "순위", exact: true });
    await expect(rank.getByText(/\d위$/).first()).toBeVisible({ timeout: 10_000 });
  });

  // PM 총괄 12-07: 다른 화면에서 넘어올 때 답이 늦으면, 누른 뒤 100ms 안에 위쪽 진행 막대가 뜨고 그동안 이전 화면이 남으며,
  // 답이 오면 캐릭터 화면으로 바뀐다.
  test("느린 답으로 넘어오기: 진행 막대가 100ms 안에 뜨고, 답이 오면 화면이 바뀐다", async ({ page }) => {
    const name = fresh("느린답");
    await gotoReady(page, "/rankings");
    await page.evaluate(() => {
      window.__pressAt = null;
      window.__barAt = null;
      document.addEventListener("keydown", (event) => {
        if (event.key === "Enter" && window.__pressAt === null) window.__pressAt = performance.now();
      }, true);
      const bar = document.querySelector("[data-nav-pending]");
      new MutationObserver(() => {
        if (bar.hasAttribute("data-pending") && window.__barAt === null) window.__barAt = performance.now();
      }).observe(bar, { attributes: true });
    });
    await page.getByRole("button", { name: "캐릭터 검색" }).first().click();
    const box = page.getByRole("combobox", { name: "캐릭터 이름" });
    await box.fill(name);
    await box.press("Enter");
    await expect.poll(() => page.evaluate(() => window.__barAt), { message: "진행 막대" }).not.toBeNull();
    const { pressAt, barAt } = await page.evaluate(() => ({ pressAt: window.__pressAt, barAt: window.__barAt }));
    expect(barAt - pressAt, "누른 뒤 진행 막대까지(ms)").toBeLessThan(100);
    // The old page is still there while the answer is on its way (1.8 s late).
    await expect(page).toHaveURL(/\/rankings/);
    await page.waitForURL(/\/character\//, { timeout: 20_000 });
    await expect(page.locator("main h1")).toBeVisible({ timeout: 20_000 });
    await expect(page.locator("main[aria-busy]")).toHaveCount(0);
  });

  // 없는 캐릭터: 빠르든 늦든 오늘과 같은 안내(늦으면 조회 중 화면을 거쳐서).
  for (const [label, name, slow] of [["빠른", "미존재", false], ["느린", "느린답미존재", true]])
    test(`${label} 없는 캐릭터 답도 같은 안내를 보인다`, async ({ page }) => {
      await page.goto(characterPath(name), { waitUntil: "commit" });
      if (slow) await expect(page.getByRole("status").filter({ hasText: LOADING })).toBeVisible();
      await expect(page.getByText("이름을 한 번 더 확인하고 다시 검색해 볼까요?")).toBeVisible({ timeout: 10_000 });
      await expect(page.locator("main[aria-busy]")).toHaveCount(0);
    });
});
