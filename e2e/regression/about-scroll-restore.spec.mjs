// 소개(/about) 중간에서 새로고침하거나 다른 페이지에 다녀와 뒤로 가면 보던 자리로 돌아온다 (#2512).
// 브라우저는 화면 안의 한 요소를 기준으로 자리를 지키고(스크롤 앵커), 새로고침 때는 그 요소의 저장된 자리로 페이지를
// 되돌린다. 기준이 된 요소가 그때 나타나며 20px 올라오는 중이면 그만큼 어긋난 자리로 돌아왔다(320·360에서 13~21px
// 위). 근거 그림의 흐르는 선(2.8초마다 되풀이)이 기준이 되면, 새로 연 페이지에서 선이 처음 자리부터 다시 흘러 떠날 때
// 선이 있던 만큼 어긋났다(320에서 45~54px 위). 스크롤 직후 새로고침(나타나는 중)과, 다 나타난 뒤 새로고침, 다른
// 페이지에 다녀와 뒤로 가기를 본다.
import { test, expect } from "../support/fixtures.mjs";
import { watchShifts, shiftsSince } from "../support/shifts.mjs";

async function openAbout(page, width) {
  await page.setViewportSize({ width, height: 900 });
  await page.goto("/about");
  await page.waitForFunction(() => window.__lkHydrated);
  await page.evaluate(() => document.fonts.ready);
}

// Down the page by 70% of a screen at a time to its middle, each step held until the scroll position and the page
// height have been still for 5 frames (the blocks on the way play their entrance as they come in). With at once, the
// last step is left after 2 frames: the blocks it brought in are still rising.
const toMiddle = (page, { atOnce = false } = {}) =>
  page.evaluate(async (atOnce) => {
    const still = async () => {
      let last = "";
      for (let n = 0, i = 0; n < 5 && i < 120; i++) {
        await new Promise((done) => requestAnimationFrame(done));
        const key = `${scrollY}|${document.documentElement.scrollHeight}`;
        n = key === last ? n + 1 : 0;
        last = key;
      }
    };
    const stride = Math.round(innerHeight * 0.7);
    const middle = Math.round((document.documentElement.scrollHeight - innerHeight) / 2);
    for (let y = stride; y < middle; y += stride) {
      scrollTo({ top: y, behavior: "instant" });
      await still();
    }
    scrollTo({ top: middle, behavior: "instant" });
    if (atOnce) for (let i = 0; i < 2; i++) await new Promise((done) => requestAnimationFrame(done));
    else await still();
    return Math.round(scrollY);
  }, atOnce);

// How many entrances are rising now (a transform transition running): the reload right after the scroll is only the
// case it is about while one is.
const risingNow = (page) =>
  page.evaluate(
    () =>
      document
        .getAnimations()
        .filter((a) => a instanceof CSSTransition && /transform|translate/.test(a.transitionProperty) && a.playState === "running")
        .length,
  );

// Every entrance on screen has finished: no CSS transition for 10 frames in a row (an entrance starts a frame or two
// after its block mounts; the looping animations keep running and do not count).
const entrancesDone = (page) =>
  page.evaluate(async () => {
    const t0 = performance.now();
    for (let quiet = 0; quiet < 10 && performance.now() - t0 < 5000; ) {
      await new Promise((done) => requestAnimationFrame(done));
      quiet = document.getAnimations().some((a) => a instanceof CSSTransition) ? 0 : quiet + 1;
    }
  });

// Where the page is, and what is in the middle of the screen once every entrance there has finished.
const here = (page) =>
  page.evaluate(() => {
    const el = document.elementFromPoint(innerWidth / 2, innerHeight / 2);
    return { y: Math.round(scrollY), text: el?.textContent?.trim().slice(0, 30) ?? "" };
  });

// What the browser may keep the place by and was moving when the page was left: elements on screen with an animation
// or transition moving them, none of them or their parents out of anchoring (overflow-anchor: none), each with its
// translateY. Put in the failure message of every place check (a passing run logs nothing), so a run that comes back off
// names the element it came back by from the CI log alone (#2512: the looping line, 45~54px at 320).
const movingAnchors = (page) =>
  page.evaluate(() =>
    [
      ...new Set(
        document
          .getAnimations()
          // Only what moves a box (a looping fade or color stays where it is).
          .filter((a) => a.effect?.getKeyframes().some((k) => Object.keys(k).some((p) => /transform|translate|top|height|margin/i.test(p))))
          .map((a) => a.effect.target)
          .filter(Boolean),
      ),
    ]
      .filter((el) => {
        const box = el.getBoundingClientRect();
        if (box.height === 0 || box.bottom <= 0 || box.top >= innerHeight) return false;
        for (let n = el; n; n = n.parentElement) if (getComputedStyle(n).overflowAnchor === "none") return false;
        return true;
      })
      .map((el) => {
        const name = (n) => `${n.tagName.toLowerCase()}${[...n.classList].map((c) => `.${c}`).join("")}`;
        // An element with no class of its own (the looping line's <i>) is named with its parent's.
        const label = el.classList.length ? name(el) : `${name(el.parentElement)} > ${name(el)}`;
        return `${label} y${Math.round(new DOMMatrix(getComputedStyle(el).transform).m42)}`;
      }),
  );

// The failure message of every place check: the candidates above, so a failed poll names them too.
const place = (moving) => `스크롤 위치 (움직이던 후보: ${moving.join(", ") || "없음"})`;

async function reloadBack(page, before) {
  const moving = await movingAnchors(page);
  await page.reload();
  await page.waitForFunction(() => window.__lkHydrated);
  // Waited for while the browser puts the page back; then it must be the same place (2px for rounding), not near it:
  // the rise it went wrong by is 20px and fades out, so a looser bound only passes late reloads.
  await expect.poll(() => page.evaluate(() => Math.round(scrollY)), { message: place(moving) }).toBeGreaterThanOrEqual(before - 2);
  await entrancesDone(page);
  const after = await page.evaluate(() => Math.round(scrollY));
  expect(Math.abs(after - before), place(moving)).toBeLessThanOrEqual(2);
  const shift = await shiftsSince(page);
  expect(shift.all, `새로고침 첫 로드 흔들림 (${shift.moved})`).toBe(0);
}

for (const width of [320, 360, 768, 1440]) {
  test(`${width}: 소개 중간에서 스크롤하자마자 새로고침해도 그 자리로 돌아온다 @regression`, async ({ page }) => {
    await watchShifts(page);
    await openAbout(page, width);
    // At once: the blocks that just came in are still rising.
    const before = await toMiddle(page, { atOnce: true });
    expect(await risingNow(page), "새로고침 때 올라오는 중인 블록").toBeGreaterThan(0);
    await reloadBack(page, before);
  });

  test(`${width}: 소개 중간에서 다 나타난 뒤 새로고침해도 그 자리로 돌아온다 @regression`, async ({ page }) => {
    await watchShifts(page);
    await openAbout(page, width);
    const scrolled = await toMiddle(page);
    await entrancesDone(page);
    // The place the page is left at: compared with that, not with where the scroll went, which can move while the
    // entrances finish (one 320 run scrolled to 2980 and was put back at 3020; the log line below shows such a move).
    const before = await page.evaluate(() => Math.round(scrollY));
    if (before !== scrolled) console.log(`떠날 때 자리: ${scrolled} -> ${before}`);
    await reloadBack(page, before);
  });

  test(`${width}: 소개 중간에서 다른 페이지에 다녀와 뒤로 가면 같은 자리, 같은 내용으로 돌아온다 @regression`, async ({ page }) => {
    await openAbout(page, width);
    await toMiddle(page);
    await entrancesDone(page);
    const before = await here(page);
    const moving = await movingAnchors(page);
    // Pressed where it is (a locator click would first scroll to the footer, and the page would be left from there).
    await page.evaluate(() => document.querySelector('footer a[href="/"]').click());
    await expect(page).toHaveURL(/\/$/);
    await page.goBack();
    await expect(page.locator("#preview-heading")).toBeAttached();
    await expect.poll(async () => (await here(page)).y, { message: place(moving) }).toBeGreaterThanOrEqual(before.y - 2);
    // The blocks play their entrance again when the page is drawn anew; compared once they rest.
    await entrancesDone(page);
    const after = await here(page);
    expect(Math.abs(after.y - before.y), place(moving)).toBeLessThanOrEqual(2);
    expect(after.text, "화면 가운데 내용").toBe(before.text);
  });
}
