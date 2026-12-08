// 회귀(web #2576): 캐릭터 답이 늦어 화면이 나눠 그려지면(조회 중 화면이 먼저, 캐릭터 내용은 뒤에 따로), 페이지 틀은
// 먼저 깨어나고 캐릭터 내용은 그 뒤에 따로 깨어난다. 그 사이에 내용 쪽 코드(여기서는 원정대 탭의 코드)가 늦게 오면,
// 내용 안의 단추를 눌러도 아무 일도 없고 그 누름은 기억되지도 않아 사라졌다('칭호'를 눌러도 원정대 목록 그대로). 이제
// 내용이 깨어날 때까지 누른 것을 기억했다가, 깨어난 뒤 한 번만 다시 누른다.
import { test, expect, characterPath } from "../support/fixtures.mjs";

const TAB_CODE = "원정대 보기";
const LOADING = "캐릭터 정보를 조회하고 있어요";
// '느린답…' answers 1.8 s late (tests/mock/character-search.mjs), so the page goes by the loading screen and the
// character's content streams in after it. A new name per run: nothing of an earlier run is reused.
const slowName = () => `느린답깨기${test.info().workerIndex}${test.info().repeatEachIndex}${Date.now().toString(36)}`;

/** Holds every script chunk that carries the roster tab's own code until released (the content cannot wake without it). */
async function holdRosterChunk(page) {
  let release;
  const held = new Promise((r) => (release = r));
  const urls = [];
  await page.route("**/_next/static/chunks/*.js", async (route) => {
    let response;
    let body;
    // A fetched answer can be let go before it is read: fetch it again once, then pass the request on.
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

/**
 * The page's frame woke (its root effect ran), the content streamed in and asked for the held chunk: the window this
 * test is about. The tab sits after the held code in the content, so React has not reached it (no fiber on it).
 */
async function frameAwakeContentAsleep(page, hold, tab) {
  await page.waitForFunction(() => window.__lkHydrated === true);
  await tab.waitFor();
  await expect.poll(() => hold.urls.length, { message: "원정대 탭 조각을 잡아 둠" }).toBeGreaterThan(0);
  expect(await tab.evaluate((el) => Object.keys(el).some((k) => k.startsWith("__reactFiber"))), "캐릭터 내용은 아직 깨어나기 전").toBe(false);
}

/** Every click on the 칭호 tab, by whom: the person (trusted) or the replay (script). */
async function countTabClicks(page) {
  await page.addInitScript(() => {
    window.__tabClicks = [];
    document.addEventListener(
      "click",
      (e) => {
        if (e.target instanceof Element && e.target.closest('[role="tab"]')?.textContent?.trim() === "칭호")
          window.__tabClicks.push(e.isTrusted ? "person" : "script");
      },
      true,
    );
  });
  return () => page.evaluate(() => window.__tabClicks);
}

for (const width of [320, 1280])
  test(`나눠 그려진 캐릭터: 원정대 탭 조각이 늦게 오는 동안 누른 '칭호'가 깨어난 뒤 한 번 적용 @${width} @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const hold = await holdRosterChunk(page);
    const clicks = await countTabClicks(page);
    await page.goto(characterPath(slowName(), "siblings"), { waitUntil: "commit" });
    await expect(page.getByRole("status").filter({ hasText: LOADING }), "조회 중 화면이 먼저(나눠 그려짐)").toBeVisible();
    const tab = page.getByRole("tab", { name: "칭호", exact: true });
    await frameAwakeContentAsleep(page, hold, tab);
    await tab.click();
    hold.release();
    await expect(page.getByRole("region", { name: "원정대 칭호", exact: true })).toHaveCount(1);
    await expect(tab).toHaveAttribute("aria-selected", "true");
    expect(new URL(page.url()).searchParams.get("view"), "주소의 보기").toBe("titles");
    // The person's press, then one replay of it; nothing is left to press later.
    expect(await clicks(), "칭호 누름").toEqual(["person", "script"]);
    expect(await page.evaluate(() => (window.__lkEarlyClicks ?? []).length), "남은 누름").toBe(0);
  });
