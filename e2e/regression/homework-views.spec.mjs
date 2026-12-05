// 숙제 체크 N31: 캐릭터 순서, 표 보기 / 카드 보기, 원정대 메모. 모두 이 브라우저에만 저장되고 새로고침 뒤에도 남는다.
// 캐릭터 순서는 레이드 순서와 같은 순서 목록(줄에서 ↑↓), 표는 캐릭터마다 한 줄 · 레이드마다 한 칸에 같은 체크와 같은 골드 합.
// 보기를 바꾸거나 저장된 보기를 읽어도 흔들림 0(320 · 1440), 320에서 표는 제 상자 안에서만 옆으로 넘어간다.
// 요청을 가로채지 않는다: 원정대는 시험 서버의 '상세' 원정대를 화면에서 불러온다.
import { test, expect, gotoReady, expectNoHorizontalOverflow } from "../support/fixtures.mjs";
import { watchShifts, shiftsDuring, shiftsSince } from "../support/shifts.mjs";

async function addRoster(page) {
  await gotoReady(page, "/tools/homework");
  await page.getByRole("textbox", { name: "캐릭터 이름" }).fill("상세");
  await page.getByRole("button", { name: "불러오기" }).click();
  await page.getByRole("button", { name: /^\d+명 추가$/ }).click();
  await expect(page.getByRole("region", { name: "상세 숙제" })).toBeVisible();
}

const cardNames = (page) => page.getByRole("region", { name: / 숙제$/ }).getByRole("heading", { level: 3 }).allInnerTexts();
const rowNames = (page) => page.getByRole("region", { name: "원정대 숙제 표" }).locator("tbody th[scope=row] [class*=rowName]").allInnerTexts();
/** The summary's "earned / possible" pair, e.g. "0G / 412,000G". */
const summaryGold = async (page) =>
  (await page.getByRole("region", { name: "이번 주 요약" }).innerText()).match(/([\d,]+G)\s*\/\s*([\d,]+G)/).slice(1, 3).join(" / ");

test("캐릭터 순서: 순서 목록 줄에서 ↓로 옮기면 카드 순서가 바뀌고 새로고침 뒤에도 남는다 @regression", async ({ page }) => {
  await addRoster(page);
  const before = await cardNames(page);
  expect(before.length, "원정대 캐릭터 2명 이상").toBeGreaterThan(1);

  const toggle = page.getByRole("button", { name: "캐릭터 순서" });
  const closed = await toggle.boundingBox();
  await toggle.click();
  const done = page.getByRole("button", { name: "완료" }).and(page.locator("[aria-expanded=true]"));
  await expect(done).toBeVisible();
  expect((await done.boundingBox()).width, "'캐릭터 순서'↔'완료' 폭 그대로").toBe(closed.width);

  const list = page.getByRole("list", { name: "캐릭터 순서" });
  await list.getByRole("listitem", { name: new RegExp(`^${before[0]}, 1번째`) }).focus();
  await page.keyboard.press("ArrowDown");
  await expect(page.getByRole("status").filter({ hasText: `${before[0]}: 2번째로 옮겼어요.` })).toBeAttached();
  await expect(list.getByRole("listitem", { name: new RegExp(`^${before[0]}, 2번째`) })).toBeFocused();
  const moved = [before[1], before[0], ...before.slice(2)];
  await expect.poll(() => cardNames(page)).toEqual(moved);

  await page.reload();
  await expect.poll(() => cardNames(page)).toEqual(moved);
  // The table follows the same order.
  await page.getByRole("button", { name: "표 보기" }).click();
  await expect.poll(() => rowNames(page)).toEqual(moved);
});

test("캐릭터 순서: 24명을 넘는 원정대도 모든 줄이 목록에 있고 마지막 캐릭터를 옮길 수 있다 @regression", async ({ page }) => {
  // There is no cap on how many characters a roster's homework holds (PM-프론트 #2377): 26 saved, no raids.
  await page.addInitScript(() => {
    const KST = 9 * 3600_000;
    const now = Date.now();
    const kst = new Date(now + KST);
    const day = (kst.getUTCDay() + 7 - 3) % 7;
    let week = Date.UTC(kst.getUTCFullYear(), kst.getUTCMonth(), kst.getUTCDate() - day, 6) - KST;
    if (week > now) week -= 7 * 86400_000;
    const characters = Array.from({ length: 26 }, (_, i) => ({
      name: `캐릭${String(i + 1).padStart(2, "0")}`,
      server: "시험서버",
      className: "블레이드",
      itemLevel: 1700 - i,
      gold: i < 6,
      raids: [],
    }));
    if (!localStorage.getItem("loakraken-homework"))
      localStorage.setItem("loakraken-homework", JSON.stringify({ version: 1, week, characters }));
  });
  await gotoReady(page, "/tools/homework");
  await page.getByRole("button", { name: "캐릭터 순서" }).click();
  const list = page.getByRole("list", { name: "캐릭터 순서" });
  await expect(list.getByRole("listitem")).toHaveCount(26);
  await list.getByRole("listitem", { name: /^캐릭26, 26번째/ }).focus();
  await page.keyboard.press("ArrowUp");
  await expect(list.getByRole("listitem", { name: /^캐릭26, 25번째/ })).toBeFocused();
  await expect.poll(async () => (await cardNames(page)).slice(-2)).toEqual(["캐릭26", "캐릭25"]);
  await page.reload();
  await expect.poll(async () => (await cardNames(page)).slice(-2)).toEqual(["캐릭26", "캐릭25"]);
});

test("표 보기: 표로 바꾸면 새로고침 뒤에도 표, 같은 체크와 같은 골드 합 @regression", async ({ page }) => {
  await addRoster(page);
  // Columns come from what the roster plans: every raid once.
  const titles = await page.locator("[class*=raidTitle]").allInnerTexts();
  const planned = [...new Set(titles.map((t) => t.replace(/\s+\S+$/, "")))].sort();

  const tableButton = page.getByRole("button", { name: "표 보기" });
  await tableButton.click();
  await expect(tableButton).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("button", { name: "카드 보기" })).toHaveAttribute("aria-pressed", "false");
  const table = page.getByRole("region", { name: "원정대 숙제 표" });
  await expect(table.getByRole("table")).toBeVisible();
  await expect(page.getByRole("region", { name: / 숙제$/ })).toHaveCount(0);
  const heads = await table.locator("thead th").allInnerTexts();
  expect(heads[0]).toBe("캐릭터");
  expect(heads.at(-1)).toBe("이번 주 골드");
  expect(heads.slice(1, -1).sort(), "레이드 칸 = 원정대가 고른 레이드, 하나씩").toEqual(planned);

  // The totals row is the summary's gold.
  const before = await summaryGold(page);
  await expect(table.locator("tfoot")).toContainText(before);

  // One raid ticked here: the summary moves, the totals row with it, and the card shows the raid done.
  const box = table.locator("tbody tr").first().getByRole("checkbox").first();
  const label = await box.getAttribute("aria-label");
  const raid = label.replace(/^\S+ /, "").replace(/, 골드 받음$/, "");
  await box.check();
  await expect.poll(() => summaryGold(page)).not.toBe(before);
  const after = await summaryGold(page);
  await expect(table.locator("tfoot")).toContainText(after);

  await page.reload();
  const reloaded = page.getByRole("region", { name: "원정대 숙제 표" });
  await expect(reloaded.getByRole("table")).toBeVisible();
  await expect(page.getByRole("button", { name: "표 보기" })).toHaveAttribute("aria-pressed", "true");
  await expect(reloaded.getByRole("checkbox", { name: label })).toBeChecked();
  expect(await summaryGold(page)).toBe(after);

  await page.getByRole("button", { name: "카드 보기" }).click();
  const first = page.getByRole("region", { name: / 숙제$/ }).first();
  await expect(first.getByRole("checkbox", { name: raid, exact: true })).toBeChecked();
  await expect(first.getByRole("group", { name: raid }).getByRole("checkbox", { name: /관문/ }).first()).toBeChecked();
});

test("원정대 메모: 적은 메모가 새로고침 뒤에도 남는다 @regression", async ({ page }) => {
  await addRoster(page);
  const memo = page.getByRole("textbox", { name: "원정대 메모" });
  await expect(memo).toHaveAttribute("maxlength", "200");
  await memo.fill("이번 주 하드 먼저, 목요일 공대");
  await expect(page.getByText("18/200자 · 이 브라우저에만 저장돼요")).toBeVisible();
  await page.reload();
  await expect(page.getByRole("textbox", { name: "원정대 메모" })).toHaveValue("이번 주 하드 먼저, 목요일 공대");
});

for (const width of [320, 1440])
  test(`${width} 보기를 바꾸거나 저장된 보기를 읽어도 흔들림 0, 표는 제 상자 안에서만 넘어간다 @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await watchShifts(page);
    await addRoster(page);

    const toTable = await shiftsDuring(page, () => page.getByRole("button", { name: "표 보기" }).click());
    await expect(page.getByRole("region", { name: "원정대 숙제 표" })).toBeVisible();
    expect(toTable.all, `표 보기로 바꿀 때 흔들림 (${toTable.moved})`).toBe(0);
    const wrap = page.getByRole("region", { name: "원정대 숙제 표" });
    if (width === 320) {
      const sizes = await wrap.evaluate((el) => ({ scroll: el.scrollWidth, client: el.clientWidth }));
      expect(sizes.scroll, "320: 표는 제 상자 안에서 옆으로 넘어감").toBeGreaterThan(sizes.client);
      // Keyboard back to the first raid column from the far right: the cell is not left under the pinned name.
      await wrap.evaluate((el) => (el.scrollLeft = el.scrollWidth));
      const firstBox = wrap.locator("tbody tr").first().getByRole("checkbox").first();
      await firstBox.focus();
      const [pinRight, boxLeft] = await firstBox.evaluate((el) => [
        el.closest("tr").querySelector("th").getBoundingClientRect().right,
        el.getBoundingClientRect().left,
      ]);
      expect(boxLeft, "포커스 받은 칸이 이름 칸 밑에 가려지지 않음").toBeGreaterThanOrEqual(pinRight - 1);
    }
    await expectNoHorizontalOverflow(page);

    // Saved as 표 보기: read when the page is opened again, nothing moves. Opened, not reloaded: a reload puts back
    // the scroll position, and the page then fills in under it (that path is not this feature's; reported apart).
    await gotoReady(page, "/tools/homework");
    await expect(wrap.getByRole("table")).toBeVisible();
    await page.waitForTimeout(800);
    const loadTable = await shiftsSince(page);
    expect(loadTable.all, `저장된 표 보기 읽기 흔들림 (${loadTable.moved})`).toBe(0);

    const toCards = await shiftsDuring(page, () => page.getByRole("button", { name: "카드 보기" }).click());
    await expect(page.getByRole("region", { name: "상세 숙제" })).toBeVisible();
    expect(toCards.all, `카드 보기로 바꿀 때 흔들림 (${toCards.moved})`).toBe(0);

    await gotoReady(page, "/tools/homework");
    await expect(page.getByRole("region", { name: "상세 숙제" })).toBeVisible();
    await page.waitForTimeout(800);
    const loadCards = await shiftsSince(page);
    expect(loadCards.all, `저장된 카드 보기 읽기 흔들림 (${loadCards.moved})`).toBe(0);
    await expectNoHorizontalOverflow(page);
  });
