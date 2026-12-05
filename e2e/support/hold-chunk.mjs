// Reloads 숙제 체크 with its own code held until the loading shell has been painted (codex #2383 P3-2), so the
// browser always restores the scroll onto that short shell, as on a slow connection, instead of a race with a
// warm chunk. Shared by homework-reload-scroll and homework-views.
import { expect } from "./fixtures.mjs";

/** Two animation frames: what was set has been painted. */
export const frames = (page) => page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));

/**
 * Finds the 숙제 체크 page's own code (the chunk with its hero copy) as the page loads. Call before the first load;
 * the returned function waits for it and gives its URL.
 */
export function findChunk(page) {
  let url = null;
  page.on("response", async (response) => {
    if (url || !/\/_next\/static\/chunks\/.*\.js(\?|$)/.test(response.url())) return;
    const text = await response.text().catch(() => "");
    if (text.includes("원정대 주간 레이드와 골드")) url = response.url();
  });
  return async () => {
    await expect.poll(() => url, { message: "숙제 체크 코드 조각" }).not.toBeNull();
    return url;
  };
}

/**
 * Holds that chunk from now on; `release()` lets it through. Await `release.expectCaught()` before releasing: it
 * checks the hold really caught the chunk once (a dev rebuild can change the chunk's URL, and the hold would
 * then miss without a word).
 */
export async function holdChunk(page, url) {
  let release;
  let hits = 0;
  const gate = new Promise((resolve) => (release = resolve));
  await page.route(url, async (route) => {
    hits += 1;
    await gate;
    await route.continue();
  });
  // Polled: the page's code may be asked for only after hydration (next/dynamic, ssr: false), after the shell shows.
  release.expectCaught = () => expect.poll(() => hits, { message: "붙잡은 페이지 코드 요청 수" }).toBe(1);
  return release;
}

/** Reloads with the page's code held until the loading shell has been painted, then lets it through. */
export async function reloadHeld(page, url) {
  const release = await holdChunk(page, url);
  await page.reload({ waitUntil: "commit" });
  await expect(page.getByText("숙제 체크를 불러오고 있어요.")).toBeVisible();
  await frames(page);
  await release.expectCaught();
  release();
}
