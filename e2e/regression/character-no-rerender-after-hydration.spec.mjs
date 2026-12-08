// 캐릭터 페이지를 열 때, 서버가 그린 탭은 깨어난(hydration) 뒤 한 번 더 그려지지 않는다(캐릭터 페이지 첫 렌더 연구 3단계).
// 깨어난 직후 서버와 브라우저의 값이 다른 상태(움직임 설정, 처음 그린 탭인지)를 React가 맞추며 한 번 더 그리는데, 그때
// 탭 코드 전체를 다시 돌려 깨어나는 일을 끝내는 긴 작업이 길어졌다(4배 느린 CPU에서 약 75ms, 프로파일 빌드). 탭 안의
// 아이콘과 카드 그림도 깨어나자마자 "그림을 다 받았다"는 것만 적으려고 하나씩 다시 그려졌다(한 화면에 77개).
// React 개발 도구 자리(빈 훅)를 페이지보다 먼저 두면, React가 커밋마다 그 훅을 부른다. 깨어난 커밋과 같은 작업 안에서
// 이어진 커밋마다 탭 코드가 다시 돌았는지, 아이콘 · 카드 그림 부품이 몇 개 다시 그려졌는지 적는다.
import { test, expect, characterPath, gotoReady } from "../support/fixtures.mjs";

const HOOK = () => {
  const commits = (window.__commits = []);
  let previous = new WeakSet();
  // Function, class, forwardRef, memo, simple memo: the fibers that run code when they render.
  const COMPONENT = new Set([0, 1, 11, 14, 15]);
  const PERFORMED_WORK = 1;
  const ran = (fiber) => !previous.has(fiber) && (fiber.flags & PERFORMED_WORK) !== 0;
  // Commits in one task share a number: a message posted at a task's first commit is handled only after that task (and
  // React's own next task is posted later than it), so it marks where the task ends.
  let task = 0;
  let open = false;
  const channel = new MessageChannel();
  channel.port1.onmessage = () => {
    open = false;
    task += 1;
  };
  window.__REACT_DEVTOOLS_GLOBAL_HOOK__ = {
    isDisabled: false,
    supportsFiber: true,
    renderers: new Map(),
    inject(internals) {
      const id = this.renderers.size + 1;
      this.renderers.set(id, internals);
      return id;
    },
    checkDCE() {},
    onScheduleFiberRoot() {},
    onPostCommitFiberRoot() {},
    onCommitFiberUnmount() {},
    setStrictMode() {},
    onCommitFiberRoot(_id, root) {
      if (!open) {
        open = true;
        channel.port2.postMessage(0);
      }
      // The tab's code: the first component the tab's code boundary (the first class component under the panel's
      // content) renders. An image part: a component whose own element holds the picture (an icon, a card).
      const content = document.getElementById("character-tab-heading")?.nextElementSibling ?? null;
      const seen = new WeakSet();
      let tab = null;
      let images = 0;
      // [fiber, 0 = outside the panel content, 1 = inside it, 2 = below the tab's code boundary, 3 = below the tab's code]
      const stack = [[root.current, 0]];
      while (stack.length) {
        const [fiber, where] = stack.pop();
        seen.add(fiber);
        let next = where;
        if (where === 0 && fiber.tag === 5 && content && fiber.stateNode === content) next = 1;
        else if (where === 1 && fiber.tag === 1) next = 2;
        else if (where === 2 && COMPONENT.has(fiber.tag)) {
          tab = ran(fiber);
          next = 3;
        }
        if (where === 3 && COMPONENT.has(fiber.tag) && fiber.child?.tag === 5 && ran(fiber)) {
          const own = fiber.child.stateNode;
          if (own instanceof Element && own.querySelector(":scope > img, :scope > * > img")) images += 1;
        }
        for (let child = fiber.child; child; child = child.sibling) stack.push([child, next]);
      }
      previous = seen;
      commits.push({ t: Math.round(performance.now()), task, tab, images });
    },
  };
};

for (const width of [360, 1280])
  test(`${width}: 서버가 그린 탭은 깨어난 뒤 다시 그려지지 않음 @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.addInitScript(HOOK);
    await page.goto(characterPath("상세"), { waitUntil: "load" });
    // Read in a later task than hydration's, so every commit of that task is already written down.
    await expect.poll(() => page.evaluate(() => window.__commits.length)).toBeGreaterThan(0);
    const commits = await page.evaluate(() => window.__commits);
    const [hydration, ...rest] = commits;
    expect(hydration.tab, "깨어날 때 탭 코드가 그려짐").toBe(true);
    expect(hydration.images, "깨어날 때 아이콘 · 카드 그림이 그려짐").toBeGreaterThan(0);
    // The commits that end hydration in the same task: neither the tab's code nor an icon or a card runs again there.
    const same = rest.filter((c) => c.task === hydration.task);
    const detail = JSON.stringify(commits.slice(0, 8));
    expect(same.filter((c) => c.tab).length, `깨어난 뒤 탭 코드가 다시 돈 커밋 수 (${detail})`).toBe(0);
    expect(same.reduce((n, c) => n + c.images, 0), `깨어난 뒤 다시 그린 아이콘 · 카드 그림 수 (${detail})`).toBe(0);
  });

// The motion flags behind that pass still work as before: with the page reported hidden, a newly shown tab panel does
// not move (reveal-css covers the entrance and reduced motion).
test("1280: 숨은 탭으로 알려진 페이지에서는 탭을 바꿔도 패널이 움직이지 않음 @regression", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.addInitScript(() => {
    Object.defineProperty(Document.prototype, "visibilityState", { configurable: true, get: () => "hidden" });
    Object.defineProperty(Document.prototype, "hidden", { configurable: true, get: () => true });
  });
  await gotoReady(page, characterPath("상세"));
  await page.evaluate(() => {
    window.__reveal = [];
    const seen = new Set(document.querySelectorAll("[class*='tabPanel']"));
    const observer = new MutationObserver(() => {
      const panel = [...document.querySelectorAll("[class*='tabPanel']")].find((el) => !seen.has(el));
      if (!panel) return;
      observer.disconnect();
      const start = performance.now();
      const tick = () => {
        const style = getComputedStyle(panel);
        window.__reveal.push({ t: Math.round(performance.now() - start), opacity: Number(style.opacity), transform: style.transform });
        if (performance.now() - start < 700) requestAnimationFrame(tick);
      };
      tick();
    });
    observer.observe(document.body, { childList: true, subtree: true });
  });
  await page.getByRole("navigation", { name: "캐릭터 정보 탭" }).getByRole("link", { name: "통계", exact: true }).click();
  // Sampled until 700 ms after the panel appeared (the last sample is the first one at or past it).
  await expect.poll(() => page.evaluate(() => window.__reveal.at(-1)?.t ?? 0), { timeout: 5000 }).toBeGreaterThanOrEqual(700);
  const samples = await page.evaluate(() => window.__reveal);
  expect(samples.every((s) => s.opacity === 1 && s.transform === "none"), JSON.stringify(samples.slice(0, 6))).toBe(true);
});

// Icons and cards now keep only whether their picture failed: a picture that cannot be drawn still goes away, whether it
// failed before the page woke (read from the element) or after (its error event).
for (const [when, delay] of [["깨어나기 전", 0], ["깨어난 뒤", 1500]])
  test(`1280: 그림을 못 그리면 아이콘 · 카드 그림이 빠짐 (${when}) @regression`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    // Not a picture: the browser reports an error for the image without a failed request in the console.
    await page.route(
      (url) => !/^(localhost|127\.0\.0\.1)$/.test(url.hostname),
      async (route) => {
        if (route.request().resourceType() !== "image") return route.fallback();
        if (delay) await new Promise((done) => setTimeout(done, delay));
        return route.fulfill({ contentType: "image/png", body: "not a picture" });
      },
    );
    await gotoReady(page, characterPath("상세"));
    const content = page.locator("#character-tab-heading + *");
    await expect(content.locator("span[aria-hidden='true'][data-grade]").first()).toBeAttached();
    // The icon and card pictures on the first screen (lazy ones further down are never asked for).
    const shown = () =>
      content.evaluate((root) =>
        [...root.querySelectorAll("img[loading='lazy'][decoding='async'][referrerpolicy='no-referrer']")].filter((image) => {
          const box = image.getBoundingClientRect();
          return box.bottom > 0 && box.top < innerHeight;
        }).length,
      );
    await expect.poll(shown, { timeout: 8000 }).toBe(0);
  });