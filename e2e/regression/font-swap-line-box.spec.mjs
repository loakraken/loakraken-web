// 회귀(#2545): 사이트 글꼴(Kraken Sans)은 display:optional이라, 첫 그리기 뒤 짧은 대기 시간 안에 오면 글자를 그
// 글꼴로 다시 놓는다. 그때 대체 글꼴(globals.css의 Kraken Fallback Win·Linux)의 줄 높이가 사이트 글꼴과 조금
// 달랐다(사이트 글꼴 위 95.215 · 아래 24.121 per em을 95 · 24로 깎아 둠). 그래서 반올림 경계에 걸리는 글자 크기
// (10px · 30px 등)에서 글자 상자가 1px 달라져, 글꼴이 바뀌는 순간 그 줄이 움직였다(Windows · 리눅스 모두).
// 여기서는 사이트 글꼴 파일을 막아 대체 글꼴로 그리게 한 뒤, 같은 파일을 들여보내 사이트 글꼴로 바꾼다. 그리고 글자
// 줄의 세로 자리와 높이가 그대로인지 본다. 가로 폭 차이로 줄이 다시 접힌 글자는 이 시험 밖이다(그 줄이 있는
// 요소는 빼고 센다). 시간에 기대지 않는다: 막은 파일은 바로 실패로 돌리고, 들여보낼 때는 같은 바이트를
// FontFace로 넣는다(대기 시간 안에 온 글꼴과 같은 다시 놓기).
import { test, expect, characterPath, gotoReady } from "../support/fixtures.mjs";
import { watchShifts, shiftsDuring } from "../support/shifts.mjs";
import { drawnFace } from "../support/fonts.mjs";

// The held-back font file logs a failed request; that is the point of the test.
test.use({ allowConsoleErrors: true });

const ROUTES = [
  // Where #2545 was seen: no line rewraps there, so the swap must not shift anything at all.
  { path: "/market/quote", name: "재료 견적", noShift: true },
  // 10px captions and the 30px phone title (sizes where the old faces differed).
  { path: "/", name: "첫 화면" },
  { path: characterPath("상세", "combat"), name: "캐릭터 전투" },
];

/** Serves the small mono font and fails the UI font (the one big Hangul subset file), keeping its bytes. */
async function holdSiteFont(page) {
  const held = { body: null };
  await page.route(/\.woff2(\?|$)/, async (route) => {
    const res = await route.fetch();
    const body = await res.body();
    if (body.length < 100_000) return route.fulfill({ response: res, body });
    held.body = body;
    return route.abort();
  });
  return held;
}

/** Puts window.__readLines in the page: every drawn text node's line rects, against its parent element's top (vertical only). */
const INSTALL_READER = () => {
  window.__readLines = () => {
    const map = new Map();
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const parent = n.parentElement;
      if (!parent || !n.textContent.trim()) continue;
      const range = document.createRange();
      range.selectNodeContents(n);
      const rects = [...range.getClientRects()].filter((r) => r.width > 0 && r.height > 0);
      if (!rects.length) continue;
      const top = parent.getBoundingClientRect().top;
      map.set(n, { tops: rects.map((r) => r.top - top), heights: rects.map((r) => r.height) });
    }
    return map;
  };
  /** One string of every line rect: two equal reads a poll apart mean the page has stopped laying out. */
  window.__lineSig = () => [...window.__readLines().values()].map((v) => `${v.tops.join(",")}/${v.heights.join(",")}`).join(";");
};

/** Waits until no text line moves between two reads (late panels, deferred cuts), so only the font can move them after. */
const settled = (page) =>
  page.waitForFunction(
    () => {
      const sig = window.__lineSig();
      const same = sig === window.__lastSig;
      window.__lastSig = sig;
      return same;
    },
    null,
    { polling: 250, timeout: 20_000 },
  );

for (const { path, name, noShift } of ROUTES)
  for (const width of [320, 360, 1280])
    for (const scheme of ["light", "dark"])
      test(`@글꼴바뀜 ${name} ${width} ${scheme}: 대체 글꼴에서 사이트 글꼴로 바뀌어도 글자 줄의 세로 자리 · 높이 그대로 @regression`, async ({ page }) => {
        test.setTimeout(90_000);
        await page.emulateMedia({ colorScheme: scheme });
        await page.setViewportSize({ width, height: 900 });
        const held = await holdSiteFont(page);
        await watchShifts(page);
        await gotoReady(page, path);
        expect(held.body, "사이트 글꼴 파일을 잡지 못함").not.toBeNull();
        expect(await drawnFace(page), "막은 동안은 맞춘 대체 글꼴로 그림").toBe("matched");

        await page.evaluate(INSTALL_READER);
        await settled(page);
        const family = await page.evaluate(() => {
          window.__linesBefore = window.__readLines();
          const face = [...document.fonts].find((f) => /kraken/i.test(f.family) && !/fallback/i.test(f.family));
          return face ? { family: face.family.replace(/["']/g, ""), weight: face.weight, style: face.style, unicodeRange: face.unicodeRange } : null;
        });
        expect(family, "사이트 글꼴의 @font-face를 찾지 못함").not.toBeNull();

        // Let the font in: the same bytes as a face of the same family; the page draws with it from the next frame.
        const letIn = () =>
          page.evaluate(
            async ({ face, data }) => {
              const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
              const font = new FontFace(face.family, bytes, { weight: face.weight, style: face.style, unicodeRange: face.unicodeRange });
              await font.load();
              document.fonts.add(font);
              await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
            },
            { face: family, data: held.body.toString("base64") },
          );
        // The settle only lets the layout-shift observer deliver its entries; the swap itself is awaited above.
        const shifts = await shiftsDuring(page, letIn, 600);
        expect(await drawnFace(page), "들여보낸 뒤에는 사이트 글꼴로 그림").toBe("site");

        const result = await page.evaluate(() => {
          const before = window.__linesBefore;
          const now = window.__readLines();
          // A node whose line count changed rewrapped (a width matter, not this one): its element and every ancestor
          // are left out, since text after it in the same element moves with it.
          const rewrapped = new Set();
          for (const [node, a] of before) {
            const b = now.get(node);
            if (b && b.tops.length === a.tops.length) continue;
            for (let el = node.parentElement; el; el = el.parentElement) rewrapped.add(el);
          }
          const describe = (el) => {
            const parts = [];
            for (let e = el; e && e !== document.body && parts.length < 3; e = e.parentElement)
              parts.unshift(`${e.tagName.toLowerCase()}${e.className && typeof e.className === "string" ? "." + e.className.split(" ")[0].replace(/^.*_(\w+)__.*$/, "$1").slice(0, 24) : ""}`);
            return parts.join(">");
          };
          const moved = [];
          let left = 0;
          for (const [node, a] of before) {
            const b = now.get(node);
            if (!b) continue;
            if (rewrapped.has(node.parentElement)) {
              left += 1;
              continue;
            }
            const off = (x, y) => x.some((v, i) => Math.abs(v - y[i]) > 0.01);
            if (off(a.tops, b.tops) || off(a.heights, b.heights)) {
              const cs = getComputedStyle(node.parentElement);
              const f = (list) => list.map((v) => +v.toFixed(2)).join("/");
              moved.push(
                `${describe(node.parentElement)} "${node.textContent.trim().slice(0, 16)}" ${cs.fontSize} ${cs.fontWeight} 줄 ${cs.lineHeight}: 위 ${f(a.tops)}→${f(b.tops)}, 높이 ${f(a.heights)}→${f(b.heights)}`,
              );
            }
          }
          return { moved, left, total: before.size };
        });
        console.log(`[font-swap] ${name} ${width} ${scheme}: 글자 ${result.total}개, 다시 접혀 뺀 것 ${result.left}개, 움직인 것 ${result.moved.length}개`);
        expect(result.total, "잰 글자가 없음").toBeGreaterThan(20);
        expect(result.moved.slice(0, 20), `글꼴이 바뀌며 세로로 움직인 글자 (모두 ${result.moved.length}개)`).toEqual([]);
        if (noShift) expect(shifts.all, `글꼴이 바뀌며 흔들림 (${shifts.moved})`).toBe(0);
      });
