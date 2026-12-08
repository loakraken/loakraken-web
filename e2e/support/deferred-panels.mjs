// #2435: the character panels drawn late on phones (content-visibility: auto, detail.module.css) — the reading position
// when a reader lands low on the page without drawing the panels above (a jump, a restored scroll, a fast flick) and
// then scrolls back up. Shared by the Chromium spec (regression/) and the WebKit one (webkit/).

/**
 * 희소 is not ranked: its rank panel holds the ranked boxes until the answer says so (one retry, about a second), then
 * is 700px shorter. At the page's end that moves the page under the reader whatever the deferral does, so the checks
 * start once it has come.
 */
export const rankSettled = (page) =>
  page.getByRole("region", { name: "순위" }).getByText("아직 순위 집계에 들어가지 않은 캐릭터예요.").waitFor({ state: "attached" });

/** Panels still waiting to be drawn (their heading skipped by content-visibility), by title. */
export const undrawn = (page) =>
  page.evaluate(() =>
    [...document.querySelectorAll("#character-main section[data-defer]")]
      .filter((panel) => {
        const head = panel.querySelector("h2");
        return head && !head.checkVisibility({ contentVisibilityAuto: true });
      })
      .map((panel) => panel.getAttribute("aria-label")),
  );

/**
 * Jumps straight to the page's end (nothing above is drawn on the way), then scrolls back to the top 300 px at a
 * time. At each step the element in the middle of the screen must move by exactly the distance scrolled: a panel
 * above that is drawn now and turns out taller or shorter than its given height must not move what the reader sees.
 * Returns the steps where it moved otherwise ({ step, by, at }) and the panels left undrawn after the jump.
 */
export async function jumpThenClimb(page) {
  await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  const left = await undrawn(page);
  const moved = await page.evaluate(async () => {
    const frames = () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
    const out = [];
    for (let step = 0; step < 80 && scrollY > 0; step += 1) {
      const probe = document.elementFromPoint(innerWidth / 2, innerHeight / 2);
      if (!probe) break;
      const before = probe.getBoundingClientRect().top;
      const by = Math.min(300, scrollY);
      scrollBy(0, -by);
      await frames();
      await frames();
      const drift = Math.round(probe.getBoundingClientRect().top - before - by);
      if (Math.abs(drift) > 1) out.push({ step, by: drift, at: probe.closest("section")?.getAttribute("aria-label") ?? probe.tagName });
    }
    return out;
  });
  return { left, moved };
}

/** Scrolls down 300 px at a time (as a finger does, drawing what passes) until the panel `title` is near the top. */
export async function scrollDownTo(page, title) {
  const target = await page.evaluate((name) => {
    const panel = document.querySelector(`#character-main section[aria-label="${name}"]`);
    return Math.round(panel.getBoundingClientRect().top + scrollY) + 40;
  }, title);
  for (let y = 0; y < target; y += 300) {
    await page.evaluate((to) => scrollTo(0, to), Math.min(y + 300, target));
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  }
}

/**
 * The page's own panel crossing a line 300 px down the screen and where its top is: what the reader was looking at.
 * Also the scroll offset, and whether this document is the one marked by `mark` (a page kept whole by the browser's
 * back cache would restore trivially).
 */
export const readingSpot = (page) =>
  page.evaluate(() => {
    const line = 300;
    const panel = [...document.querySelectorAll("#character-main section[aria-label]")]
      .filter((section) => !section.parentElement.closest("section[aria-label]"))
      .find((section) => {
        const box = section.getBoundingClientRect();
        return box.top <= line && box.bottom > line;
      });
    return {
      panel: panel?.getAttribute("aria-label") ?? null,
      top: panel ? Math.round(panel.getBoundingClientRect().top) : null,
      y: Math.round(scrollY),
      marked: !!window.__deferMark,
    };
  });

/** Panels above `title` (ending at or before its top) still waiting to be drawn, by title. */
export const undrawnAbove = (page, title) =>
  page.evaluate((name) => {
    const reading = document.querySelector(`#character-main section[aria-label="${name}"]`);
    if (!reading) return [];
    const top = reading.getBoundingClientRect().top;
    return [...document.querySelectorAll("#character-main section[data-defer]")]
      .filter((panel) => panel !== reading && panel.getBoundingClientRect().bottom <= top + 1)
      .filter((panel) => {
        const head = panel.querySelector("h2");
        return head && !head.checkVisibility({ contentVisibilityAuto: true });
      })
      .map((panel) => panel.getAttribute("aria-label"));
  }, title);

/** Marks this document (readingSpot tells a page rebuilt on return from the same one kept). */
export const mark = (page) => page.evaluate(() => (window.__deferMark = true));
