// 회귀(#2494, A7; #2491 CI의 header-late-part 901 시세): 첫 로드에서 시세 보드 줄의 아이콘이 내려갔다(644→662, 첫 그림 뒤
// 193ms). 사이트 글꼴(display: optional)이 오기 전에는 대체 글꼴로 배치하고, 글꼴이 오면 다시 배치한다. 보드 칸이 좁은
// 폭(두 칸 861~1000쯤, 한 칸 421~470쯤: 이름 칸 140~200px)에서는 이름과 '전일 평균 · 거래량' 줄이 글꼴의 글자 폭에 따라
// 한 줄 또는 두 줄이 되어, 줄 높이가 74→111px로 바뀌었다. 이제 보드 칸이 420px 이하이면 줄마다 높이를 미리 잡은 좁은 줄
// (폰: 부분마다 한 줄, 421 이상: 이름과 가격이 두 줄을 같이 쓰고 보조 줄은 줄 전체 폭에 한 줄씩)이라, 줄의 높이와 아이콘
// 자리는 글꼴과 상관없다. 421 이상의 좁은 줄은 100px 이하로 모두 같은 높이다(폰 줄 175px의 빈 줄, #2494 후속).
import { test, expect, gotoReady, fixtureIgnoresConsole } from "../support/fixtures.mjs";
import { cutEverywhere } from "../support/first-paint.mjs";
import { drawnFace, useUntunedSystemFace } from "../support/fonts.mjs";
import { shiftsDuring, watchShifts } from "../support/shifts.mjs";

const BOARD = "section[aria-labelledby='board-heading']";

// The site font, drawn for sure (as market-ranges-width.spec): display: optional may keep the system face for this
// visit, so the same file (from the page's own @font-face) is loaded as a face that is ready before it is used.
const useSiteFont = (page) =>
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
const useBlockedFont = (page) => {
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
const measure = (page) =>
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
const heights = (rows) => rows.map((row) => Number(/ h (\d+) /.exec(row)[1]));

// Every board width that now takes the narrow row: 421 and 480 (one column, its ends), 861 and 1020 (two columns, its
// ends), 900 and 901 (CI), 960 and 980 (where the old row still wrapped by face). 360: the phone row (unchanged).
// 600 and 1024: the row as before (price beside the name; the list is wider than 420px), wide enough for every name
// and sub-line in either face.
const WIDTHS = [360, 421, 480, 600, 861, 900, 901, 960, 980, 1020, 1024];
for (const width of WIDTHS)
  test(`@A7 ${width} 시세: 사이트 글꼴이 늦게 와도 보드 줄의 높이와 아이콘 자리는 그대로 @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    let release;
    const gate = new Promise((resolve) => (release = resolve));
    // A face of other widths first (the untuned system stack: the matched fallbacks draw near the site font's widths
    // on purpose, and CI's Linux face cannot be drawn here), the site font file held back until the rows are measured.
    await useUntunedSystemFace(page);
    await page.route(/\.woff2(\?|$)/, async (route) => {
      await gate;
      await route.continue();
    });
    // Not gotoReady: its network wait would sit on the held font.
    await page.goto("/market", { waitUntil: "domcontentloaded" });
    await expect(page.locator(`${BOARD} ul:not([aria-busy]) > li > button`).first()).toBeVisible();
    await page.waitForFunction(() => Object.keys(document.body).some((key) => key.startsWith("__reactFiber$")));
    expect(await drawnFace(page), "글꼴이 오기 전: 맞추지 않은 시스템 글꼴").toBe("untuned");
    const before = await measure(page);
    expect(before.rows.length, "보드 줄").toBeGreaterThan(5);
    release();
    expect(await useSiteFont(page), "사이트 글꼴 준비").toBe(true);
    const after = await measure(page);
    // Proof the two really are drawn in different faces: otherwise the same rows prove nothing.
    expect(Math.abs(after.text - before.text), `글자 폭이 바뀌어야 함 (전 ${before.text}, 후 ${after.text})`).toBeGreaterThan(1);
    expect(after.rows, "줄마다 위 · 높이 · 아이콘 자리").toEqual(before.rows);
    // Above the phones: every row one height, at most 100px (the phone row at 421-1020 was 175px, mostly held blank lines).
    if (width > 420) {
      expect(new Set(heights(after.rows)).size, `줄 높이가 모두 같음 (${heights(after.rows)})`).toBe(1);
      expect(heights(after.rows)[0], "줄 높이").toBeLessThanOrEqual(100);
    }
    // Pressing a row (it becomes the chosen one) moves no row.
    await page.locator(`${BOARD} ul:not([aria-busy]) > li > button`).nth(1).click();
    await expect(page.locator(`${BOARD} ul:not([aria-busy]) > li > button`).nth(1)).toHaveAttribute("aria-pressed", "true");
    expect((await measure(page)).rows, "줄을 누른 뒤 줄마다 위 · 높이 · 아이콘 자리").toEqual(after.rows);
  });

// The board's rows with the first HTML cut anywhere in the board: what came later does not move what was drawn (each
// line held from its start tag), in either face: the site font drawn, or the untuned fallback (the font file never
// comes). Before: the row's icon moved 9px when its later sub-lines came (421, 901), and the tier tab's 'T' drawn
// before its number (421).
for (const face of ["site", "fallback"])
  test.describe(`${face} 글꼴`, () => {
    test.use({ allowConsoleErrors: face === "fallback" });
    for (const width of WIDTHS.filter((w) => w !== 901 && w !== 1024))
      test(`@A7 ${width} ${face} 시세: 첫 HTML이 보드 어디서 끊겨도 먼저 그려진 줄이 움직이지 않는다 @regression`, async ({ page }) => {
        test.slow();
        await page.setViewportSize({ width, height: 900 });
        const errors = face === "fallback" ? await useBlockedFont(page) : [];
        await gotoReady(page, "/market");
        await expect(page.locator(`${BOARD} ul:not([aria-busy]) > li > button`).first()).toBeVisible();
        if (face === "site") expect(await useSiteFont(page), "사이트 글꼴 준비").toBe(true);
        else expect(await drawnFace(page), "맞추지 않은 시스템 글꼴").toBe("untuned");
        const cut = await cutEverywhere(page, `${BOARD}|`);
        expect(cut.probed, `잘라 본 곳(${cut.moved.join(" / ")})`).toBeGreaterThan(20);
        expect(cut.value, `늦게 온 부분이 민 것:\n${cut.moved.slice(0, 8).join("\n")}`).toBe(0);
        expect(errors, "글꼴 파일 말고 콘솔 오류 없음").toEqual([]);
      });
  });

// The board's own controls that swap the row set, pressed at the widths a7-controls does not open /market at (it
// covers 1280 and 360): each sort chip and tier tab moves nothing on the page, and the rows that come keep one height
// (at most 100px, as above).
for (const width of WIDTHS.filter((w) => w > 420 && w !== 901 && w !== 1024))
  test(`@A7 ${width} 시세: 정렬 · 티어를 눌러 줄이 바뀌어도 흔들림 0, 줄 높이 그대로 @regression`, async ({ page }) => {
    test.slow();
    await page.setViewportSize({ width, height: 900 });
    await watchShifts(page);
    await gotoReady(page, "/market");
    const rows = page.locator(`${BOARD} ul:not([aria-busy]) > li > button`);
    await expect(rows.first()).toBeVisible();
    const moved = [];
    for (const group of ["정렬", "티어"]) {
      const controls = page.locator(BOARD).getByRole("group", { name: group }).getByRole("button");
      const count = await controls.count();
      expect(count, `${group} 단추`).toBeGreaterThan(1);
      for (let i = 0; i < count; i++) {
        const control = controls.nth(i);
        if ((await control.getAttribute("aria-pressed")) === "true") continue;
        const name = `${group}/${(await control.textContent()).trim()}`;
        const shift = await shiftsDuring(page, () => control.click());
        if (shift.all > 0) moved.push(`${name}: ${shift.all} (${shift.moved})`);
        await expect(rows.first()).toBeVisible();
        const hs = await rows.evaluateAll((buttons) => buttons.map((b) => Math.round(b.getBoundingClientRect().height)));
        if (new Set(hs).size !== 1 || hs[0] > 100) moved.push(`${name}: 줄 높이 ${[...new Set(hs)]}`);
      }
    }
    expect(moved, `${width}: 누른 뒤 흔들림 · 줄 높이`).toEqual([]);
  });

// A name past two lines (PM 총괄 #2505 P2): cut at two (…) in the narrow row, so its row is as high as every other row
// and as the loading row (20px + 54 lines' worth), in either face; the full name is still the row's name. The mock's
// names all fit in two lines, so the first row's name is swapped for a long one in the page.
const LONG = "아주 긴 이름의 시험용 품목 상급 아비도스 융화 재료 묶음 선택 상자";
for (const face of ["site", "fallback"])
  test.describe(`${face} 글꼴 긴 이름`, () => {
    test.use({ allowConsoleErrors: face === "fallback" });
    for (const width of [861, 1020])
      test(`@A7 ${width} ${face} 시세: 두 줄을 넘는 이름은 두 줄에서 잘리고 줄 높이는 그대로 @regression`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 });
        const errors = face === "fallback" ? await useBlockedFont(page) : [];
        await gotoReady(page, "/market");
        const rows = page.locator(`${BOARD} ul:not([aria-busy]) > li > button`);
        await expect(rows.first()).toBeVisible();
        if (face === "site") expect(await useSiteFont(page), "사이트 글꼴 준비").toBe(true);
        else expect(await drawnFace(page), "맞추지 않은 시스템 글꼴").toBe("untuned");
        const seen = await rows.first().evaluate(async (button, long) => {
          const strong = button.querySelector("strong");
          const text = [...strong.childNodes].find((n) => n.nodeType === Node.TEXT_NODE && n.textContent.trim());
          text.textContent = long;
          await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
          const leading = Number(getComputedStyle(document.documentElement).getPropertyValue("--leading-body"));
          return {
            skeleton: Math.round(20 + 54 * leading),
            cut: strong.scrollHeight > strong.clientHeight + 1,
            heights: [...button.closest("ul").querySelectorAll(":scope > li > button")].map((b) => Math.round(b.getBoundingClientRect().height)),
          };
        }, LONG);
        expect(seen.cut, "긴 이름은 두 줄에서 잘림").toBe(true);
        expect(new Set(seen.heights).size, `줄 높이가 모두 같음 (${seen.heights})`).toBe(1);
        expect(seen.heights[0], "불러오는 줄과 같은 높이").toBe(seen.skeleton);
        await expect(rows.first(), "읽히는 이름은 전체").toHaveAccessibleName(new RegExp(LONG));
        expect(errors, "글꼴 파일 말고 콘솔 오류 없음").toEqual([]);
      });
  });
