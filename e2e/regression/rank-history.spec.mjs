// 회귀(api #1307, PM 총괄 12-03, v0.3.20): 캐릭터 통계 탭의 순위 기록 — 전체 · 서버 · 직업 순위 세 칸(현재 · 최고 · 변화 +
// 뒤집힌 그래프: 1위가 위, 빠진 날은 선을 끊음), 전투력 · 아이템 레벨 전환. 답이 오기 전 모양(세 칸이 그래프 자리를 잡음)에서
// 답이 와도, 기준을 바꿔도 아무것도 움직이지 않는다(아래 칭호 기록 포함): 기록 여럿 · 기록 없음(새 · 제외 · 모르는 캐릭터가
// 같은 200 빈 답) · 하루뿐 · 오류(503), 320 · 1280. 스위치(RANK_HISTORY)가 꺼진 서버는 armor-off/rank-history-off.spec.
import { test, expect, characterPath, gotoReady } from "../support/fixtures.mjs";
import { watchShifts, shiftMark, shiftsSince } from "../support/shifts.mjs";

const SCOPES = ["전체 순위", "서버 순위", "직업 순위"];
const EMPTY = "아직 순위 기록이 없어요. 랭킹에 집계되면 다음 날부터 쌓여요.";
const ONE_DAY = "기록이 하루뿐이라 변화는 다음 집계부터 보여요.";
const region = (page, label) => page.getByRole("region", { name: label, exact: true });
const cells = (page, label) => region(page, label).locator("dl dd");
/** Where a box sits on the page (not in the viewport: a click may scroll the page). */
const pageY = (locator) => locator.evaluate((el) => el.getBoundingClientRect().y + window.scrollY);
/**
 * Where 칭호 기록 sits below the section's first line: the section's own height, whatever above it still settles (a
 * card above landing late moved both by 20px at 320 once, out of view, CLS blind). The panel's own move is logged.
 */
/** The page above settles within ~0.5 s of loading (fonts, 20px at 320): wait until the section stops moving. */
const settled = async (page) => {
  let last = null;
  await expect
    .poll(
      async () => {
        const now = await below(page);
        const same = last && now.top === last.top && now.gap === last.gap;
        last = now;
        return same;
      },
      { intervals: [250], timeout: 10_000 },
    )
    .toBe(true);
  return last;
};
const below = async (page) => {
  // The section's first line (its caption), so its bar and all three panels are inside the measured gap.
  const top = await pageY(page.getByText("매일 집계하는 랭킹에서 이 캐릭터의 순위를", { exact: false }));
  return { top, gap: (await pageY(region(page, "칭호 기록"))) - top };
};
const nextFrame = (page) => page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
/** Today in KST as the chart's readout writes a day ('12월 4일'). */
const today = () =>
  new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", month: "numeric", day: "numeric" }).format(new Date());

const CASES = [
  {
    name: "상세",
    drawn: async (page) => {
      // The mock (tests/mock/character.mjs): today 1,500위 / 120위 / 42위; 34 days ago 2,758 / 256 / 110; two days missing.
      const expected = {
        "전체 순위": ["1,500위", "1,500위", "▲1,258"],
        "서버 순위": ["120위", "120위", "▲136"],
        "직업 순위": ["42위", "42위", "▲68"],
      };
      for (const label of SCOPES) {
        await expect(cells(page, label)).toHaveText(expected[label]);
        // A better rank is up: the gain colour, as the other history cells.
        await expect(cells(page, label).nth(2)).toHaveAttribute("data-direction", "up");
        const chart = region(page, label).locator("svg");
        await expect(chart).toHaveAttribute("data-direction", "up");
        // Two missing days: the line starts three times (no line drawn across a day with no snapshot).
        const d = await chart.locator("path").getAttribute("d");
        expect(d.match(/M/g)?.length, d).toBe(3);
        // Flipped: 1위 side at the top, so the last (best) point sits higher than the first.
        const ys = [...d.matchAll(/M\s*[\d.]+,([\d.]+)|V\s*([\d.]+)/g)].map((m) => Number(m[1] ?? m[2]));
        expect(ys.at(-1)).toBeLessThan(ys[0]);
        await expect(region(page, label).locator("figure p")).toHaveText(`최근 집계 ${today()}`);
        // Ticks read 'N위', whole ranks only.
        // SVG text has no innerText: its text content.
        const ticks = await chart.locator("text").allTextContents();
        expect(ticks.filter((t) => t.endsWith("위")).every((t) => /^[\d,]+위$/.test(t)), ticks.join(" ")).toBe(true);
      }
    },
  },
  {
    name: "기록없음",
    drawn: async (page) => {
      // One neutral line, never 'not found'; every box says so, the longer sentence once (a live region).
      await expect(region(page, "전체 순위").getByRole("status")).toHaveText(EMPTY);
      for (const label of SCOPES.slice(1))
        await expect(region(page, label).locator('p[aria-hidden="true"]')).toHaveText("아직 순위 기록이 없어요.");
      await expect(page.getByText(/찾을 수 없/)).toHaveCount(0);
    },
  },
  {
    name: "기록하나",
    drawn: async (page) => {
      for (const label of SCOPES) {
        await expect(region(page, label)).toContainText(ONE_DAY);
        await expect(cells(page, label).nth(2)).toHaveText("—");
        await expect(region(page, label).locator("svg")).toHaveCount(0);
      }
      // Read once: the copies in the other two panels are hidden from screen readers.
      await expect(page.locator('[aria-hidden="true"]').filter({ hasText: ONE_DAY })).toHaveCount(2);
    },
  },
  {
    name: "순위기록오류",
    drawn: async (page) => {
      // 503 STATS_UNAVAILABLE: the shared problem in the first box, its title in the others (hidden from readers).
      const alert = region(page, "전체 순위").getByRole("alert");
      await expect(alert).toBeVisible();
      const said = await alert.locator("strong").innerText();
      for (const label of SCOPES.slice(1)) await expect(region(page, label).locator('p[aria-hidden="true"]')).toHaveText(said);
    },
  },
];

for (const width of [320, 1280])
  for (const { name, drawn } of CASES)
    test(`${width} ${name}: 통계 탭 순위 기록이 와도 아무것도 움직이지 않는다 @regression`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      let release;
      const held = new Promise((r) => (release = r));
      await page.route("**/api/characters/rank-history**", async (route) => {
        await held;
        await route.continue();
      });
      await watchShifts(page);
      const asked = page.waitForRequest((r) => r.url().includes("/api/characters/rank-history"));
      // Not gotoReady: the held request keeps the network busy.
      await page.goto(characterPath(name, "stats"), { waitUntil: "domcontentloaded" });
      await expect(region(page, "전체 순위").getByRole("status")).toContainText("순위 기록을 불러오고 있어요.");
      const request = await asked;
      expect(new URL(request.url()).searchParams.get("metric")).toBe("COMBAT_POWER");
      // The section and the 칭호 기록 panel below it, before the answer.
      const before = await settled(page);
      const mark = await shiftMark(page);
      release();
      await drawn(page);
      await nextFrame(page);
      const shift = await shiftsSince(page, mark);
      expect(shift.all, `흔들림 (${shift.moved})`).toBe(0);
      const after = await below(page);
      if (after.top !== before.top) console.log(`ABOVE-MOVED ${width} ${name} ${before.top} -> ${after.top}`);
      expect(after.gap).toBe(before.gap);
    });

for (const width of [320, 1280])
  test(`${width} 전투력 → 아이템 레벨: 그 기준의 순위로 바뀌고 아무것도 움직이지 않는다 @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    // The recorder starts with a page load: before it.
    await watchShifts(page);
    await gotoReady(page, characterPath("상세", "stats"));
    await expect(cells(page, "전체 순위").first()).toHaveText("1,500위");
    const control = page.getByRole("radiogroup", { name: "순위 기준" });
    await expect(control.getByRole("radio", { name: "전투력" })).toBeChecked();
    let release;
    const held = new Promise((r) => (release = r));
    await page.route("**/api/characters/rank-history**", async (route) => {
      await held;
      await route.continue();
    });
    const asked = page.waitForRequest((r) => r.url().includes("/api/characters/rank-history"));
    const before = await settled(page);
    const mark = await shiftMark(page);
    await control.getByRole("radio", { name: "아이템 레벨" }).click();
    expect(new URL((await asked).url()).searchParams.get("metric")).toBe("ITEM_LEVEL");
    // While the new ranks load, the old ones stay (no empty boxes in between).
    await expect(cells(page, "전체 순위").first()).toHaveText("1,500위");
    release();
    await expect(cells(page, "전체 순위")).toHaveText(["1,800위", "1,800위", "▲1,258"]);
    await expect(cells(page, "서버 순위").first()).toHaveText("160위");
    await expect(cells(page, "직업 순위").first()).toHaveText("70위");
    await nextFrame(page);
    const shift = await shiftsSince(page, mark);
    expect(shift.all, `흔들림 (${shift.moved})`).toBe(0);
    const after = await below(page);
    if (after.top !== before.top) console.log(`ABOVE-MOVED ${width} switch ${before.top} -> ${after.top}`);
    expect(after.gap).toBe(before.gap);
  });

test("순위 그래프: 화살표 키로 날짜를 옮기면 그날 순위와 날짜를 읽어 준다 @regression", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await gotoReady(page, characterPath("상세", "stats"));
  const panel = region(page, "전체 순위");
  const chart = panel.getByRole("img", { name: /전체 순위 변화 그래프/ });
  await chart.focus();
  await page.keyboard.press("ArrowLeft");
  // From today (1,500위) one record back: yesterday, 1,537위.
  await expect(panel.locator("figure p")).toContainText("1,537위");
  await expect(panel.locator("figure p")).not.toContainText("오전");
});
