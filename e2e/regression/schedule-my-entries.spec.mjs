// 내 일정(N29): /schedule에서 내 일정을 넣고 · 고치고 · 지운다. 이 브라우저에만 저장되고(서버 요청 없음), 고른 날의
// 공식 일정 뒤에 함께 보인다. 전체 / 공식 / 내 일정 보기는 주소(?show)에 남고, 첫 HTML부터 그 보기다.
// 저장된 내 일정이 있어도 없어도 흔들림 0(320 · 360 · 390 · 768 · 1440). 지난 한 번짜리 일정은 7일 뒤 지워진다.
// 공식 일정을 기다리거나 받지 못해도 내 일정은 보이고, 읽을 수 없는 저장 글은 덮어쓰지 않는다.
import { test, expect, gotoReady } from "../support/fixtures.mjs";
import { watchShifts, shiftsSince } from "../support/shifts.mjs";

const KEY = "loakraken-my-schedule";

/**
 * Entries saved before the page loads (once per context); dates are days from today (KST), `raw` items go in as
 * they are (one script: two init scripts run in no set order). The page's clock is held at this moment, so these
 * dates and the page's today are one day even across KST midnight (PM-프론트 #2385). `text`: this text instead.
 */
const seed = async (page, entries, { raw = [], text = null } = {}) => {
  await page.clock.setFixedTime(Date.now());
  await page.addInitScript(
    ({ key, entries, raw, text }) => {
      if (localStorage.getItem(key)) return;
      const kst = (days) => new Date(Date.now() + 9 * 3_600_000 + days * 86_400_000).toISOString().slice(0, 10);
      const dated = entries.map(({ days, ...entry }) => ({ ...entry, date: kst(days) }));
      localStorage.setItem(key, text ?? JSON.stringify({ version: 1, entries: [...dated, ...raw] }));
    },
    { key: KEY, entries, raw, text },
  );
};
// The server answers by its own clock, not the page's held one: a test started just before KST midnight could see the
// official day turn over mid-test while the seeded dates stay on the day before (codex P3-3 #2385). Start after it.
test.beforeEach(async () => {
  const left = 86_400_000 - ((Date.now() + 9 * 3_600_000) % 86_400_000);
  if (left > 90_000) return;
  test.setTimeout(test.info().timeout + left + 1_000);
  await new Promise((resolve) => setTimeout(resolve, left + 1_000));
});
const saved = (page) => page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? "null"), KEY);
const mine = (page) => page.getByRole("region", { name: "내 일정" });
/** Room below 내 일정 inside the board: 0 when the board ends with its content (no held room). */
const roomBelow = (page) =>
  mine(page).evaluate((section) => section.parentElement.getBoundingClientRect().bottom - section.getBoundingClientRect().bottom);

test("내 일정 추가 → 저장하면 그날 줄에 보이고, 초점은 그 줄의 수정, 새로고침 뒤에도 남는다 @regression", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  const calls = [];
  page.on("request", (request) => {
    if (request.method() !== "GET") calls.push(`${request.method()} ${request.url()}`);
  });
  await gotoReady(page, "/schedule");
  await mine(page).getByRole("button", { name: "내 일정 추가" }).click();
  const title = mine(page).getByRole("textbox", { name: "제목" });
  await expect(title).toBeFocused();
  // Nothing typed: the title is asked for, and focus goes to it.
  await mine(page).getByRole("button", { name: "저장" }).click();
  await expect(mine(page).getByRole("alert")).toHaveText("제목을 넣어 주세요.");
  await expect(title).toBeFocused();
  await title.fill("길드 레이드");
  await mine(page).getByRole("button", { name: "저장" }).click();
  await expect(mine(page).getByRole("alert")).toHaveText("날짜와 시간을 넣어 주세요.");
  await mine(page).getByLabel("시간").fill("21:30");
  await mine(page).getByRole("checkbox", { name: "매주 반복" }).check();
  await mine(page).getByRole("button", { name: "저장" }).click();

  const row = mine(page).getByRole("listitem").filter({ hasText: "길드 레이드" });
  await expect(row).toContainText("매주");
  await expect(row).toContainText("21:30");
  await expect(mine(page).getByRole("status")).toHaveText("내 일정을 저장했어요.");
  await expect(row.getByRole("button", { name: "길드 레이드 수정" })).toBeFocused();
  const stored = await saved(page);
  expect(stored.entries).toHaveLength(1);
  expect(stored.entries[0]).toMatchObject({ title: "길드 레이드", time: "21:30", weekly: true });
  expect(calls, "서버로 보낸 것 없음").toEqual([]);

  await page.reload();
  await expect(mine(page).getByRole("listitem").filter({ hasText: "길드 레이드" })).toBeVisible();
});

test("수정 · 삭제: 매주 일정은 모든 주에서 지워진다고 묻고, 지우면 초점은 내 일정 추가 @regression", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await seed(page, [
    { id: "w1", title: "주간 레이드", days: 0, time: "20:00", weekly: true },
    { id: "o1", title: "한 번", days: 0, time: "09:00", weekly: false },
  ]);
  await gotoReady(page, "/schedule");
  // By time: 09:00 before 20:00.
  await expect(mine(page).getByRole("listitem")).toHaveText([/한 번/, /주간 레이드/]);

  // Edit, then cancel: nothing changes, focus is back on the row's 수정.
  await mine(page).getByRole("button", { name: "한 번 수정" }).click();
  await mine(page).getByRole("textbox", { name: "제목" }).fill("바뀜");
  await mine(page).getByRole("button", { name: "취소" }).click();
  await expect(mine(page).getByRole("button", { name: "한 번 수정" })).toBeFocused();
  expect((await saved(page)).entries.map((entry) => entry.title)).toEqual(["주간 레이드", "한 번"]);

  // A one-off entry: the short question.
  await mine(page).getByRole("button", { name: "한 번 수정" }).click();
  await mine(page).getByRole("button", { name: "삭제" }).click();
  await expect(mine(page).getByText("삭제할까요?", { exact: true })).toBeVisible();
  await mine(page).getByRole("button", { name: "취소" }).click();
  await mine(page).getByRole("button", { name: "취소" }).click();

  // A weekly one: every week goes.
  await mine(page).getByRole("button", { name: "주간 레이드 수정" }).click();
  await mine(page).getByRole("button", { name: "삭제" }).click();
  await expect(mine(page).getByText("매주 반복 일정이에요. 모든 주에서 지워져요. 삭제할까요?")).toBeVisible();
  await expect(mine(page).getByRole("button", { name: "삭제" })).toBeFocused();
  await mine(page).getByRole("button", { name: "삭제" }).click();
  await expect(mine(page).getByRole("status")).toHaveText("내 일정을 삭제했어요.");
  await expect(mine(page).getByRole("button", { name: "내 일정 추가" })).toBeFocused();
  await expect(mine(page).getByRole("listitem")).toHaveText([/한 번/]);
  expect((await saved(page)).entries.map((entry) => entry.id)).toEqual(["o1"]);

  // The last one: the key goes (the next load holds no room), but this page keeps its room (click-path audit).
  await mine(page).getByRole("button", { name: "한 번 수정" }).click();
  await mine(page).getByRole("button", { name: "삭제" }).click();
  await mine(page).getByRole("button", { name: "삭제" }).click();
  await expect(mine(page).getByText("이 날은 내 일정이 없어요.")).toBeVisible();
  expect(await saved(page)).toBeNull();
  await expect(page.locator("[data-mine]")).toHaveCount(1);
});

test("지난 날짜로 넣은 한 번짜리 일정은 저장 뒤 바로 지워지지 않는다(정리는 열 때 한 번, click-path audit) @regression", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await gotoReady(page, "/schedule");
  const past = await page.evaluate(() => new Date(Date.now() + 9 * 3_600_000 - 10 * 86_400_000).toISOString().slice(0, 10));
  await mine(page).getByRole("button", { name: "내 일정 추가" }).click();
  await mine(page).getByRole("textbox", { name: "제목" }).fill("지난 기록");
  await mine(page).getByLabel("날짜").fill(past);
  await mine(page).getByLabel("시간").fill("09:00");
  await mine(page).getByRole("button", { name: "저장" }).click();
  await expect(mine(page).getByRole("status")).toHaveText("내 일정을 저장했어요.");
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  expect((await saved(page)).entries.map((entry) => entry.title)).toEqual(["지난 기록"]);
});

test("지난 날짜로 넣은 일정은 공식 → 전체로 다시 보여도 남는다(정리는 열 때 한 번, 다시 그릴 때마다가 아님, codex P3-1 #2385) @regression", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await gotoReady(page, "/schedule");
  const past = await page.evaluate(() => new Date(Date.now() + 9 * 3_600_000 - 10 * 86_400_000).toISOString().slice(0, 10));
  await mine(page).getByRole("button", { name: "내 일정 추가" }).click();
  await mine(page).getByRole("textbox", { name: "제목" }).fill("지난 기록");
  await mine(page).getByLabel("날짜").fill(past);
  await mine(page).getByLabel("시간").fill("09:00");
  await mine(page).getByRole("button", { name: "저장" }).click();
  await expect(mine(page).getByRole("status")).toHaveText("내 일정을 저장했어요.");
  const view = page.getByRole("group", { name: "일정 보기" });
  await view.getByRole("button", { name: "공식" }).click();
  await expect(mine(page)).toHaveCount(0);
  await view.getByRole("button", { name: "전체" }).click();
  await expect(mine(page)).toBeVisible();
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  expect((await saved(page)).entries.map((entry) => entry.title)).toEqual(["지난 기록"]);
});

// codex on #2391: cleared once per day, not once per JS load. Back the next day by links (no reload), the page clears
// again — a once-per-load flag kept stale entries until a reload, and with 50 of them every add said "full".
test("다음 날 새로고침 없이 링크로 돌아오면 지난 한 번짜리 일정을 다시 정리한다(codex #2391) @regression", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const start = Date.now();
  await page.clock.setFixedTime(start);
  await gotoReady(page, "/schedule");
  const today = await page.evaluate(() => new Date(Date.now() + 9 * 3_600_000).toISOString().slice(0, 10));
  await mine(page).getByRole("button", { name: "내 일정 추가" }).click();
  await mine(page).getByRole("textbox", { name: "제목" }).fill("오늘 한 번");
  await mine(page).getByLabel("날짜").fill(today);
  await mine(page).getByLabel("시간").fill("09:00");
  await mine(page).getByRole("button", { name: "저장" }).click();
  await expect(mine(page).getByRole("status")).toHaveText("내 일정을 저장했어요.");
  expect((await saved(page)).entries.map((entry) => entry.title)).toEqual(["오늘 한 번"]);
  await page.evaluate(() => (window.__sameLoad = true));

  await page.clock.setFixedTime(start + 9 * 86_400_000);
  await page.getByRole("link", { name: "LOAKraken 홈" }).click();
  await expect(page).toHaveURL(/\/$/);
  await page.getByRole("main").getByRole("link", { name: "주간 일정", exact: true }).click();
  await expect(page).toHaveURL(/\/schedule$/);
  await expect(mine(page)).toBeVisible();
  expect(await page.evaluate(() => window.__sameLoad)).toBe(true);
  await expect.poll(() => saved(page)).toBeNull();
});

// codex P3-2 #2385: the room is held only while 내 일정 is shown. Emptied in another tab while the view is 공식,
// 내 일정 then opens without an empty screen-tall room — whether it was held before (전체 first) or not (공식 first).
for (const first of ["", "?show=official"])
  test(`/schedule${first}: 공식 보기 동안 다른 탭에서 모두 지우면 내 일정을 눌러도 빈 자리를 잡지 않는다(codex P3-2 #2385) @regression`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await seed(page, [{ id: "a", title: "내 것", days: 0, time: "12:00", weekly: false }]);
    await gotoReady(page, `/schedule${first}`);
    const view = page.getByRole("group", { name: "일정 보기" });
    if (!first) {
      await expect(page.locator("[data-mine]")).toHaveCount(1);
      await view.getByRole("button", { name: "공식" }).click();
      await expect(mine(page)).toHaveCount(0);
    }
    const other = await page.context().newPage();
    await gotoReady(other, "/schedule?show=official");
    await other.evaluate((key) => localStorage.removeItem(key), KEY);
    await other.close();
    await view.getByRole("button", { name: "내 일정" }).click();
    await expect(mine(page).getByText("아직 내 일정이 없어요.", { exact: false })).toBeVisible();
    await expect(page.locator("[data-mine]")).toHaveCount(0);
    expect(await roomBelow(page)).toBeLessThan(1);
  });

test("보기: 공식 · 내 일정은 주소(?show)에, 처음 HTML부터 그 보기, 모르는 값은 전체, 분류를 옮겨도 남는다 @regression", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await seed(page, [{ id: "a", title: "내 것", days: 0, time: "12:00", weekly: false }]);
  await gotoReady(page, "/schedule");
  const view = page.getByRole("group", { name: "일정 보기" });
  await expect(view.getByRole("button", { name: "전체" })).toHaveAttribute("aria-pressed", "true");
  await expect(mine(page)).toBeVisible();

  await view.getByRole("button", { name: "공식" }).click();
  await expect(page).toHaveURL(/\/schedule\?show=official$/);
  await expect(mine(page)).toHaveCount(0);

  await view.getByRole("button", { name: "내 일정" }).click();
  await expect(page).toHaveURL(/\/schedule\?show=mine$/);
  await expect(mine(page)).toBeVisible();
  // The category links carry the view too (a new tab, a copied link: codex P3-3).
  const categories = page.getByRole("navigation", { name: "일정 분류" });
  await expect(categories.getByRole("link", { name: "모험 섬" })).toHaveAttribute("href", "/schedule/adventure-island?show=mine");
  await expect(categories.getByRole("link", { name: "전체" })).toHaveAttribute("href", "/schedule?show=mine");
  await expect(page.locator("section[aria-label]").filter({ has: page.locator("h3") }).filter({ hasNotText: "내 일정" })).toHaveCount(0);

  // A category link keeps the view.
  await page.getByRole("navigation", { name: "일정 분류" }).getByRole("link", { name: "모험 섬" }).click();
  await expect(page).toHaveURL(/\/schedule\/adventure-island\?show=mine$/);
  await expect(view.getByRole("button", { name: "내 일정" })).toHaveAttribute("aria-pressed", "true");

  // The first HTML is the view asked for.
  const html = await (await page.request.get("/schedule?show=mine")).text();
  expect(html).toContain('aria-pressed="true">내 일정</button>');
  expect(html).toContain('href="/schedule/adventure-island?show=mine"');
  const official = await (await page.request.get("/schedule?show=official")).text();
  expect(official).not.toContain("my-schedule-heading");

  // Back to 전체: the address loses ?show. An unknown value reads as 전체 and leaves the address.
  await view.getByRole("button", { name: "전체" }).click();
  await expect(page).toHaveURL(/\/schedule\/adventure-island$/);
  await gotoReady(page, "/schedule?show=xyz");
  await expect(view.getByRole("button", { name: "전체" })).toHaveAttribute("aria-pressed", "true");
  await expect(page).toHaveURL(/\/schedule$/);
});

test("예전 상태: 지난 한 번짜리 일정은 7일 뒤 지워지고, 매주 일정 · 읽을 수 없는 항목은 그대로 · 버림 @regression", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  // Away from the 7-day edge (codex P3-4): the exact −7 / −8 edge is in the pruneOld unit.
  await seed(
    page,
    [
      { id: "old", title: "지난 것", days: -10, time: "12:00", weekly: false },
      { id: "week", title: "며칠 전", days: -5, time: "12:00", weekly: false },
      { id: "weekly", title: "매주 것", days: -21, time: "12:00", weekly: true },
    ],
    { raw: [{ id: "bad", title: "날짜 없음", time: "12:00" }] },
  );
  await gotoReady(page, "/schedule");
  await expect.poll(async () => (await saved(page)).entries.map((entry) => entry.id)).toEqual(["week", "weekly"]);
});

test("공식 일정을 기다리거나 받지 못해도 내 일정은 고른 날로 보인다(codex P2-2 #2385) @regression", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  // One weekly entry on each weekday: every day of the week has exactly one.
  await seed(
    page,
    Array.from({ length: 7 }, (_, i) => ({ id: `d${i}`, title: `요일 ${i}`, days: -7 + i, time: "10:00", weekly: true })),
  );
  let hold = true;
  // Held, then a server error (a 5xx the fixture does not count: the visible message is checked).
  await page.route("**/api/home/schedule?date=*", (route) =>
    hold ? undefined : route.fulfill({ status: 503, contentType: "application/json", body: "{}" }),
  );
  await gotoReady(page, "/schedule?show=mine");
  await expect(mine(page).getByRole("listitem")).toHaveCount(1);
  const days = page.getByRole("button", { name: /^\d+일 [월화수목금토일]요일/ });
  const other = days.and(page.locator(":not([data-today])")).first();
  const today = (await mine(page).getByRole("listitem").textContent()).trim();
  await other.click();
  // The official answer for that day is held (the day strip still marks the shown answer's day): 내 일정 already
  // shows the picked day's entry.
  await expect(mine(page).getByRole("listitem")).toHaveCount(1);
  await expect(mine(page).getByRole("listitem")).not.toHaveText(today);

  // In 전체, a failed answer says so, and 내 일정 stays.
  hold = false;
  await gotoReady(page, "/schedule");
  await days.and(page.locator(":not([data-today])")).first().click();
  await expect(page.getByText("일정을 불러오지 못했어요.")).toBeVisible({ timeout: 15_000 });
  await expect(mine(page).getByRole("listitem")).toHaveCount(1);
  await expect(mine(page).getByRole("button", { name: "내 일정 추가" })).toBeVisible();
});

test("읽을 수 없는 저장 글(나중 버전)은 그대로 두고 넣기를 막는다(codex P2-1 #2385) @regression", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  const later = JSON.stringify({ version: 2, entries: [{ id: "x", title: "새 모양" }] });
  await seed(page, [], { text: later });
  await gotoReady(page, "/schedule?show=mine");
  await expect(mine(page).getByText("저장된 내 일정을 읽을 수 없어 그대로 두었어요. 지금은 넣거나 고칠 수 없어요. 페이지를 새로고침해 보세요.")).toBeVisible();
  await expect(mine(page).getByRole("button", { name: "내 일정 추가" })).toHaveCount(0);
  expect(await page.evaluate((key) => localStorage.getItem(key), KEY)).toBe(later);
});

for (const width of [320, 360, 390, 768, 1440])
  for (const show of ["", "?show=mine"])
    for (const withEntries of [true, false])
      test(`${width} /schedule${show}: 저장된 내 일정이 ${withEntries ? "있어도" : "없어도"} 처음 그림부터 흔들림 0 @regression`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 });
        if (withEntries)
          await seed(page, [
            { id: "1", title: "길드 레이드", days: 0, time: "21:00", weekly: true },
            { id: "2", title: "아침 일정", days: 0, time: "08:00", weekly: false },
            { id: "3", title: "다른 날", days: 1, time: "08:00", weekly: false },
          ]);
        await watchShifts(page);
        await gotoReady(page, `/schedule${show}`);
        if (withEntries) await expect(mine(page).getByRole("listitem")).toHaveCount(2);
        else await expect(mine(page).getByText(show ? "아직 내 일정이 없어요." : "이 날은 내 일정이 없어요.", { exact: false })).toBeVisible();
        await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
        const shifts = await shiftsSince(page);
        expect(shifts.all, `흔들림: ${shifts.moved}`).toBe(0);
        // No room held when nothing is saved (codex P3-5): the board ends with its content (codex P3-4: measured, so
        // the leg fails on a room held another way, as on 0275caea).
        const held = await page.evaluate(() => document.querySelector("[data-mine]") !== null);
        expect(held).toBe(withEntries);
        if (!withEntries) expect(await roomBelow(page)).toBeLessThan(1);
      });
