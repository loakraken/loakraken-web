// 회귀(#2546, CI 12-08): 오브가 앞에 선 불러오는 중 줄. 첫 HTML은 어디서든 끊겨 올 수 있는데, 통계 탭의 줄(위에 오브 블록,
// 아래에 글)은 오브의 그림(SVG, 경로가 많다)까지만 오고 글이 아직 오지 않았을 때 오브 한 줄(20px)이었다가 글이 오면 두 줄(40px)이
// 됐고, 세로 가운데로 놓인 차트 자리 안에서 10px 위로 움직였다(1280, 깨어나기 257ms 전). cutEverywhere는 깨어난 뒤의 화면을 자르고
// SVG 안은 자르지 않아 이 경우를 보지 못한다. 이 줄들은 이제 모두 한 부품(OrbLine)이다.
// - 서버 HTML에 있는 줄(통계 탭 셋): 그 줄의 </svg> 바로 뒤에서 잘라 보내고(스크립트는 막아 깨어나지 않게), 줄을 담은 칸 안에서
//   줄의 상자가 온전한 HTML에서와 같은지 본다.
// - 시세 차트 자리의 줄(오브 옆에 글, 가운데 줄): 지금은 깨어난 뒤에 그려지지만 같은 부품이라, 같은 자름을 페이지 안에서 만들어
//   (앞에 선 부분 바로 뒤를 잘라 냄) 앞에 선 부분이 제자리인지 본다.
import { test, expect, characterPath, gotoReady } from "../support/fixtures.mjs";

const NAME = "상세";
// Each loading line drawn with the orb over its text on the stats tab (the server HTML holds them: the queries run in
// the browser).
const LINES = ["기록을 불러오고 있어요.", "순위 기록을 불러오고 있어요.", "칭호 기록을 불러오고 있어요."];

/** The page's server HTML, every script blocked (no waking): whole, or cut right after the orb of `line`. */
async function open(page, html, cutAfterOrbOf) {
  await page.route(/\/_next\/static\/chunks\/.+\.js/, (route) => route.abort());
  await page.route(
    (url) => url.pathname === new URL(characterPath(NAME, "stats"), "http://x").pathname,
    (route) => {
      if (!cutAfterOrbOf) return route.fulfill({ body: html, contentType: "text/html; charset=utf-8" });
      // The orb's drawing right before the text (a space between, or React's marker between two text nodes).
      const at = html.search(new RegExp(`</svg>\\s*(?:<!-- -->)?${cutAfterOrbOf.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}<`));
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

const detailOf = (page) => page.locator("section").filter({ has: page.getByRole("heading", { name: "시세 추이" }) });

for (const width of [320, 360, 1280])
  test(`${width}: 시세 차트 자리의 불러오는 중 줄은 앞에 선 부분까지만 와도 그 부분이 제자리다 @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    // The next item's 30-day answer is held: its chart's place shows the loading line.
    let release;
    const held = new Promise((resolve) => (release = resolve));
    await page.route(/\/api\/markets\/items\/\d+\/history\?range=30d/, async (route) => {
      await held;
      await route.continue().catch(() => {});
    });
    await gotoReady(page, "/market?tab=ENGRAVING_BOOK");
    await page.getByRole("region", { name: /각인서 시세/ }).getByRole("listitem").nth(1).getByRole("button").first().click();
    const detail = detailOf(page);
    const line = detail.getByText("추이를 불러오고 있어요");
    await expect(line).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    // The same cut the stream can make: in the line's box, everything after its first part (the orb's drawing or the
    // text, whichever comes first in the HTML) taken out. That first part must stay where it was.
    const moved = await line.evaluate((el) => {
      const holder = el.closest("figure").firstElementChild;
      const walker = document.createTreeWalker(holder, NodeFilter.SHOW_ALL);
      let text = null;
      let orb = null;
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        if (!text && node.nodeType === 3 && node.textContent.includes("추이를 불러오고 있어요")) text = node;
        if (!orb && node.nodeType === 1 && /^(svg|canvas)$/i.test(node.nodeName)) orb = node;
      }
      if (!text || !orb) return `줄의 부분을 찾지 못함 text=${Boolean(text)} orb=${Boolean(orb)}`;
      const first = text.compareDocumentPosition(orb) & Node.DOCUMENT_POSITION_FOLLOWING ? text : orb;
      const rect = () => {
        const range = document.createRange();
        range.selectNode(first);
        const r = range.getBoundingClientRect();
        const h = holder.getBoundingClientRect();
        return { x: Math.round(r.x - h.x), y: Math.round(r.y - h.y), width: Math.round(r.width), height: Math.round(r.height) };
      };
      const whole = rect();
      const cut = document.createRange();
      cut.setStartAfter(first);
      cut.setEnd(holder, holder.childNodes.length);
      cut.extractContents();
      const after = rect();
      const name = first === text ? "글" : "오브";
      return JSON.stringify(whole) === JSON.stringify(after) ? [] : [`${name} ${JSON.stringify(after)} → ${JSON.stringify(whole)}`];
    });
    release();
    expect(moved, "앞에 선 부분까지만 온 줄과 다 온 줄 (차트 자리 안에서)").toEqual([]);
  });
