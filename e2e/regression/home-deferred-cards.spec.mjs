// 홈 카드는 모든 폭에서 첫 화면 아래라서, 화면 가까이 올 때 그린다(home.module.css .deferred, content-visibility).
// 미리 잡아 둔 높이가 실제와 많이 다르면 그릴 때 높이가 바뀐다. 화면 위쪽 카드가 바뀌면 브라우저가 스크롤 위치를
// 고쳐(점프) 스크롤바가 튀고, 고치지 못하면 보이는 내용이 밀린다. CLS는 화면 밖 변화를 보지 못하므로, 스크롤할 때마다
// 스크롤 위치가 그대로인지와 화면 가운데 요소가 제자리인지를 직접 본다. 위→아래, 맨 아래→위, #news 바로 가기,
// 다른 페이지에 다녀온 뒤 뒤로 가기, 중간에서 새로고침.
import { test, expect } from "../support/fixtures.mjs";
import { watchShifts, shiftMark, shiftsSince } from "../support/shifts.mjs";

// The placeholders are a little under each card's real height (home.module.css): a card drawn above the screen grows
// the page there and the browser corrects the scroll position by the difference, keeping what is on screen still. A
// correction past this is a placeholder far from its card (the visible element must not move at all).
const MAX_JUMP = 200;

async function openHome(page, width, hash = "") {
  await page.setViewportSize({ width, height: 900 });
  await page.goto(`/${hash}`);
  await page.waitForFunction(() => window.__lkHydrated);
  await page.waitForTimeout(500);
}

// One step: scroll to y at once and let the first frame after it be drawn (cards near the screen are laid out in it).
// Then note the element in the middle of the screen, wait until every deferred card on screen has been drawn (not
// skipped by content-visibility: a stillness counted before that could end before the drawing moved anything), and then
// until the element and the scroll position have held still for STILL frames in a row (#2493: a fixed wait could read
// before a card was drawn on a slow runner); both within WAIT_MS. `drawn` false is a result too, which check() fails.
// Read how far that element moved on screen (what a reader sees) and how far the scroll position was corrected since
// the scroll (jump). A position cut back because the page got shorter at its bottom (clamped) is logged apart from a
// correction. Never still within WAIT_MS is a result too: `settled` false, which check() fails.
// The deferred cards (home.module.css .deferred > .column > *). content-visibility skips a card's contents, not the card:
// whether it has been drawn is asked of its first child.
const DEFERRED_CARDS = "[class*='deferred'] > [class*='column'] > *";
const STILL = 5;
const WAIT_MS = 3000;
const step = (page, y) =>
  page.evaluate(
    async ({ target, still, waitMs, selector }) => {
      const frame = () => new Promise((done) => requestAnimationFrame(() => done()));
      window.scrollTo({ top: target, behavior: "instant" });
      const asked = scrollY;
      await frame();
      await frame();
      const el = document.elementFromPoint(innerWidth / 2, innerHeight / 2);
      const top = () => (el?.isConnected ? el.getBoundingClientRect().top : null);
      const before = top() ?? 0;
      const start = performance.now();
      const cards = [...document.querySelectorAll(selector)];
      const onScreen = (card) => {
        const box = card.getBoundingClientRect();
        return box.bottom > 0 && box.top < innerHeight;
      };
      const undrawn = () => cards.some((card) => onScreen(card) && !(card.firstElementChild ?? card).checkVisibility({ contentVisibilityAuto: true }));
      let waited = 0;
      for (; undrawn() && performance.now() - start < waitMs; waited++) await frame();
      const drawn = !undrawn();
      let last = `${top()} ${scrollY}`;
      let held = 0;
      while (held < still && performance.now() - start < waitMs) {
        await frame();
        const now = `${top()} ${scrollY}`;
        held = now === last ? held + 1 : 0;
        last = now;
      }
      const after = top() ?? before;
      const max = document.documentElement.scrollHeight - innerHeight;
      const clamped = scrollY < asked && Math.abs(scrollY - max) < 1;
      return { y: Math.round(asked), jump: Math.round(scrollY - asked), clamped, moved: Math.round(after - before), cards: cards.length, drawn, waited, settled: held >= still };
    },
    { target: y, still: STILL, waitMs: WAIT_MS, selector: DEFERRED_CARDS },
  );

const bottom = (page) => page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
const screen = (page) => page.evaluate(() => innerHeight);

// A placeholder under its card's real height can only make the page grow, so the scroll position is only ever pushed
// forward. Pulled back (the page got shorter, often cut at its bottom: clamped) means a placeholder over its card.
const PULLED_BACK = -8;

function check(steps, name) {
  const moved = steps.filter((s) => Math.abs(s.moved) > 1);
  const jumps = steps.filter((s) => s.jump > MAX_JUMP || s.jump < PULLED_BACK);
  const undrawn = steps.filter((s) => !s.drawn);
  const restless = steps.filter((s) => !s.settled);
  console.log(`${name}: ${steps.map((s) => `${s.y}${s.jump ? `(${s.clamped ? "clamped" : "jump"} ${s.jump})` : ""}${s.moved ? `(moved ${s.moved})` : ""}${s.waited ? `(drawn +${s.waited}f)` : ""}`).join(" ")}`);
  expect(steps.filter((s) => !s.cards), `${name}: 미루는 카드를 찾지 못한 걸음`).toEqual([]);
  expect(undrawn, `${name}: ${WAIT_MS}ms 안에 화면의 카드가 그려지지 않은 걸음`).toEqual([]);
  expect(restless, `${name}: ${WAIT_MS}ms 안에 ${STILL}프레임 동안 멈추지 않은 걸음`).toEqual([]);
  expect(moved, `${name}: 화면 가운데 요소가 움직인 걸음`).toEqual([]);
  expect(jumps, `${name}: 스크롤 위치가 ${MAX_JUMP}px 넘게 밀리거나 ${-PULLED_BACK}px 넘게 당겨진 걸음`).toEqual([]);
}

// The draw check in step() can tell: at 360 the cards run far below the first screen, and at the top those are not
// drawn yet. (At 1440 the page is short enough that every card is drawn at once.)
test("360: 걸음의 그림 확인이 아직 그리지 않은 카드를 가려낸다 @regression", async ({ page }) => {
  await openHome(page, 360);
  const undrawn = await page.evaluate(
    (selector) => [...document.querySelectorAll(selector)].filter((card) => !(card.firstElementChild ?? card).checkVisibility({ contentVisibilityAuto: true })).length,
    DEFERRED_CARDS,
  );
  expect(undrawn, "맨 위에서 아직 그리지 않은 카드").toBeGreaterThan(0);
});

for (const width of [320, 360, 768, 1440]) {
  test(`${width}: 홈을 위→아래, 맨 아래→위로 스크롤해도 화면이 밀리거나 스크롤 위치가 튀지 않는다 @regression`, async ({ page }) => {
    await watchShifts(page);
    await openHome(page, width);
    let mark = await shiftMark(page);
    const stride = Math.round((await screen(page)) * 0.7);
    const down = [];
    for (let y = stride; y < (await bottom(page)) + stride; y += stride) down.push(await step(page, y));
    check(down, "위→아래");
    // Every card has been drawn now: their real heights on this data, beside the placeholders.
    console.log(`카드 높이: ${await page.evaluate(() => [...document.querySelectorAll("main aside > section, main [class*='column'] > section")].map((s) => `${s.getAttribute("aria-labelledby")} ${Math.round(s.getBoundingClientRect().height)}`).join(", "))}`);
    let shift = await shiftsSince(page, mark);
    expect(shift.all, `위→아래 흔들림 (${shift.moved})`).toBe(0);
    // From the very bottom at once (the cards on the way were never near the screen), then back up.
    await openHome(page, width);
    mark = await shiftMark(page);
    const up = [await step(page, await bottom(page))];
    for (let y = up[0].y - stride; y > -stride; y -= stride) up.push(await step(page, Math.max(0, y)));
    check(up, "맨 아래→위");
    shift = await shiftsSince(page, mark);
    expect(shift.all, `맨 아래→위 흔들림 (${shift.moved})`).toBe(0);
  });

  test(`${width}: #news로 바로 가면 공지 제목이 화면 위에 오고, 그 뒤 위로 스크롤해도 제자리다 @regression`, async ({ page }) => {
    await openHome(page, width, "#news");
    const heading = page.locator("#notice-heading");
    const top = () => heading.evaluate((el) => Math.round(el.getBoundingClientRect().top));
    const first = await top();
    expect(first, "공지 제목이 화면 안 위쪽").toBeGreaterThanOrEqual(0);
    expect(first).toBeLessThan(200);
    await page.waitForTimeout(600);
    expect(await top(), "잠시 뒤에도 같은 자리").toBe(first);
    const stride = Math.round((await screen(page)) * 0.7);
    const start = await page.evaluate(() => scrollY);
    const up = [];
    for (let y = start - stride; y > -stride; y -= stride) up.push(await step(page, Math.max(0, y)));
    check(up, "#news→위");
  });

  test(`${width}: 홈 중간에서 다른 페이지에 다녀와 뒤로 가면 같은 자리로 돌아온다 @regression`, async ({ page }) => {
    await watchShifts(page);
    // DIAG #2578 (zz-land): the page height timeline from load (rAF, entries on change only), kept across the client
    // move to /about and Back (same document).
    await page.addInitScript(() => {
      if (location.pathname !== "/") return;
      window.__zzH = [];
      let last = -1;
      const tick = () => {
        const h = document.documentElement?.scrollHeight ?? 0;
        if (h !== last) {
          window.__zzH.push([Math.round(performance.now()), h, Math.round(scrollY)]);
          last = h;
        }
        if (performance.now() < 60000) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    await openHome(page, width);
    const stride = Math.round((await screen(page)) * 0.7);
    const middle = Math.round((await bottom(page)) / 2);
    console.log(`[zz-land] ${width} middle ${middle} ${await page.evaluate(() => JSON.stringify({ t: Math.round(performance.now()), h: document.documentElement.scrollHeight, y: Math.round(scrollY), cards: [...document.querySelectorAll("main aside > section, main [class*='column'] > section")].map((s) => `${s.getAttribute("aria-labelledby")} ${Math.round(s.getBoundingClientRect().height)}`).join(", ") }))}`);
    for (let y = stride; y < middle; y += stride) await step(page, y);
    await step(page, middle);
    console.log(`[zz-land] ${width} leave ${await page.evaluate(() => JSON.stringify({ t: Math.round(performance.now()), h: document.documentElement.scrollHeight, y: scrollY, timeline: window.__zzH }))}`);
    // #2578: the element at the screen's centre before leaving, kept by its path from #home-main (Back draws the page
    // again, so it is a new node). After Back the same path is read: its top (±1px) and text, and a probe at its own
    // centre must land on it. Probing the screen's centre again flipped on a sub-pixel landing when that point was an
    // element's edge (Linux CI, 360: y 450 = the popular card's head row bottom, 410 + 40; 3 of 20 with every box and
    // the head row's height the same and no layout shift).
    const here = (path) =>
      page.evaluate((path) => {
        const root = document.querySelector("#home-main");
        let el;
        if (path) {
          el = root;
          for (const i of path) el = el?.children[i];
        } else {
          el = document.elementFromPoint(innerWidth / 2, innerHeight / 2);
          path = [];
          for (let n = el; n && n !== root; n = n.parentElement) path.unshift([...n.parentElement.children].indexOf(n));
        }
        if (!el) return { y: Math.round(scrollY), path, found: false };
        const r = el.getBoundingClientRect();
        const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return {
          y: Math.round(scrollY),
          path,
          found: true,
          text: el.textContent?.trim().slice(0, 30) ?? "",
          // In the page (the scroll position is checked on its own, within 8px).
          top: Math.round((r.top + scrollY) * 10) / 10,
          onIt: !!hit && el.contains(hit),
        };
      }, path);
    const before = await here();
    expect(before.found && before.path.length > 0, "화면 가운데 요소가 홈 본문 안").toBe(true);
    // Pressed where it is (a click through the locator would first scroll to the footer, and the page would be left
    // from there).
    await page.evaluate(() => document.querySelector('footer a[href="/about"]').click());
    await expect(page).toHaveURL(/\/about$/);
    await page.goBack();
    await expect(page.locator("#home-main")).toBeVisible();
    const mark = await shiftMark(page);
    await page.waitForTimeout(800);
    const after = await here(before.path);
    console.log(`뒤로 가기: ${JSON.stringify(before)} -> ${JSON.stringify(after)}`);
    console.log(`[zz-land] ${width} back ${await page.evaluate(() => JSON.stringify({ t: Math.round(performance.now()), h: document.documentElement.scrollHeight, y: scrollY, timeline: window.__zzH, cards: [...document.querySelectorAll("main aside > section, main [class*='column'] > section")].map((s) => `${s.getAttribute("aria-labelledby")} ${Math.round(s.getBoundingClientRect().height)}`).join(", ") }))}`);
    expect(Math.abs(after.y - before.y), "스크롤 위치").toBeLessThanOrEqual(8);
    expect(after.found, "화면 가운데 있던 요소가 같은 자리에 다시 있음").toBe(true);
    expect(after.text, "화면 가운데 내용").toBe(before.text);
    expect(Math.abs(after.top - before.top), "화면 가운데 요소의 페이지 안 위치").toBeLessThanOrEqual(1);
    expect(after.onIt, "그 요소의 가운데를 누르면 그 요소").toBe(true);
    const shift = await shiftsSince(page, mark);
    expect(shift.all, `돌아온 뒤 흔들림 (${shift.moved})`).toBe(0);
  });

  test(`${width}: 홈 중간에서 새로고침하면 그 자리가 흔들림 없이 다시 그려진다 @regression`, async ({ page }) => {
    await watchShifts(page);
    await openHome(page, width);
    const stride = Math.round((await screen(page)) * 0.7);
    const middle = Math.round((await bottom(page)) / 2);
    for (let y = stride; y < middle; y += stride) await step(page, y);
    await step(page, middle);
    const before = await page.evaluate(() => Math.round(scrollY));
    await page.reload();
    await page.waitForFunction(() => window.__lkHydrated);
    await page.waitForTimeout(800);
    // A reload draws every card at once (the root layout's script, lib/home/defer-script.ts), as before this change.
    await expect(page.locator("html")).toHaveAttribute("data-home-defer", "off");
    const after = await page.evaluate(() => Math.round(scrollY));
    console.log(`새로고침: ${before} -> ${after}`);
    expect(Math.abs(after - before), "스크롤 위치").toBeLessThanOrEqual(8);
    const shift = await shiftsSince(page);
    expect(shift.all, `새로고침 첫 로드 흔들림 (${shift.moved})`).toBe(0);
  });
}

// #2493 3: the deferral script is the root layout's, on a first load of the home only. A move inside the site to the
// home renders no script tag in the page: React does not run one it renders on the client (dev mode warned about it),
// and the home mounted after such a move does not defer its cards anyway (home.tsx).
// The script tags themselves: Next's page data (self.__next_f scripts) carries the same text as a string, not a tag.
const deferScripts = (page) =>
  page.evaluate(
    () => [...document.scripts].filter((s) => s.textContent.includes("data-home-defer") && !s.textContent.includes("__next_f")).length,
  );

test("홈 첫 로드에는 카드 미루기 스크립트가 하나 있고, 다른 페이지에서 홈으로 옮겨 오면 페이지 안에 스크립트가 생기지 않는다 @regression", async ({ page }) => {
  await page.goto("/");
  await page.waitForFunction(() => window.__lkHydrated);
  expect(await deferScripts(page), "홈 첫 로드의 스크립트 수").toBe(1);

  await page.goto("/about");
  await page.waitForFunction(() => window.__lkHydrated);
  expect(await deferScripts(page), "소개 첫 로드의 스크립트 수").toBe(0);
  // The site's own home link (in-app move: the root layout stays).
  await page.evaluate(() => document.querySelector('header a[href="/"]').click());
  await expect(page.locator("#home-main")).toBeVisible();
  expect(await deferScripts(page), "홈으로 옮겨 온 뒤의 스크립트 수").toBe(0);
  await expect(page.locator("html")).not.toHaveAttribute("data-home-defer");
});