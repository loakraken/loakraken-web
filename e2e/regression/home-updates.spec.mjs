// N47 홈 'LOAKraken 업데이트': 우리 개발자 노트(/news와 같은 파일) 중 날짜가 최신인 5개를, 최근 7일(한국 날짜) 글에는 NEW를 달아
// 보인다. 목록과 시각은 서버가 그린 첫 HTML에 있어 깨어난 뒤에 바뀌는 것이 없다(320 · 768 · 1440에서 흔들림 0, 깬 뒤 카드 크기와 줄 자리 그대로).
// 기대값은 시험용 노트 폴더(e2e/support/dev-notes)를 이 판이 직접 읽어 같은 규칙으로 정한다.
import { readdirSync, readFileSync } from "node:fs";
import { test, expect } from "../support/fixtures.mjs";
import { watchShifts, shiftsSince } from "../support/shifts.mjs";
import { DEV_NOTES_NOW } from "../support/dev-notes-now.mjs";

const DIR = new URL("../support/dev-notes/", import.meta.url);
const DAY = 86_400_000;
// The server counts NEW from the e2e clock (DEV_NOTES_NOW, the config), not today: the fixed notes then have both kinds.
const kstToday = () => new Date(Date.parse(DEV_NOTES_NOW) + 9 * 3_600_000).toISOString().slice(0, 10);

/** The notes the card should list: the newest 5 by date (a pinned note is not lifted), with NEW for the last 7 days. */
function expected() {
  const today = Date.parse(`${kstToday()}T00:00:00Z`);
  return readdirSync(DIR)
    .map((file) => /^(\d{4}-\d{2}-\d{2})-[a-z0-9-]+\.md$/.exec(file) && { file, fileDate: file.slice(0, 10) })
    .filter(Boolean)
    .map(({ file, fileDate }) => {
      const text = readFileSync(new URL(file, DIR), "utf8");
      const field = (key) => new RegExp(`^${key}:\\s*"?(.*?)"?\\s*$`, "m").exec(text)?.[1];
      const date = field("date") ?? fileDate;
      const days = (today - Date.parse(`${date}T00:00:00Z`)) / DAY;
      return { slug: file.slice(0, -3), title: field("title"), date, fresh: days >= 0 && days < 7 };
    })
    .sort((a, b) => b.date.localeCompare(a.date) || b.slug.localeCompare(a.slug))
    .slice(0, 5);
}

const card = (page) => page.getByRole("region", { name: "LOAKraken 업데이트" });
// The card's own layout: its size and every row's box against the card's top-left. (Where the card sits on the page
// depends on the cards above it; a card above that settles a pixel after load moves it offscreen, unseen by the
// recorder — seen on develop too, outside this card.)
const boxes = (page) =>
  page.evaluate(() => {
    const section = document.querySelector('[aria-labelledby="updates-heading"]');
    const top = section.getBoundingClientRect();
    return [section, ...section.querySelectorAll("li")].map((el) => {
      const r = el.getBoundingClientRect();
      return `${Math.round(r.x - top.x)},${Math.round(r.y - top.y)} ${Math.round(r.width)}x${Math.round(r.height)}`;
    });
  });

for (const width of [320, 768, 1440])
  test(`${width}: 홈 업데이트 카드는 최신 노트 5개(최근 7일은 NEW)를 첫 HTML부터 그리고, 깨어난 뒤 움직이지 않는다 @regression`, async ({ page }) => {
    const want = expected();
    // A NEW row and an older one in the card, so every check below sees both (PM-프론트 review).
    expect(want.some((note) => note.fresh) && want.some((note) => !note.fresh), "NEW 줄 · 아닌 줄").toBe(true);
    await page.setViewportSize({ width, height: 900 });
    await watchShifts(page);
    await page.goto("/", { waitUntil: "commit" });
    await expect(card(page)).toBeAttached();
    // In the first HTML: the rows are there before the page wakes (no client fetch).
    const rows = card(page).getByRole("listitem");
    await expect(rows).toHaveCount(want.length);
    const first = await boxes(page);
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(1_000);
    expect(await boxes(page), "깨어난 뒤 카드 크기 · 줄 자리").toEqual(first);
    const { all, moved } = await shiftsSince(page, 0);
    expect(all, `홈 흔들림 (${moved})`).toBe(0);

    await expect(card(page).getByRole("heading", { level: 2 })).toHaveText("LOAKraken 업데이트");
    await expect(card(page).getByRole("link", { name: /전체 보기/ })).toHaveAttribute("href", "/news?tab=dev");
    for (const [i, note] of want.entries()) {
      const link = rows.nth(i).getByRole("link");
      await expect(link).toHaveAttribute("href", `/news/dev-notes/${note.slug}`);
      await expect(link.locator("time")).toHaveAttribute("datetime", note.date);
      await expect(link.locator("time")).toHaveText(note.date.slice(5).replace("-", "."));
      await expect(link.locator(":scope > span")).toHaveText(note.title);
      await expect(link.locator("b")).toHaveCount(note.fresh ? 1 : 0);
      if (note.fresh) await expect(link.locator("b")).toHaveText("NEW · 최근 7일");
    }
    // A row is a 44px tap target and the title wraps inside the card (never cut, never wider than it).
    for (const box of await rows.locator("a").evaluateAll((list) => list.map((a) => a.getBoundingClientRect().height)))
      expect(box).toBeGreaterThanOrEqual(44);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });

test("홈 업데이트 줄을 누르면 그 노트가 열린다 @regression", async ({ page }) => {
  const [top] = expected();
  await page.goto("/");
  await card(page).getByRole("listitem").first().getByRole("link").click();
  await expect(page).toHaveURL(new RegExp(`/news/dev-notes/${top.slug}$`));
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(top.title);
});

// The NEW mark is text (11px bold): 4.5:1 or more against what is under it (its own background and the panel's,
// composited), in every theme. A tint under it left 4.31:1 in light (PM-프론트 review).
const markContrast = (locator) =>
  locator.evaluate((el) => {
    // Any CSS colour (rgb(), oklab() from color-mix …) to [r, g, b, a] through a 1×1 canvas.
    const ctx = Object.assign(document.createElement("canvas"), { width: 1, height: 1 }).getContext("2d", { willReadFrequently: true });
    const rgb = (c) => {
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = c;
      ctx.fillRect(0, 0, 1, 1);
      const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
      return [r, g, b, a / 255];
    };
    const over = (top, under) => [0, 1, 2].map((i) => top[i] * top[3] + under[i] * (1 - top[3]));
    const layers = [];
    for (let n = el; n; n = n.parentElement) {
      const c = rgb(getComputedStyle(n).backgroundColor);
      if (c[3] > 0) layers.push(c);
      if (c[3] === 1) break;
    }
    const bg = layers.reverse().reduce((under, top) => over(top, under), [255, 255, 255]);
    const fg = over(rgb(getComputedStyle(el).color), bg);
    const lum = ([r, g, b]) => {
      const f = (v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
      return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
    };
    const [hi, lo] = [lum(fg), lum(bg)].sort((m, n) => n - m);
    return Math.round(((hi + 0.05) / (lo + 0.05)) * 100) / 100;
  });

for (const scheme of ["light", "dark", "dim"])
  test(`320 ${scheme}: 홈 업데이트의 NEW 글자는 아래 바탕과 4.5:1 이상으로 읽힌다 @regression`, async ({ page }) => {
    // The dim theme is a stored choice (data-theme), the other two follow the OS.
    await page.emulateMedia({ colorScheme: scheme === "light" ? "light" : "dark" });
    await page.setViewportSize({ width: 320, height: 900 });
    await page.goto("/");
    if (scheme === "dim") await page.evaluate(() => document.documentElement.setAttribute("data-theme", "dim"));
    const mark = card(page).locator("li b").first();
    await expect(mark).toBeVisible();
    await expect.poll(() => markContrast(mark), `NEW 대비 (${scheme})`).toBeGreaterThanOrEqual(4.5);
  });
