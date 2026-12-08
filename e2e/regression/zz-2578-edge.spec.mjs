// zz (not committed): #2578 forced edge. At 360, scroll so the popular card's head row bottom edge sits on the screen
// centre (the CI landing y 1869), then leave and come Back. Old probe: the element at the screen centre, before vs after.
// New probe (the PR's): the same element found again by its path under #home-main, its top in the page (±1px), its
// text, and a probe at its own centre. Logs exact (unrounded) boxes so a sub-pixel landing shows.
import { test, expect } from "../support/fixtures.mjs";

const read = (path) => {
  const root = document.querySelector("#home-main");
  const centre = document.elementFromPoint(innerWidth / 2, innerHeight / 2);
  const old = centre ? `${centre.tagName.toLowerCase()}.${String(centre.className).split(" ")[0]} ${(centre.textContent ?? "").trim().slice(0, 30)}` : null;
  let el;
  if (path) {
    el = root;
    for (const i of path) el = el?.children[i];
  } else {
    el = centre;
    path = [];
    for (let n = el; n && n !== root; n = n.parentElement) path.unshift([...n.parentElement.children].indexOf(n));
  }
  const head = document.querySelector('section[aria-labelledby="popular-heading"]')?.firstElementChild;
  const hb = head?.getBoundingClientRect();
  const r = el?.getBoundingClientRect();
  const hit = r ? document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) : null;
  return {
    y: scrollY,
    old,
    path,
    found: !!el,
    text: el?.textContent?.trim().slice(0, 30) ?? "",
    top: r ? r.top + scrollY : null,
    onIt: !!(el && hit && el.contains(hit)),
    headTop: hb?.top,
    headBottom: hb?.bottom,
  };
};

test("zz-2578 edge 360", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 900 });
  await page.goto("/");
  await page.waitForFunction(() => window.__lkHydrated);
  await page.waitForTimeout(500);
  const middle = Math.round((await page.evaluate(() => document.documentElement.scrollHeight - innerHeight)) / 2);
  for (let y = 630; y < middle; y += 630) {
    await page.evaluate((t) => window.scrollTo({ top: t, behavior: "instant" }), y);
    await page.waitForTimeout(150);
  }
  // Bring the head row near the centre, let the cards draw, then put its bottom edge exactly on the centre.
  for (let i = 0; i < 3; i++) {
    await page.evaluate(() => {
      const head = document.querySelector('section[aria-labelledby="popular-heading"]').firstElementChild;
      window.scrollTo({ top: scrollY + head.getBoundingClientRect().bottom - innerHeight / 2, behavior: "instant" });
    });
    await page.waitForTimeout(300);
  }
  const before = await page.evaluate(read);
  await page.evaluate(() => document.querySelector('footer a[href="/about"]').click());
  await expect(page).toHaveURL(/\/about$/);
  await page.goBack();
  await expect(page.locator("#home-main")).toBeVisible();
  await page.waitForTimeout(800);
  const after = await page.evaluate(read, before.path);
  const oldSame = after.old === before.old;
  const newPass = after.found && after.text === before.text && Math.abs(after.top - before.top) <= 1 && after.onIt;
  console.log(`[zz-2578e] OLD ${oldSame ? "SAME" : "FLIP"} NEW ${newPass ? "PASS" : "FAIL"} before ${JSON.stringify(before)} after ${JSON.stringify(after)}`);
});
