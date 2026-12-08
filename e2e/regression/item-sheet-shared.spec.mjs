// 회귀(캐릭터 전투 탭 프로필 12-07): 터치 화면에서 아이템 카드는 페이지에 하나뿐인 아래 시트로 연다. 아이템은 서버와
// 브라우저 첫 그림에서 같은 팝오버라서, 하이드레이션 뒤 아이템 버튼을 지우고 다시 그리지 않는다(전에는 휴대폰에서
// 모든 아이템이 하이드레이션 직후 각자의 시트로 바뀌며 다시 그려져 205-324ms 걸렸다). 터치는 누르는 순간에 읽는다.
// 누르면 시트가 열리고 그 아이템이 펼침 상태, Escape로 닫히면 초점은 그 아이템으로 돌아온다.
// 마우스는 지금처럼 아이템 옆의 팝오버다.
import { test, expect, characterPath, fixtureIgnoresConsole, gotoReady } from "../support/fixtures.mjs";

const triggers = (page) => page.locator("[data-slot=item-tooltip-trigger]:visible");
const cardName = async (trigger) => (await trigger.getAttribute("aria-label")).replace(/ 상세 보기$/, "");

// Every item button the HTML parser put in (not React: an element React creates carries its fiber key before it is
// inserted) is kept in a list. After hydration and the first queries, each must still be in the page: React drawing
// an item again throws the server's node away. Streamed parts moved into place keep their nodes, so they pass.
const keepServerItems = (page) =>
  page.addInitScript(() => {
    const server = (window.__serverItems = []);
    const fromReact = (el) => Object.keys(el).some((key) => key.startsWith("__reactFiber"));
    const take = (el) => {
      if (el.matches?.('[data-slot="item-tooltip-trigger"]') && !fromReact(el) && !server.includes(el)) server.push(el);
    };
    new MutationObserver((records) => {
      for (const r of records)
        for (const node of r.addedNodes) {
          if (node.nodeType !== 1) continue;
          take(node);
          for (const el of node.querySelectorAll('[data-slot="item-tooltip-trigger"]')) take(el);
        }
    }).observe(document, { childList: true, subtree: true });
  });
const serverItems = (page) =>
  page.evaluate(() => ({
    server: window.__serverItems.length,
    gone: window.__serverItems.filter((el) => !el.isConnected).length,
  }));

test.describe("터치 화면", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("390: 하이드레이션 뒤에도 서버가 그린 아이템 버튼 그대로(다시 그리지 않음) @regression", async ({ page }) => {
    await keepServerItems(page);
    await gotoReady(page, characterPath("상세", "combat"));
    // A few frames past the idle network: the old swap ran right after hydration.
    await page.evaluate(() => new Promise((done) => setTimeout(() => requestAnimationFrame(() => done()), 500)));
    const { server, gone } = await serverItems(page);
    expect(server, "서버 HTML의 아이템 버튼").toBeGreaterThan(10);
    expect(gone, "하이드레이션 뒤 지우고 다시 그린 아이템 버튼").toBe(0);
  });

  test("390: 누르면 시트에 그 아이템 카드, 아이템은 펼침, Escape로 닫으면 초점은 그 아이템 @regression", async ({ page }) => {
    await gotoReady(page, characterPath("상세", "combat"));
    const item = triggers(page).nth(0);
    await item.evaluate((el) => window.scrollBy(0, el.getBoundingClientRect().top - 160));
    const name = await cardName(item);
    await item.tap();
    const sheet = page.getByRole("dialog", { name });
    await expect(sheet).toBeVisible();
    await expect(sheet.locator("[data-slot=item-detail]")).toBeVisible();
    await expect(item).toHaveAttribute("aria-expanded", "true");
    // No popover beside the item: the card is in the sheet only.
    await expect(page.locator("[data-slot=item-tooltip]")).toHaveCount(1);
    await page.keyboard.press("Escape");
    await expect(sheet).toHaveCount(0);
    await expect(item).toHaveAttribute("aria-expanded", "false");
    await expect(item, "닫은 뒤 초점").toBeFocused();
    // Opens again on the next tap.
    await item.tap();
    await expect(page.getByRole("dialog", { name })).toBeVisible();
  });

  // iOS Safari does not focus a tapped button, so nothing tells Base UI which item to go back to but the sheet itself
  // (#2480 review P2-1: the item was forgotten when the close finished, just before focus went back). Here the tap
  // does not focus the item either: its mousedown is cancelled, as a press that must not take focus.
  test("390: 탭이 아이템에 초점을 주지 않아도(아이폰) 시트를 닫으면 초점은 그 아이템 @regression", async ({ page }) => {
    await gotoReady(page, characterPath("상세", "combat"));
    const item = triggers(page).nth(0);
    await item.evaluate((el) => {
      window.scrollBy(0, el.getBoundingClientRect().top - 160);
      el.addEventListener("mousedown", (event) => event.preventDefault());
    });
    const name = await cardName(item);
    await item.tap();
    const sheet = page.getByRole("dialog", { name });
    await expect(sheet).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(sheet).toHaveCount(0);
    await expect(item).toBeFocused();
  });

  // The sheet's code comes on its own chunk at the first touch press. When it cannot come (offline, an old tab after a
  // deploy), the press shows the item's popover rather than an "open" item with nothing on screen, and a later press
  // fetches the code again (#2480 review P2-2). The blocked requests log a console error each on purpose: this test
  // allows exactly the errors whose source is a blocked URL and fails on any other console error or page error.
  test.describe(() => {
    test.use({ allowConsoleErrors: true });
    test("390: 시트 코드를 못 받으면 그 아이템 팝오버로 열고, 나중에 누르면 다시 받아 시트로 연다 @regression", async ({ page }) => {
      const blocked = new Set();
      const errors = [];
      // Allowed: the load failure of a blocked URL, nothing else (not another error from the same URL; #2487).
      const blockedLoad = (m) => blocked.has(m.location().url) && m.text().startsWith("Failed to load resource");
      page.on("console", (m) => {
        if (m.type() !== "error" || fixtureIgnoresConsole(m) || blockedLoad(m)) return;
        errors.push(`${m.text()} (${m.location().url})`);
      });
      page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
      await gotoReady(page, characterPath("상세", "combat"));
      let offline = true;
      // Every script asked for after the page is ready is the sheet's chunk (or comes with it).
      await page.route("**/_next/static/chunks/**", (route) => {
        if (!offline) return route.continue();
        blocked.add(route.request().url());
        return route.abort("internetdisconnected");
      });
      const item = triggers(page).nth(0);
      await item.evaluate((el) => window.scrollBy(0, el.getBoundingClientRect().top - 160));
      const name = await cardName(item);
      // The popover's card sits in a positioner (data-side); the sheet's card does not.
      const popover = page.locator("[data-slot=item-tooltip][data-side]");
      const sheet = page.locator("[data-slot=item-tooltip]:not([data-side])");
      await item.tap();
      await expect(popover).toHaveAttribute("aria-label", name);
      await expect(popover.locator("[data-slot=item-detail]")).toBeVisible();
      await expect(sheet).toHaveCount(0);
      await expect(item).toHaveAttribute("aria-expanded", "true");
      expect(blocked.size, "막은 시트 코드 요청").toBeGreaterThan(0);
      await page.keyboard.press("Escape");
      await expect(popover).toHaveCount(0);
      await expect(item).toHaveAttribute("aria-expanded", "false");

      // Online again. The next press fetches the code; it may still be on its way at that press's click, which then
      // shows the popover once more. The press after it, once every blocked script has come and run, has the sheet.
      offline = false;
      // Each blocked URL's next good response, within 10 s; a URL that never comes again is listed rather than left to
      // the test's own time limit (#2487). Never rejects, so nothing is left unhandled if an earlier step fails.
      const fetched = Promise.all(
        [...blocked].map((url) =>
          page.waitForResponse((r) => r.url() === url && r.ok(), { timeout: 10_000 }).then(
            () => null,
            () => url,
          ),
        ),
      );
      await item.tap();
      await expect(page.locator("[data-slot=item-tooltip] [data-slot=item-detail]")).toBeVisible();
      const missing = (await fetched).filter(Boolean);
      expect(missing, "다시 받지 못한 시트 코드 주소").toEqual([]);
      // The scripts run on load, then the import settles: two frames after the last response.
      await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
      await page.keyboard.press("Escape");
      await expect(page.locator("[data-slot=item-tooltip]")).toHaveCount(0);
      await item.tap();
      await expect(sheet).toHaveAttribute("aria-label", name);
      await expect(sheet.locator("[data-slot=item-detail]")).toBeVisible();
      await expect(popover).toHaveCount(0);
      await expect(item).toHaveAttribute("aria-expanded", "true");
      expect(errors, "막은 요청 말고 콘솔 오류 없음").toEqual([]);
    });
  });

  test("390: 브라우저가 탭 뒤에 보내는 mouseleave는 시트를 닫지 않는다 @regression", async ({ page }) => {
    await gotoReady(page, characterPath("상세", "combat"));
    const item = triggers(page).nth(0);
    await item.evaluate((el) => window.scrollBy(0, el.getBoundingClientRect().top - 160));
    const name = await cardName(item);
    await item.tap();
    await expect(page.getByRole("dialog", { name })).toBeVisible();
    await item.evaluate((el) => {
      el.dispatchEvent(new MouseEvent("mouseout", { bubbles: true, relatedTarget: document.body }));
      el.dispatchEvent(new MouseEvent("mouseleave", { relatedTarget: document.body }));
    });
    await page.waitForTimeout(400);
    await expect(page.getByRole("dialog", { name })).toBeVisible();
  });

  // Back on a phone closes only the sheet (#2479): the sheet adds one history entry for the same address, Back from it
  // closes the sheet, and any other close takes that entry away again. The page before is a real one (/privacy).
  const back = (page) => page.evaluate(() => history.back());
  const fromPrivacy = async (page) => {
    await gotoReady(page, "/privacy");
    await gotoReady(page, characterPath("상세", "combat"));
    const item = triggers(page).nth(0);
    await item.evaluate((el) => window.scrollBy(0, el.getBoundingClientRect().top - 160));
    return item;
  };

  test("390: 뒤로 가기는 시트만 닫고(주소 · 화면 그대로, 초점은 그 아이템), 한 번 더 뒤로 가면 이전 페이지 @regression", async ({ page }) => {
    const item = await fromPrivacy(page);
    const url = page.url();
    const name = await cardName(item);
    const entries = await page.evaluate(() => history.length);
    await item.tap();
    const sheet = page.getByRole("dialog", { name });
    await expect(sheet).toBeVisible();
    expect(await page.evaluate(() => history.length), "시트가 더한 기록 항목").toBe(entries + 1);
    const scrolled = await page.evaluate(() => window.scrollY);
    await back(page);
    await expect(sheet).toHaveCount(0);
    await expect(item).toHaveAttribute("aria-expanded", "false");
    await expect(item, "닫은 뒤 초점").toBeFocused();
    expect(page.url()).toBe(url);
    expect(await page.evaluate(() => window.scrollY), "뒤로 가기 뒤 스크롤").toBe(scrolled);
    // Opens again, and Back closes it again.
    await item.tap();
    await expect(sheet).toBeVisible();
    await back(page);
    await expect(sheet).toHaveCount(0);
    expect(page.url()).toBe(url);
    await back(page);
    await expect(page).toHaveURL(/\/privacy$/);
  });

  test("390: Escape로 닫은 뒤 뒤로 가기는 바로 이전 페이지(빈 기록 항목 없음) @regression", async ({ page }) => {
    const item = await fromPrivacy(page);
    const name = await cardName(item);
    await item.tap();
    await expect(page.getByRole("dialog", { name })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(item).toBeFocused();
    await back(page);
    await expect(page).toHaveURL(/\/privacy$/);
  });

  test("390: 시트 뒤 다른 아이템을 눌러 바꿔도 기록 항목은 하나: 뒤로 가기 한 번에 시트가 닫힌다 @regression", async ({ page }) => {
    const item = await fromPrivacy(page);
    const url = page.url();
    const entries = await page.evaluate(() => history.length);
    await item.tap();
    await expect(page.getByRole("dialog", { name: await cardName(item) })).toBeVisible();
    // Another item above the sheet, on the backdrop.
    const other = await page.evaluate((first) => {
      const top = document.querySelector('[role="dialog"]').getBoundingClientRect().top;
      const items = [...document.querySelectorAll('[data-slot="item-tooltip-trigger"]')].filter((el) => {
        const box = el.getBoundingClientRect();
        return el.getAttribute("aria-label") !== first && box.width > 0 && box.top > 8 && box.bottom < top - 8;
      });
      const box = items[0]?.getBoundingClientRect();
      return box && { x: box.x + box.width / 2, y: box.y + box.height / 2, label: items[0].getAttribute("aria-label") };
    }, await item.getAttribute("aria-label"));
    expect(other, "시트 위에 보이는 다른 아이템").toBeTruthy();
    await page.touchscreen.tap(other.x, other.y);
    const switched = page.getByRole("dialog", { name: other.label.replace(/ 상세 보기$/, "") });
    await expect(switched).toBeVisible();
    expect(await page.evaluate(() => history.length), "바꾼 뒤에도 기록 항목 하나").toBe(entries + 1);
    await back(page);
    await expect(page.getByRole("dialog")).toHaveCount(0);
    expect(page.url()).toBe(url);
    await back(page);
    await expect(page).toHaveURL(/\/privacy$/);
  });

  // #2528: closing steps back off the sheet's entry, and that move comes a task or more later (later still on a busy
  // phone). Here the test holds it until the next item's sheet is open (#2543: a held time did not show the order), so
  // it surely comes after: that sheet must stay open, with one entry, and Back then closes it as usual.
  test("390: 닫자마자 다른 아이템을 열어도(뒤로 가기가 늦게 와도) 그 시트는 열린 채, 기록 항목은 하나 @regression", async ({ page }) => {
    await page.addInitScript(() => {
      const back = history.back.bind(history);
      const held = [];
      window.__holding = true;
      window.__heldBacks = 0;
      window.__popsAfterHeld = 0;
      history.back = () => {
        if (!window.__holding) return back();
        held.push(back);
      };
      // Lets the held steps go (and the later ones through at once); how many were held.
      window.__releaseBacks = () => {
        window.__holding = false;
        window.__heldBacks = held.length;
        for (const step of held.splice(0)) step();
        return window.__heldBacks;
      };
      // Capture, added before the page's own listeners: counts the popstate of a held step back once it comes.
      addEventListener("popstate", () => {
        if (window.__heldBacks) window.__popsAfterHeld += 1;
      }, true);
    });
    const item = await fromPrivacy(page);
    const url = page.url();
    const entries = await page.evaluate(() => history.length);
    await item.tap();
    await expect(page.getByRole("dialog", { name: await cardName(item) })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    const next = triggers(page).nth(1);
    await next.tap();
    const sheet = page.getByRole("dialog", { name: await cardName(next) });
    await expect(sheet).toBeVisible();
    // The new sheet opened while the close's step back was still held; it comes now.
    expect(await page.evaluate(() => window.__releaseBacks()), "붙잡아 둔 뒤로 가기").toBe(1);
    // The held step back has come (its popstate has been handled).
    await expect.poll(() => page.evaluate(() => window.__popsAfterHeld), "늦게 온 뒤로 가기").toBe(1);
    await expect(sheet, "늦게 온 뒤로 가기 뒤에도 열린 시트").toBeVisible();
    expect(page.url()).toBe(url);
    expect(await page.evaluate(() => history.length), "시트의 기록 항목 하나").toBe(entries + 1);
    await back(page);
    await expect(page.getByRole("dialog")).toHaveCount(0);
    expect(page.url()).toBe(url);
    await back(page);
    await expect(page).toHaveURL(/\/privacy$/);
  });

  test("390: 아래로 끌어 닫은 뒤 뒤로 가기는 바로 이전 페이지 @regression", async ({ page }) => {
    const item = await fromPrivacy(page);
    const name = await cardName(item);
    await item.tap();
    const sheet = page.getByRole("dialog", { name });
    await expect(sheet).toBeVisible();
    // Past the slide up, then a finger drags the sheet down from its handle area. A time, not a state: transitions do
    // not finish in the test browser, so there is no end to wait for. Read sooner, the box is where the sheet starts
    // its slide (below the screen), and the finger misses it (#2544).
    await page.waitForTimeout(600);
    const box = await sheet.boundingBox();
    const x = Math.round(box.x + box.width / 2);
    const y = Math.round(box.y + 12);
    const cdp = await page.context().newCDPSession(page);
    const touch = (type, at) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: at == null ? [] : [{ x, y: at }] });
    await touch("touchStart", y);
    for (let step = 1; step <= 12; step++) await touch("touchMove", y + step * 30);
    await touch("touchEnd");
    await expect(sheet).toHaveCount(0);
    await back(page);
    await expect(page).toHaveURL(/\/privacy$/);
  });

  // #2544: with reduced motion the sheet is in place one frame after it opens, and a drag down from there closes it
  // every time (the misses seen before started below the screen: the sheet's box was read in its first frame).
  test("390: 움직임 줄이기에서도 아래로 끌면 시트가 닫힘(세 번) @regression", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await gotoReady(page, characterPath("상세", "combat"));
    const cdp = await page.context().newCDPSession(page);
    for (let run = 0; run < 3; run++) {
      const item = triggers(page).nth(run);
      await item.evaluate((el) => window.scrollBy(0, el.getBoundingClientRect().top - 160));
      await item.tap();
      const sheet = page.getByRole("dialog", { name: await cardName(item) });
      await expect(sheet).toBeVisible();
      // In place: the same top two frames running.
      await page.evaluate(
        () =>
          new Promise((done) => {
            let last = null;
            const check = () => {
              const top = document.querySelector('[role="dialog"]').getBoundingClientRect().top;
              if (top === last) done();
              else {
                last = top;
                requestAnimationFrame(check);
              }
            };
            requestAnimationFrame(check);
          }),
      );
      const box = await sheet.boundingBox();
      expect(box.y + box.height, "화면 안의 시트").toBeLessThanOrEqual(844);
      const x = Math.round(box.x + box.width / 2);
      const y = Math.round(box.y + 12);
      const touch = (type, at) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: at == null ? [] : [{ x, y: at }] });
      await touch("touchStart", y);
      for (let step = 1; step <= 12; step++) await touch("touchMove", y + step * 30);
      await touch("touchEnd");
      await expect(page.getByRole("dialog"), `${run + 1}번째 끌기`).toHaveCount(0);
    }
  });

  // #2528: moving to another page with the sheet open leaves its entry under the new page. Back from that page comes
  // to this page in one step, Back again to the page before it, and Forward goes the same steps the other way.
  test("390: 시트가 열린 채 다른 페이지로 간 뒤 뒤로 · 앞으로 가기는 한 번에 한 페이지 @regression", async ({ page }) => {
    const item = await fromPrivacy(page);
    const url = page.url();
    await item.tap();
    await expect(page.getByRole("dialog", { name: await cardName(item) })).toBeVisible();
    // An in-app move (the router), the footer link pressed from script because the backdrop covers it.
    await page.evaluate(() => document.querySelector('a[href="/contact"]').click());
    await expect(page).toHaveURL(/\/contact$/);
    await expect(page.getByRole("dialog")).toHaveCount(0);
    // Each step settles on the page's own entry (not the sheet's), so the next step starts from there.
    const settled = (title) => expect.poll(() => page.evaluate(() => history.state?.itemSheet ?? null), title).toBeNull();
    await back(page);
    await expect(page).toHaveURL(url);
    await settled("뒤로 가기 한 번: 이 페이지 자신의 기록 항목");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await back(page);
    await expect(page, "뒤로 가기 두 번에 처음 페이지").toHaveURL(/\/privacy$/);
    await page.evaluate(() => history.forward());
    await expect(page).toHaveURL(url);
    await settled("앞으로 가기 한 번: 이 페이지 자신의 기록 항목");
    // Coming from a page loaded on its own, this page can be loaded anew: Forward again once it is up (as gotoReady),
    // or nothing on the page listens yet.
    await page.waitForLoadState("networkidle");
    await page.evaluate(() => history.forward());
    await expect(page, "앞으로 가기 두 번에 옮겨 간 페이지").toHaveURL(/\/contact$/);
  });

  test("390: 시트가 열린 채 다른 페이지로 가면 시트는 닫힌다 @regression", async ({ page }) => {
    await gotoReady(page, characterPath("상세", "combat"));
    const item = triggers(page).nth(0);
    await item.evaluate((el) => window.scrollBy(0, el.getBoundingClientRect().top - 160));
    const name = await cardName(item);
    await item.tap();
    await expect(page.getByRole("dialog", { name })).toBeVisible();
    // An in-app move (the router, no reload) while it is open: the footer link, pressed from script because the
    // backdrop covers it.
    await page.evaluate(() => {
      window.__samePage = true;
      document.querySelector('a[href="/privacy"]').click();
    });
    await expect(page).toHaveURL(/\/privacy$/);
    expect(await page.evaluate(() => window.__samePage), "새로고침 없이 이동").toBe(true);
    await expect(page.getByRole("dialog")).toHaveCount(0);
    // The next page's items (none here) aside, the page is not left behind a backdrop.
    await expect(page.locator("[data-slot=item-tooltip]")).toHaveCount(0);
    // The sheet closing with the move does not step back: the page the user moved to stays.
    await page.waitForTimeout(300);
    await expect(page).toHaveURL(/\/privacy$/);
  });
});

test("1440 마우스: 누르면 아이템 옆 팝오버, 시트 없음, Escape로 닫으면 초점은 그 아이템 @regression", async ({ page }) => {
  await gotoReady(page, characterPath("상세", "combat"));
  const item = triggers(page).nth(0);
  await item.evaluate((el) => el.scrollIntoView({ block: "center" }));
  const name = await cardName(item);
  await item.click();
  const card = page.locator("[data-slot=item-tooltip][data-open]");
  await expect(card).toHaveAttribute("aria-label", name);
  // Beside the item (a popover), not a sheet at the bottom of the screen.
  const [cardBox, itemBox] = [await card.boundingBox(), await item.boundingBox()];
  expect(Math.abs(cardBox.y - itemBox.y), "카드와 아이템의 위쪽 차이").toBeLessThan(40);
  await expect(item).toHaveAttribute("aria-expanded", "true");
  await page.keyboard.press("Escape");
  await expect(card).toHaveCount(0);
  await expect(item, "닫은 뒤 초점").toBeFocused();
});
