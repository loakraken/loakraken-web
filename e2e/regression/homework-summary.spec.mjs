// 숙제 체크 N28: 요약의 대표 캐릭터 줄과 레이드별 완료 / 대상. 모두 이 브라우저에만 저장되고 새로고침 뒤에도 남는다.
// 대표는 카드와 표에서 한 번에 한 명, 그 캐릭터를 빼면 풀린다. 대표를 바꾸거나 레이드를 체크해도 흔들림 0(320 · 1440).
// 요청을 가로채지 않는다: 원정대는 시험 서버의 '상세' 원정대를 화면에서 불러온다.
import { test, expect, gotoReady, expectNoHorizontalOverflow } from "../support/fixtures.mjs";
import { watchShifts, shiftsDuring, shiftsSince } from "../support/shifts.mjs";

const NONE = "대표 캐릭터 없음 · 카드나 표에서 ‘대표’를 눌러 정해요";

async function addRoster(page) {
  await gotoReady(page, "/tools/homework");
  await page.getByRole("textbox", { name: "캐릭터 이름" }).fill("상세");
  await page.getByRole("button", { name: "불러오기" }).click();
  await page.getByRole("button", { name: /^\d+명 추가$/ }).click();
  await expect(page.getByRole("region", { name: "상세 숙제" })).toBeVisible();
}

const summary = (page) => page.getByRole("region", { name: "이번 주 요약" });
const cardNames = (page) => page.getByRole("region", { name: / 숙제$/ }).getByRole("heading", { level: 3 }).allInnerTexts();
/** The summary's first line as a reader gets it (the hidden twin is aria-hidden). */
const mainLine = (page) =>
  summary(page)
    .locator("p")
    .first()
    .evaluate((p) => [...p.children].find((c) => c.getAttribute("aria-hidden") !== "true")?.textContent ?? "");
const note = (page, text) => page.getByRole("status").filter({ hasText: text });
/** 레이드별 완료 / 대상 as read aloud: "약칭 난이도, N명 중 M명 완료". */
const raidRows = (page) => page.getByRole("list", { name: "레이드별 완료 / 대상" }).getByRole("listitem").allInnerTexts();
const totals = async (page) => {
  const rows = (await page.getByRole("list", { name: "레이드별 완료 / 대상" }).locator("li [class*=sr]").allTextContents()).map(
    (t) => t.match(/(\d+)명 중 (\d+)명 완료/).slice(1, 3).map(Number),
  );
  return { planned: rows.reduce((n, [p]) => n + p, 0), done: rows.reduce((n, [, d]) => n + d, 0) };
};
const statRaids = async (page) => {
  const text = await summary(page).getByRole("definition").nth(1).innerText();
  const [done, all] = text.split("/").map(Number);
  return { done, all };
};

test("대표 캐릭터: 카드에서 정하면 요약 첫 줄에 이름 · 레벨, 다른 캐릭터를 누르면 옮겨 가고 새로고침 뒤에도 남는다 @regression", async ({ page }) => {
  await addRoster(page);
  const [first, second] = await cardNames(page);
  expect(await mainLine(page)).toBe(NONE);

  const firstToggle = page.getByRole("button", { name: `${first} 대표 캐릭터` });
  await firstToggle.click();
  await expect(firstToggle).toHaveAttribute("aria-pressed", "true");
  await expect.poll(() => mainLine(page)).toMatch(new RegExp(`^대표 캐릭터 ${first} · [\\d,.]+$`));
  await expect(note(page, `${first}: 대표 캐릭터로 정했어요.`)).toBeAttached();

  // One at a time: the next press moves it.
  const secondToggle = page.getByRole("button", { name: `${second} 대표 캐릭터` });
  await secondToggle.click();
  await expect(secondToggle).toHaveAttribute("aria-pressed", "true");
  await expect(firstToggle).toHaveAttribute("aria-pressed", "false");
  await expect(page.getByRole("button", { name: /대표 캐릭터$/, pressed: true })).toHaveCount(1);
  await expect.poll(() => mainLine(page)).toContain(second);

  await page.reload();
  await expect(page.getByRole("button", { name: `${second} 대표 캐릭터` })).toHaveAttribute("aria-pressed", "true");
  await expect.poll(() => mainLine(page)).toContain(second);

  // 표 보기 shows the same 대표, and pressing it there clears it.
  await page.getByRole("button", { name: "표 보기" }).click();
  const inTable = page.getByRole("region", { name: "원정대 숙제 표" }).getByRole("button", { name: `${second} 대표 캐릭터` });
  await expect(inTable).toHaveAttribute("aria-pressed", "true");
  await inTable.click();
  await expect(inTable).toHaveAttribute("aria-pressed", "false");
  await expect.poll(() => mainLine(page)).toBe(NONE);
  await expect(note(page, `${second}: 대표 캐릭터에서 뺐어요.`)).toBeAttached();
  await page.reload();
  await expect.poll(() => mainLine(page)).toBe(NONE);
});

test("대표 캐릭터: 그 캐릭터를 빼면 대표도 풀리고, 다른 캐릭터를 빼면 그대로다 @regression", async ({ page }) => {
  await addRoster(page);
  const [first, second, third] = await cardNames(page);
  await page.getByRole("button", { name: `${second} 대표 캐릭터` }).click();
  await expect.poll(() => mainLine(page)).toContain(second);

  await page.getByRole("button", { name: `${third} 빼기` }).click();
  await expect.poll(() => mainLine(page)).toContain(second);
  await page.getByRole("button", { name: `${second} 빼기` }).click();
  await expect.poll(() => mainLine(page)).toBe(NONE);
  await expect(page.getByRole("button", { name: /대표 캐릭터$/, pressed: true })).toHaveCount(0);
  await page.reload();
  // Wait for the saved roster to be drawn before checking who is missing (an empty list contains no one).
  await expect.poll(() => cardNames(page)).toContain(first);
  expect(await cardNames(page)).not.toContain(second);
  await expect.poll(() => mainLine(page)).toBe(NONE);
});

test("레이드별 완료 / 대상: 계획한 레이드 · 난이도마다 한 줄, 체크하면 그 줄과 레이드 수가 같이 움직인다 @regression", async ({ page }) => {
  await addRoster(page);
  const rows = await raidRows(page);
  expect(rows.length, "계획된 레이드가 있는 원정대").toBeGreaterThan(0);
  expect(new Set(rows).size, "같은 레이드 · 난이도는 한 줄").toBe(rows.length);

  const before = await totals(page);
  const stat = await statRaids(page);
  expect(before).toEqual({ planned: stat.all, done: stat.done });

  // One raid checked in 표 보기 (the first cell, unchecked): one more done, the same as the 레이드 count.
  await page.getByRole("button", { name: "표 보기" }).click();
  const box = page.getByRole("region", { name: "원정대 숙제 표" }).locator("tbody tr").first().getByRole("checkbox").first();
  await expect(box).not.toBeChecked();
  await box.check();
  await expect.poll(() => totals(page)).toEqual({ planned: before.planned, done: before.done + 1 });
  expect((await statRaids(page)).done).toBe(stat.done + 1);
  await page.reload();
  await expect.poll(() => totals(page)).toEqual({ planned: before.planned, done: before.done + 1 });
});

for (const width of [320, 1440])
  test(`${width} 대표를 바꾸거나 레이드를 체크해도 흔들림 0, 대표 줄은 있을 때와 없을 때 높이가 같다 @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await watchShifts(page);
    await addRoster(page);
    const [first] = await cardNames(page);
    const line = summary(page).locator("p").first();
    const noneHeight = (await line.boundingBox()).height;

    const setMain = await shiftsDuring(page, () => page.getByRole("button", { name: `${first} 대표 캐릭터` }).click());
    expect(setMain.all, `대표 정할 때 흔들림 (${setMain.moved})`).toBe(0);
    expect((await line.boundingBox()).height, "대표 줄 높이: 있을 때 = 없을 때").toBe(noneHeight);
    await summary(page).screenshot({ path: test.info().outputPath(`summary-${width}.png`) });

    // Checks on a card (전체 완료) and in the table: the raid rows keep their width.
    const card = page.getByRole("region", { name: `${first} 숙제` });
    const checkCard = await shiftsDuring(page, () => card.getByRole("checkbox", { name: "전체 완료" }).click());
    await expect(card.getByRole("checkbox", { name: "전체 완료" })).toBeChecked();
    expect(checkCard.all, `카드 체크 흔들림 (${checkCard.moved})`).toBe(0);
    await page.getByRole("button", { name: "표 보기" }).click();
    const cell = page.getByRole("region", { name: "원정대 숙제 표" }).locator("tbody tr").nth(1).getByRole("checkbox").first();
    const checkCell = await shiftsDuring(page, () => cell.check());
    expect(checkCell.all, `표 체크 흔들림 (${checkCell.moved})`).toBe(0);

    const clearMain = await shiftsDuring(page, () =>
      page.getByRole("region", { name: "원정대 숙제 표" }).getByRole("button", { name: `${first} 대표 캐릭터` }).click(),
    );
    expect(clearMain.all, `대표 풀 때 흔들림 (${clearMain.moved})`).toBe(0);
    expect((await line.boundingBox()).height).toBe(noneHeight);
    await expectNoHorizontalOverflow(page);

    // Saved with a 대표: read on a real reload (#2378 is fixed in #2383), nothing moves while it is read.
    await page.getByRole("button", { name: "카드 보기" }).click();
    await page.getByRole("button", { name: `${first} 대표 캐릭터` }).click();
    await page.reload();
    await expect.poll(() => mainLine(page)).toContain(first);
    await page.evaluate(async () => {
      await document.fonts.ready;
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    });
    const load = await shiftsSince(page);
    expect(load.all, `저장된 대표 읽기 흔들림 (${load.moved})`).toBe(0);
    await expectNoHorizontalOverflow(page);
  });

// A name of 12 Hangul characters, saved before the page loads (no request is mocked): at 320 it ends in "…"
// on one line, 대표 and 빼기 stay inside the card, and the page does not scroll sideways, 대표 on or off.
const LONG = "가나다라마바사아자차카타";
test("320 긴 이름: 카드 머리에서 이름은 줄임표로 끝나고 대표 · 빼기는 카드 안, 표의 이름 칸도 넘치지 않는다 @regression", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 900 });
  await page.addInitScript((name) => {
    const KST = 9 * 3600_000;
    const now = Date.now();
    const kst = new Date(now + KST);
    const day = (kst.getUTCDay() + 7 - 3) % 7;
    let week = Date.UTC(kst.getUTCFullYear(), kst.getUTCMonth(), kst.getUTCDate() - day, 6) - KST;
    if (week > now) week -= 7 * 86400_000;
    const characters = [name, "짧은이름"].map((n, i) => ({
      name: n,
      server: "시험서버",
      className: "블레이드",
      itemLevel: 1700 - i,
      gold: true,
      raids: [],
    }));
    if (!localStorage.getItem("loakraken-homework"))
      localStorage.setItem("loakraken-homework", JSON.stringify({ version: 1, week, characters }));
  }, LONG);
  await watchShifts(page);
  await gotoReady(page, "/tools/homework");
  const card = page.getByRole("region", { name: `${LONG} 숙제` });
  const heading = card.getByRole("heading", { level: 3 });
  await expect(heading).toHaveText(LONG);

  const inside = async (where) => {
    const box = await card.boundingBox();
    for (const name of [`${LONG} 대표 캐릭터`, `${LONG} 빼기`]) {
      const b = await card.getByRole("button", { name }).boundingBox();
      expect(b.x, `${where}: ${name} 왼쪽`).toBeGreaterThanOrEqual(box.x);
      expect(b.x + b.width, `${where}: ${name} 오른쪽`).toBeLessThanOrEqual(box.x + box.width + 0.5);
    }
    expect(await heading.evaluate((h) => h.scrollWidth > h.clientWidth), `${where}: 이름은 줄임표`).toBe(true);
    const short = await page.getByRole("region", { name: "짧은이름 숙제" }).getByRole("heading", { level: 3 }).boundingBox();
    expect((await heading.boundingBox()).height, `${where}: 이름은 한 줄 (짧은 이름과 같은 높이)`).toBe(short.height);
    await expectNoHorizontalOverflow(page);
  };
  await inside("대표 없음");
  // The cut name is still whole for a pointer hover (title) and for a reader (the heading text above).
  await expect(heading).toHaveAttribute("title", LONG);
  const headHeight = (await heading.boundingBox()).height;
  const setMain = await shiftsDuring(page, () => card.getByRole("button", { name: `${LONG} 대표 캐릭터` }).click());
  expect(setMain.all, `긴 이름 대표 정할 때 흔들림 (${setMain.moved})`).toBe(0);
  await inside("대표");
  expect((await heading.boundingBox()).height).toBe(headHeight);
  await card.screenshot({ path: test.info().outputPath("long-name-320.png") });

  // 표 보기: the name stays within its 10em cap (cut there if longer) and ends before 대표, both inside the name
  // cell; 대표 is in reach; the table scrolls inside its own box only. Whether 12 Hangul are cut depends on the
  // face drawn: 10.24em in Kraken Sans (cut by 3px at 13px), 9.93em in its metric-matched fallback (fits), and
  // Kraken Sans is display: optional, so a run may draw either. What must hold is the same for both.
  await page.getByRole("button", { name: "표 보기" }).click();
  const table = page.getByRole("region", { name: "원정대 숙제 표" });
  const cellName = table.getByTitle(LONG);
  await expect(cellName).toHaveText(LONG);
  const mainInTable = table.getByRole("button", { name: `${LONG} 대표 캐릭터` });
  const fit = await cellName.evaluate((s) => {
    const box = s.getBoundingClientRect();
    const cell = s.closest("th").getBoundingClientRect();
    return { width: box.width, cap: parseFloat(getComputedStyle(s).maxWidth), right: box.right, cellLeft: cell.left, cellRight: cell.right, left: box.left };
  });
  expect(fit.width, "표 이름은 10em 안").toBeLessThanOrEqual(fit.cap + 0.5);
  expect(fit.left, "표 이름은 이름 칸 안").toBeGreaterThanOrEqual(fit.cellLeft);
  const button = await mainInTable.boundingBox();
  expect(fit.right, "표 이름은 대표 앞에서 끝남").toBeLessThanOrEqual(button.x);
  expect(button.x + button.width, "대표는 이름 칸 안").toBeLessThanOrEqual(fit.cellRight + 0.5);
  await expect(mainInTable).toBeInViewport();
  await expectNoHorizontalOverflow(page);
});
