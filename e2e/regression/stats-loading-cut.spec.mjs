// 회귀(#2546, CI 12-08): 통계 탭의 불러오는 중 줄은 위에 오브(블록), 아래에 글이다. 첫 HTML은 어디서든 끊겨 올 수 있는데, 오브의
// 그림(SVG, 경로가 많다)까지만 오고 글이 아직 오지 않았을 때 줄은 오브 한 줄(20px)이었다가 글이 오면 두 줄(40px)이 됐고, 세로
// 가운데로 놓인 차트 자리 안에서 10px 위로 움직였다(1280, 깨어나기 257ms 전). cutEverywhere는 깨어난 뒤의 화면을 자르고 SVG 안은
// 자르지 않아 이 경우를 보지 못한다. 여기서는 서버 HTML을 그 줄의 </svg> 바로 뒤에서 잘라 보내고(스크립트는 막아 깨어나지 않게),
// 줄의 상자가 온전한 HTML에서와 같은지 본다.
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

/** The loading line's box in the page: the paragraph holding the orb right before `line` (the last one when cut). */
const box = (page, line, cut) =>
  page.evaluate(
    ([line, cut]) => {
      const ps = [...document.querySelectorAll("p")].filter((p) => p.firstElementChild?.tagName.toLowerCase() === "svg");
      const p = cut ? ps.at(-1) : ps.find((el) => el.textContent.trim() === line);
      if (!p) return null;
      const r = p.getBoundingClientRect();
      return { x: Math.round(r.x + scrollX), y: Math.round(r.y + scrollY), width: Math.round(r.width), height: Math.round(r.height) };
    },
    [line, cut],
  );

for (const width of [320, 360, 1280])
  test(`${width}: 통계 탭 불러오는 중 줄은 첫 HTML이 오브 뒤에서 끊겨도 상자가 그대로다 @regression`, async ({ browser, baseURL }) => {
    const context = await browser.newContext({ viewport: { width, height: 900 }, baseURL });
    try {
      const request = context.request;
      const response = await request.get(characterPath(NAME, "stats"));
      expect(response.status()).toBe(200);
      const html = await response.text();
      const whole = await context.newPage();
      await open(whole, html, null);
      const moved = [];
      for (const line of LINES) {
        const final = await box(whole, line, false);
        expect(final, `'${line}' 줄이 온전한 HTML에 있다`).not.toBeNull();
        const page = await context.newPage();
        await open(page, html, line);
        const first = await box(page, line, true);
        await page.close();
        if (JSON.stringify(first) !== JSON.stringify(final)) moved.push(`${line} ${JSON.stringify(first)} → ${JSON.stringify(final)}`);
      }
      expect(moved, "오브까지만 온 줄과 다 온 줄의 상자").toEqual([]);
    } finally {
      await context.close();
    }
  });
