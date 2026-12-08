// 회귀(web #2571): 화면을 깨우는 데 필요한 조각(여기서는 원정대 탭의 코드)이 늦게 오면, React가 페이지에 붙은 뒤에도
// 깨어나기 전까지는 단추가 아무 일도 하지 않는다. 그동안 누른 단추를 기억했다가 깨어난 뒤 한 번 누르던 기록기가 React가
// 붙는 순간 멈춰서, 그 사이의 첫 누름이 사라졌다('칭호'를 눌러도 원정대 목록 그대로). 이제 기록기는 React가 페이지를 다
// 그린 순간까지 기억하고, 그 누름은 한 번만 다시 눌린다. 다 그린 뒤의 누름은 React의 것이라 기억하지 않는다.
import { test, expect, characterPath } from "../support/fixtures.mjs";

const TAB_CODE = "원정대 보기";

/** Holds every script chunk that carries the roster tab's own code until released (the page cannot wake without it). */
async function holdRosterChunk(page) {
  let release;
  const held = new Promise((r) => (release = r));
  const urls = [];
  await page.route("**/_next/static/chunks/*.js", async (route) => {
    let response;
    let body;
    // A fetched answer can be let go before it is read (seen 1 in 20): fetch it again once, then pass the request on.
    for (let tries = 0; body === undefined && tries < 2; tries++) {
      try {
        response = await route.fetch();
        body = await response.text();
      } catch {
        body = undefined;
      }
    }
    if (body === undefined) {
      await route.continue().catch(() => {});
      return;
    }
    if (body.includes(TAB_CODE)) {
      urls.push(route.request().url());
      await held;
    }
    // Sent as plain bytes, not as the fetched answer: that one may be let go while the chunk is held.
    await route.fulfill({ status: response.status(), headers: response.headers(), body }).catch(() => {});
  });
  return { release: () => release(), urls };
}

/** React has attached to the page (its root is made) and asked for the held chunk, and the page has not woken. */
async function attachedNotAwake(page, hold) {
  await page.waitForFunction(() => Object.keys(document).some((k) => k.startsWith("__reactContainer")));
  await expect.poll(() => hold.urls.length, { message: "원정대 탭 조각을 잡아 둠" }).toBeGreaterThan(0);
  expect(await page.evaluate(() => !!window.__lkHydrated), "깨어나기 전").toBe(false);
}

/** Every click on the favourite toggle, by whom: the person (trusted) or the replay (script). */
async function countStarClicks(page) {
  await page.addInitScript(() => {
    window.__starClicks = [];
    document.addEventListener(
      "click",
      (e) => {
        if (e.target instanceof Element && e.target.closest("button[aria-pressed]")?.getAttribute("aria-label")?.startsWith("즐겨찾기"))
          window.__starClicks.push(e.isTrusted ? "person" : "script");
      },
      true,
    );
  });
  return () => page.evaluate(() => window.__starClicks);
}

for (const width of [320, 1280])
  test(`원정대 탭: 조각이 늦게 오는 동안 누른 '칭호'가 깨어난 뒤 한 번 적용 @${width} @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const hold = await holdRosterChunk(page);
    await page.goto(characterPath("상세", "siblings"), { waitUntil: "commit" });
    const tab = page.getByRole("tab", { name: "칭호", exact: true });
    await tab.waitFor();
    await attachedNotAwake(page, hold);
    await tab.click();
    hold.release();
    await page.waitForFunction(() => window.__lkHydrated);
    await expect(page.getByRole("region", { name: "원정대 칭호", exact: true })).toHaveCount(1);
    await expect(tab).toHaveAttribute("aria-selected", "true");
    expect(new URL(page.url()).searchParams.get("view"), "주소의 보기").toBe("titles");
  });

// A toggle shows a press counted twice: pressed once it is on, twice it is off again.
test("즐겨찾기: 조각이 늦게 오는 동안 한 번 누르면 깨어난 뒤 켜짐(두 번 눌리지 않음) @320 @regression", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 900 });
  const hold = await holdRosterChunk(page);
  const clicks = await countStarClicks(page);
  await page.goto(characterPath("상세", "siblings"), { waitUntil: "commit" });
  const star = page.getByRole("button", { name: "즐겨찾기", exact: true });
  await star.waitFor();
  await attachedNotAwake(page, hold);
  await star.click();
  hold.release();
  await page.waitForFunction(() => window.__lkHydrated);
  const on = page.getByRole("button", { name: "즐겨찾기 해제", exact: true });
  await expect(on).toHaveAttribute("aria-pressed", "true");
  // The person's press, then one replay of it (the queue is emptied as the page wakes, so no later one can come).
  expect(await clicks(), "즐겨찾기 누름").toEqual(["person", "script"]);
});

test("즐겨찾기: 깨어난 뒤 한 번 누르면 한 번만 바뀜 @320 @regression", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 900 });
  const clicks = await countStarClicks(page);
  await page.goto(characterPath("상세", "siblings"));
  await page.waitForFunction(() => window.__lkHydrated);
  await page.getByRole("button", { name: "즐겨찾기", exact: true }).click();
  const on = page.getByRole("button", { name: "즐겨찾기 해제", exact: true });
  await expect(on).toHaveAttribute("aria-pressed", "true");
  // Only the person's press: nothing is remembered once the page woke, so nothing is replayed.
  expect(await clicks(), "즐겨찾기 누름").toEqual(["person"]);
  expect(await page.evaluate(() => (window.__lkEarlyClicks ?? []).length), "깨어난 뒤 기억한 누름").toBe(0);
});
