// N47 홈 'LOAKraken 업데이트': 우리 개발자 노트(/news와 같은 파일) 중 날짜가 최신인 5개를, 최근 7일(한국 날짜) 글에는 NEW를 달아
// 보인다. 목록과 시각은 서버가 그린 첫 HTML에 있어 깨어난 뒤에 바뀌는 것이 없다(320 · 768 · 1440에서 흔들림 0, 깬 뒤 카드 크기와 줄 자리 그대로).
// 기대값은 시험용 노트 폴더(e2e/support/dev-notes)를 이 판이 직접 읽어 같은 규칙으로 정한다.
import { readdirSync, readFileSync } from "node:fs";
import { test, expect } from "../support/fixtures.mjs";
import { watchShifts, shiftsSince } from "../support/shifts.mjs";

const DIR = new URL("../support/dev-notes/", import.meta.url);
const DAY = 86_400_000;
const kstToday = () => new Date(Date.now() + 9 * 3_600_000).toISOString().slice(0, 10);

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
