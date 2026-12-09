// A tab's own code held back as the character page loads (web #2571): React has attached to the page but cannot wake it
// until that code comes. Shared by the specs of presses made before the page wakes.
import { expect } from "./fixtures.mjs";

const TAB_CODE = "원정대 보기";

/** Holds every script chunk that carries the roster tab's own code until released (the page cannot wake without it). */
export const holdRosterChunk = (page) => holdChunk(page, TAB_CODE);

/** Holds every script chunk whose code has marker until released (a chunk the page needs to wake). */
export async function holdChunk(page, marker) {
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
    if (body.includes(marker)) {
      urls.push(route.request().url());
      await held;
    }
    // Sent as plain bytes, not as the fetched answer: that one may be let go while the chunk is held.
    await route.fulfill({ status: response.status(), headers: response.headers(), body }).catch(() => {});
  });
  return { release: () => release(), urls };
}

/** React has attached to the page (its root is made) and asked for the held chunk, and the page has not woken. */
export async function attachedNotAwake(page, hold) {
  await page.waitForFunction(() => Object.keys(document).some((k) => k.startsWith("__reactContainer")));
  await expect.poll(() => hold.urls.length, { message: "깨우는 데 필요한 조각을 잡아 둠" }).toBeGreaterThan(0);
  expect(await page.evaluate(() => !!window.__lkHydrated), "깨어나기 전").toBe(false);
}
