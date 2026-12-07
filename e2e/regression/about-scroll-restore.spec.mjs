// 소개(/about) 중간에서 새로고침하거나 다른 페이지에 다녀와 뒤로 가면 보던 자리로 돌아온다 (#2512).
// 브라우저는 화면 안의 한 요소를 기준으로 자리를 지키고(스크롤 앵커), 새로고침 때는 그 요소의 저장된 자리로 페이지를
// 되돌린다. 기준이 된 요소가 그때 움직이는 중이면(나타나며 20px 올라오는 중, 근거 그림의 흐르는 선) 그만큼 어긋난
// 자리로 돌아왔다. 휴대폰 폭에서 스크롤 직후 새로고침(나타나는 중)과, 다 나타난 뒤 새로고침(흐르는 선) 둘 다 본다.
import { test, expect } from "../support/fixtures.mjs";
import { watchShifts, shiftsSince } from "../support/shifts.mjs";

async function openAbout(page, width) {
  await page.setViewportSize({ width, height: 900 });
  await page.goto("/about");
  await page.waitForFunction(() => window.__lkHydrated);
  await page.evaluate(() => document.fonts.ready);
}

// Down the page by 70% of a screen at a time to its middle, each step held until the scroll position and the page
// height have been still for 5 frames (the blocks on the way play their entrance as they come in).
const toMiddle = (page) =>
  page.evaluate(async () => {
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
    await still();
    return Math.round(scrollY);
  });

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

async function reloadBack(page, before) {
  await page.reload();
  await page.waitForFunction(() => window.__lkHydrated);
  await expect.poll(() => page.evaluate(() => Math.round(scrollY)), { message: "스크롤 위치" }).toBeGreaterThan(before - 9);
  await entrancesDone(page);
  const after = await page.evaluate(() => Math.round(scrollY));
  console.log(`새로고침: ${before} -> ${after}`);
  expect(Math.abs(after - before), "스크롤 위치").toBeLessThanOrEqual(8);
  const shift = await shiftsSince(page);
  expect(shift.all, `새로고침 첫 로드 흔들림 (${shift.moved})`).toBe(0);
}

for (const width of [320, 360, 768, 1440]) {
  test(`${width}: 소개 중간에서 스크롤하자마자 새로고침해도 그 자리로 돌아온다 @regression`, async ({ page }) => {
    await watchShifts(page);
    await openAbout(page, width);
    // At once: the blocks that just came in are still rising.
    await reloadBack(page, await toMiddle(page));
  });

  test(`${width}: 소개 중간에서 다 나타난 뒤 새로고침해도 그 자리로 돌아온다 @regression`, async ({ page }) => {
    await watchShifts(page);
    await openAbout(page, width);
    const before = await toMiddle(page);
    await entrancesDone(page);
    // A moment for the looping lines in the evidence picture to be somewhere along their way.
    await page.evaluate(() => new Promise((done) => setTimeout(done, 1200)));
    await reloadBack(page, before);
  });

  test(`${width}: 소개 중간에서 다른 페이지에 다녀와 뒤로 가면 같은 자리, 같은 내용으로 돌아온다 @regression`, async ({ page }) => {
    await openAbout(page, width);
    await toMiddle(page);
    await entrancesDone(page);
    const before = await here(page);
    // Pressed where it is (a locator click would first scroll to the footer, and the page would be left from there).
    await page.evaluate(() => document.querySelector('footer a[href="/"]').click());
    await expect(page).toHaveURL(/\/$/);
    await page.goBack();
    await expect(page.locator("#preview-heading")).toBeAttached();
    await expect.poll(async () => (await here(page)).y, { message: "스크롤 위치" }).toBeGreaterThan(before.y - 9);
    // The blocks play their entrance again when the page is drawn anew; compared once they rest.
    await entrancesDone(page);
    const after = await here(page);
    console.log(`뒤로 가기: ${JSON.stringify(before)} -> ${JSON.stringify(after)}`);
    expect(Math.abs(after.y - before.y), "스크롤 위치").toBeLessThanOrEqual(8);
    expect(after.text, "화면 가운데 내용").toBe(before.text);
  });
}
