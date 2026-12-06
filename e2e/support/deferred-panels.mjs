// #2435: the character panels drawn late on phones (content-visibility: auto, detail.module.css) — the reading position
// when a reader lands low on the page without drawing the panels above (a jump, a restored scroll, a fast flick) and
// then scrolls back up. Shared by the Chromium spec (regression/) and the WebKit one (webkit/).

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
