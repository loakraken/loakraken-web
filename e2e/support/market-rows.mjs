// The /market board rows' tests (#2494, A7), split over five files so the CI shards can share them out
// (market-rows-face · -cut-site · -cut-fallback · -press · -long-name). What they share: the board, the widths, the site font drawn for
// sure, the font file blocked, and the rows' measure.
import { expect, fixtureIgnoresConsole, gotoReady } from "./fixtures.mjs";
import { cutEverywhere } from "./first-paint.mjs";
import { drawnFace, useUntunedSystemFace } from "./fonts.mjs";

export const BOARD = "section[aria-labelledby='board-heading']";
export const ROWS = `${BOARD} ul:not([aria-busy]) > li > button`;

// Every board width that now takes the narrow row: 421 and 480 (one column, its ends), 861 and 1020 (two columns, its
// ends), 900 and 901 (CI), 960 and 980 (where the old row still wrapped by face). 360: the phone row (unchanged).
// 600 and 1024: the row as before (price beside the name; the list is wider than 420px), wide enough for every name
// and sub-line in either face.
export const WIDTHS = [360, 421, 480, 600, 861, 900, 901, 960, 980, 1020, 1024];

// The site font, drawn for sure (as market-ranges-width.spec): display: optional may keep the system face for this
// visit, so the same file (from the page's own @font-face) is loaded as a face that is ready before it is used.
export const drawSiteFont = (page) =>
  page.evaluate(async () => {
    const rule = [...document.styleSheets]
      .flatMap((sheet) => [...sheet.cssRules])
      .find((r) => r instanceof CSSFontFaceRule && r.style.getPropertyValue("font-family").replace(/["']/g, "") === "kraken");
    if (!rule) return false;
    const [, file] = /url\(["']?([^"')]+)["']?\)/.exec(rule.style.getPropertyValue("src")) ?? [];
    if (!file) return false;
    const href = new URL(file, rule.parentStyleSheet?.href ?? location.href).href;
    const face = new FontFace("kraken-drawn", `url("${href}")`, { weight: "400 700" });
    document.fonts.add(await face.load());
    document.documentElement.style.setProperty("--font-kraken", "kraken-drawn");
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
    return document.fonts.check('600 14px "kraken-drawn"');
  });

// The untuned fallback, the font file never coming. Its aborted requests are the only console errors let through: the
// fixture's own check is off for these tests (allowConsoleErrors), so every other error is collected here, by the
// fixture's same rule, and the test asserts none came.
export const useBlockedFont = (page) => {
  const errors = [];
  page.on("console", (message) => {
    if (message.type() !== "error") return;
    if (/\.woff2(\?|$)/.test(message.location().url ?? "") && message.text().includes("net::ERR_FAILED")) return;
    if (fixtureIgnoresConsole(message)) return;
    errors.push(message.text());
  });
  page.on("pageerror", (error) => errors.push(`pageerror: ${error.message}`));
  return useUntunedSystemFace(page)
    .then(() => page.route(/\.woff2(\?|$)/, (route) => route.abort()))
    .then(() => errors);
};

// Every row's top and height in the list and its icon's top, and the names' drawn text width (the glyphs as rendered).
export const measure = (page) =>
  page.locator(`${BOARD} ul:not([aria-busy])`).evaluate((list) => {
    const at = list.getBoundingClientRect().top;
    const buttons = [...list.querySelectorAll(":scope > li > button")];
    return {
      rows: buttons.map((b) => {
        const r = b.getBoundingClientRect();
        const icon = b.firstElementChild.getBoundingClientRect();
        return `${b.querySelector("strong")?.textContent.trim()}: top ${Math.round(r.top - at)} h ${Math.round(r.height)} icon ${Math.round(icon.top - at)}`;
      }),
      // Each name's own text nodes, glyph boxes summed: the name's box (star and badge slots) is as wide in either face.
      text: buttons.reduce((sum, b) => {
        for (const node of b.querySelector("strong").childNodes) {
          if (node.nodeType !== Node.TEXT_NODE) continue;
          const range = document.createRange();
          range.selectNodeContents(node);
          for (const rect of range.getClientRects()) sum += rect.width;
        }
        return sum;
      }, 0),
    };
  });

// The rows' heights from the measured lines ('…: top T h H icon I').
export const heights = (rows) => rows.map((row) => Number(/ h (\d+) /.exec(row)[1]));

// The widths the first-HTML cut runs at (market-rows-cut-site · -fallback): 901 and 1024 add nothing over 900 and 1020.
export const CUT_WIDTHS = WIDTHS.filter((w) => w !== 901 && w !== 1024);

// The board's rows with the first HTML cut anywhere in the board: what came later does not move what was drawn (each
// line held from its start tag), in the face given: the site font drawn, or the untuned fallback (the font file never
// comes). Before: the row's icon moved 9px when its later sub-lines came (421, 901), and the tier tab's 'T' drawn
// before its number (421). The caller's test sets the width and, for "fallback", allowConsoleErrors and passes the errors
// useBlockedFont collects (called in the test itself: a use* helper is only called from a test or another use*).
export async function expectBoardCutHolds(page, face, errors = []) {
  await gotoReady(page, "/market");
  await expect(page.locator(ROWS).first()).toBeVisible();
  if (face === "site") expect(await drawSiteFont(page), "사이트 글꼴 준비").toBe(true);
  else expect(await drawnFace(page), "맞추지 않은 시스템 글꼴").toBe("untuned");
  const cut = await cutEverywhere(page, `${BOARD}|`);
  expect(cut.probed, `잘라 본 곳(${cut.moved.join(" / ")})`).toBeGreaterThan(20);
  expect(cut.value, `늦게 온 부분이 민 것:\n${cut.moved.slice(0, 8).join("\n")}`).toBe(0);
  expect(errors, "글꼴 파일 말고 콘솔 오류 없음").toEqual([]);
}
