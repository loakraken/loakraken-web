// zz (not committed): #2578 diag. The 360 Back test, logging what sits at the screen centre and the popular card's
// head/section/list boxes, the page width and the card's state, before and on every frame for 1000 ms after Back.
import { test, expect } from "../support/fixtures.mjs";

const probe = () => {
  const el = document.elementFromPoint(innerWidth / 2, innerHeight / 2);
  const sec = document.querySelector('section[aria-labelledby="popular-heading"]');
  const head = sec?.firstElementChild;
  const tabs = sec?.querySelector('[role="group"]');
  const list = sec?.querySelector("ol");
  const r = (n) => (n ? (({ top, height, width }) => [Math.round(top), Math.round(height), Math.round(width)])(n.getBoundingClientRect()) : null);
  return {
    y: Math.round(scrollY),
    at: el ? `${el.tagName.toLowerCase()}.${String(el.className).slice(0, 24)}` : null,
    text: el?.textContent?.trim().slice(0, 30) ?? "",
    sec: r(sec), head: r(head), tabs: r(tabs), list: r(list),
    cw: document.documentElement.clientWidth, iw: innerWidth,
    short: sec?.getAttribute("data-short"), defer: document.documentElement.getAttribute("data-home-defer"),
    cv: sec ? sec.checkVisibility({ contentVisibilityAuto: true }) : null,
    headVis: head ? getComputedStyle(head).visibility : null,
  };
};

test("zz-2578 360 back diag", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 900 });
  await page.goto("/");
  await page.waitForFunction(() => window.__lkHydrated);
  await page.waitForTimeout(500);
  const stride = 630;
  const middle = Math.round((await page.evaluate(() => document.documentElement.scrollHeight - innerHeight)) / 2);
  for (let y = stride; y < middle; y += stride) {
    await page.evaluate((t) => window.scrollTo({ top: t, behavior: "instant" }), y);
    await page.waitForTimeout(150);
  }
  await page.evaluate((t) => window.scrollTo({ top: t, behavior: "instant" }), middle);
  await page.waitForTimeout(600);
  const before = await page.evaluate(probe);
  await page.evaluate(() => document.querySelector('footer a[href="/about"]').click());
  await expect(page).toHaveURL(/\/about$/);
  await page.evaluate((fn) => {
    window.__zzLog = [];
    window.__zzShifts = [];
    // Every layout shift from here on (Back included), with what moved: would the spec's shift count have seen it?
    new PerformanceObserver((list) => {
      for (const e of list.getEntries())
        window.__zzShifts.push({
          t: Math.round(e.startTime),
          v: Math.round(e.value * 1e5) / 1e5,
          input: e.hadRecentInput,
          src: e.sources.map((s) => `${s.node?.nodeName ?? "?"}:${(s.node?.textContent ?? "").trim().slice(0, 16)} ${Math.round(s.previousRect.top)}->${Math.round(s.currentRect.top)} h${Math.round(s.previousRect.height)}->${Math.round(s.currentRect.height)}`),
        });
    }).observe({ type: "layout-shift" });
    const p = new Function(`return (${fn})()`);
    const t0 = performance.now();
    const tick = () => {
      if (location.pathname === "/") window.__zzLog.push({ t: Math.round(performance.now() - t0), ...p() });
      if (performance.now() - t0 < 4000) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }, probe.toString());
  await page.goBack();
  await expect(page.locator("#home-main")).toBeVisible();
  await page.waitForTimeout(800);
  const after = await page.evaluate(probe);
  // Undefined if Back loaded a new document (the frame log lived in the old one).
  const log = (await page.evaluate(() => window.__zzLog)) ?? [];
  const shifts = (await page.evaluate(() => window.__zzShifts)) ?? [];
  console.log(`[zz-2578] frames ${log.length} shifts ${JSON.stringify(shifts)}`);
  // The head row's height on every frame (PM-프론트): any frame unlike the first after Back is printed.
  const heads = [...new Set(log.map((f) => f.head?.[1]))];
  console.log(`[zz-2578] head heights seen ${JSON.stringify(heads)} before ${before.head?.[1]}`);
  const same = after.text === before.text;
  console.log(`[zz-2578] ${same ? "SAME" : "DIFF"} before ${JSON.stringify(before)}`);
  console.log(`[zz-2578] ${same ? "SAME" : "DIFF"} after ${JSON.stringify(after)}`);
  if (!same) {
    // Only the frames where something changed, to keep the log short.
    let last = "";
    for (const f of log) {
      const key = JSON.stringify({ ...f, t: 0 });
      if (key !== last) console.log(`[zz-2578f] ${JSON.stringify(f)}`);
      last = key;
    }
  }
});
