// 회귀(#2546, CI 12-08): 통계 탭의 불러오는 중 줄은 위에 오브(블록), 아래에 글이다. 첫 HTML은 어디서든 끊겨 올 수 있는데, 오브의
// 그림(SVG, 경로가 많다)까지만 오고 글이 아직 오지 않았을 때 줄은 오브 한 줄(20px)이었다가 글이 오면 두 줄(40px)이 됐고, 세로
// 가운데로 놓인 차트 자리 안에서 10px 위로 움직였다(1280, 깨어나기 257ms 전). cutEverywhere는 깨어난 뒤의 화면을 자르고 SVG 안은
// 자르지 않아 이 경우를 보지 못한다. 여기서는 서버 HTML을 그 줄의 </svg> 바로 뒤에서 잘라 보내고(스크립트는 막아 깨어나지 않게),
// 줄을 담은 칸 안에서 줄의 상자가 온전한 HTML에서와 같은지 본다.
import { test, expect, characterPath } from "../support/fixtures.mjs";

const NAME = "상세";
// Each loading line drawn with the orb over its text on the stats tab (the server HTML holds them: the queries run in
// the browser). The space before the text is the JSX text node's own.
const LINES = ["기록을 불러오고 있어요.", "순위 기록을 불러오고 있어요.", "칭호 기록을 불러오고 있어요."];

/** The page's server HTML, every script blocked (no waking): whole, or cut right after the orb of `line`. */
async function open(page, html, cutAfterOrbOf) {
  await page.route(/\/_next\/static\/chunks\/.+\.js/, (route) => route.abort());
  await page.route(
    (url) => url.pathname === new URL(characterPath(NAME, "stats"), "http://x").pathname,
    (route) => {
      if (!cutAfterOrbOf) return route.fulfill({ body: html, contentType: "text/html; charset=utf-8" });
      const at = html.indexOf(`</svg> ${cutAfterOrbOf}<`);
      expect(at, `'${cutAfterOrbOf}' 앞의 오브가 서버 HTML에 있다`).toBeGreaterThan(-1);
      return route.fulfill({ body: html.slice(0, at + "</svg>".length), contentType: "text/html; charset=utf-8" });
    },
  );
  await page.goto(characterPath(NAME, "stats"));
  await page.evaluate(() => document.fonts.ready);
}

/**
 * The loading line's box in the box that holds it (the centred chart box, or the title panel's room): the paragraph
 * holding the orb right before `line` (the last one when cut). Measured in its holder, as what is above it can differ
 * between the two pages (a part of the page streamed later fills in above only in the whole HTML). `hidden` when the
 * line is in a part of the page still hidden (a slow answer sends the page behind its loading screen; nothing hidden
 * is drawn, so a cut there cannot move it).
 */
const box = (page, line, cut) =>
  page.evaluate(
    ([line, cut]) => {
      const ps = [...document.querySelectorAll("p")].filter((p) => p.firstElementChild?.tagName.toLowerCase() === "svg");
      const p = cut ? ps.at(-1) : ps.find((el) => el.textContent.trim() === line);
      if (!p) return null;
      if (p.closest("[hidden]")) return "hidden";
      const r = p.getBoundingClientRect();
      const h = p.parentElement.getBoundingClientRect();
      return { x: Math.round(r.x - h.x), y: Math.round(r.y - h.y), width: Math.round(r.width), height: Math.round(r.height) };
    },
    [line, cut],
  );

for (const width of [320, 360, 1280])
  test(`${width}: 통계 탭 불러오는 중 줄은 첫 HTML이 오브 뒤에서 끊겨도 상자가 그대로다 @regression`, async ({ browser, baseURL }) => {
    const context = await browser.newContext({ viewport: { width, height: 900 }, baseURL });
    try {
      // The page goes out at once when the backend answers within its wait, otherwise behind the loading screen with
      // the content in a hidden part (a loaded machine can take that way). Only the first way draws the line as it
      // comes, so ask again until a page went out that way.
      let moved = null;
      const late = [];
      for (let attempt = 0; attempt < 6 && moved == null; attempt++) {
        const response = await context.request.get(characterPath(NAME, "stats"));
        expect(response.status()).toBe(200);
        const html = await response.text();
        const whole = await context.newPage();
        await open(whole, html, null);
        const found = [];
        for (const line of LINES) {
          const final = await box(whole, line, false);
          // Still hidden in the whole page: it went out behind the loading screen too (the hidden part shows only once
          // the page's reveal runs).
          if (final === "hidden") break;
          expect(final, `'${line}' 줄이 온전한 HTML에 있다`).not.toBeNull();
          const page = await context.newPage();
          await open(page, html, line);
          const first = await box(page, line, true);
          await page.close();
          if (first === "hidden") break;
          if (JSON.stringify(first) !== JSON.stringify(final)) found.push(`${line} ${JSON.stringify(first)} → ${JSON.stringify(final)}`);
          else found.push(null);
        }
        await whole.close();
        if (found.length === LINES.length) moved = found.filter(Boolean);
        else late.push(attempt);
      }
      expect(moved, `바로 나간 페이지가 있다 (불러오는 중 화면 뒤로 나간 시도: ${late.join(", ")})`).not.toBeNull();
      expect(moved, "오브까지만 온 줄과 다 온 줄의 상자 (줄을 담은 칸 안에서)").toEqual([]);
    } finally {
      await context.close();
    }
  });
