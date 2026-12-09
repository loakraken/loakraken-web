// 회귀(#2587, #2585 CI 768 flaky): 소개(/about)의 근거 그림은 첫 HTML이 나뉘어 와 그 뒷부분이 늦게 그려져도 움직이지
// 않는다. 넓은 화면(761px 이상)에서 그림은 옆 글 상자 가운데에 놓였다(align-self: center). 그래서 그림의 뒷부분이 늦게
// 오면 그림이 커지는 만큼의 절반씩 위아래로 움직였다(CI: 마지막 줄 42.4px가 늦게 와 21.188px, 깨기 156ms 전).
// 그림의 여러 곳에서 끊어 본다(그 노드와 문서에서 그 뒤의 모든 것을 떼었다가 페이지 순서대로 되붙임). 휴대폰 폭은 그림이
// 글 아래에 쌓이므로 움직일 것이 없어야 한다. 단계 사이에서 끊으면, 앞 단계가 잠시 마지막 단계(:last-child, 64px)로
// 그려졌다가 다음 단계가 오면 96px로 늘어나 가운데의 작은 글자가 16px 움직였던 것도 함께 본다.
import { test, expect, gotoReady } from "../support/fixtures.mjs";

/**
 * For each cut point in the evidence picture: the picture is on screen, the cut node and everything after it in the
 * document (each ancestor's later siblings) go, then come back in page order. Returns per cut what the layout-shift
 * entries add up to, what moved, and how far the picture's top moved.
 */
const cutsArriving = (page) =>
  page.evaluate(async () => {
    const frame = () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const visual = document.querySelector("#evidence > :last-child");
    const pipeline = visual.querySelector(":scope > [class*='pipeline']");
    // Before each part after the first, and before each step after the first.
    const cuts = [...[...visual.children].slice(1), ...[...pipeline.children].slice(1)];
    const name = (el) => (el.className.split(" ")[0] || el.tagName.toLowerCase()).replace(/^.*_/, "");
    const box = (r) => `${Math.round(r.x)},${Math.round(r.y)} ${Math.round(r.width)}x${Math.round(r.height)}`;
    // The picture's place in the page layout: offsets, not the screen box. The box carries the entrance's transform
    // (still easing in, Reveal) and the scroll a page shortened by the cut may clamp; neither is the picture moving.
    const layoutTop = () => {
      let top = 0;
      for (let el = visual; el; el = el.offsetParent) top += el.offsetTop;
      return top;
    };
    const out = [];
    for (const cut of cuts) {
      // The picture's middle in the middle of the screen (a shift only counts in view).
      const r = visual.getBoundingClientRect();
      scrollTo(0, r.top + scrollY + r.height / 2 - innerHeight / 2);
      await frame();
      const before = layoutTop();
      const after = [];
      for (let node = cut; node && node !== document.body; node = node.parentElement) {
        const siblings = node === cut ? [cut] : [];
        for (let next = node.nextSibling; next; next = next.nextSibling) siblings.push(next);
        after.push([node.parentElement, siblings]);
      }
      for (const [, siblings] of after) for (const node of siblings) node.remove();
      await frame();
      const cutTop = layoutTop();
      const entries = [];
      const observer = new PerformanceObserver((list) => entries.push(...list.getEntries()));
      observer.observe({ type: "layout-shift" });
      for (const [parent, siblings] of after) parent.append(...siblings);
      await frame();
      await frame();
      entries.push(...observer.takeRecords());
      observer.disconnect();
      out.push({
        cut: `before ${name(cut)}`,
        value: +entries.reduce((sum, entry) => sum + entry.value, 0).toFixed(7),
        moved: [...new Set(entries.flatMap((entry) => entry.sources.map((s) => `${s.node?.nodeType === 1 ? name(s.node) : "?"} ${box(s.previousRect)}→${box(s.currentRect)}`)))].join(", "),
        // The picture's top with the cut part missing, against the whole picture (this is what a stream shows first).
        top: Math.round((before - cutTop) * 10) / 10,
      });
    }
    return out;
  });

for (const width of [320, 360, 390, 768, 1280])
  test(`${width} 소개 근거 그림: 뒷부분이 늦게 와도 그림이 움직이지 않는다 @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await gotoReady(page, "/about");
    await page.evaluate(() => document.fonts.ready);
    await expect(page.locator("#evidence-heading")).toBeAttached();
    const cuts = await cutsArriving(page);
    console.log(`[about-evidence] ${width}: ${JSON.stringify(cuts)}`);
    expect(cuts.length, "끊어 본 곳").toBe(5);
    for (const cut of cuts) {
      expect(cut.top, `${cut.cut}: 그림 윗변이 움직인 거리`).toBe(0);
      expect(cut.value, `${cut.cut}: 늦게 온 부분이 민 것 (${cut.moved})`).toBe(0);
    }
  });
