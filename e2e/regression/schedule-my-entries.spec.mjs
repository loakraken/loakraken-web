// 내 일정(N29): /schedule에서 내 일정을 넣고 · 고치고 · 지운다. 이 브라우저에만 저장되고(서버 요청 없음), 고른 날의
// 공식 일정 뒤에 함께 보인다. 전체 / 공식 / 내 일정 보기는 주소(?show)에 남고, 첫 HTML부터 그 보기다.
// 저장된 내 일정이 있어도 흔들림 0(320 · 360 · 390 · 768 · 1440). 지난 한 번짜리 일정은 7일 뒤 지워진다.
import { test, expect, gotoReady } from "../support/fixtures.mjs";
import { watchShifts, shiftsSince } from "../support/shifts.mjs";

const KEY = "loakraken-my-schedule";

/**
 * Entries saved before the page loads (once per context); dates are days from today (KST). The page's clock is held
 * at this moment, so these dates and the page's today are one day even across KST midnight (PM-프론트 #2385).
 */
const seed = async (page, entries) => {
  await page.clock.setFixedTime(Date.now());
  await page.addInitScript(
    ({ key, entries }) => {
      if (localStorage.getItem(key)) return;
      const kst = (days) => new Date(Date.now() + 9 * 3_600_000 + days * 86_400_000).toISOString().slice(0, 10);
      localStorage.setItem(
        key,
        JSON.stringify({ version: 1, entries: entries.map(({ days, ...entry }) => ({ ...entry, date: kst(days) })) }),
      );
    },
    { key: KEY, entries },
  );
};
const saved = (page) => page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? "null"), KEY);
const mine = (page) => page.getByRole("region", { name: "내 일정" });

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
  await expect(page.locator("section[aria-label]").filter({ has: page.locator("h3") }).filter({ hasNotText: "내 일정" })).toHaveCount(0);

  // A category link keeps the view.
  await page.getByRole("navigation", { name: "일정 분류" }).getByRole("link", { name: "모험 섬" }).click();
  await expect(page).toHaveURL(/\/schedule\/adventure-island\?show=mine$/);
  await expect(view.getByRole("button", { name: "내 일정" })).toHaveAttribute("aria-pressed", "true");

  // The first HTML is the view asked for.
  const html = await (await page.request.get("/schedule?show=mine")).text();
  expect(html).toContain('aria-pressed="true">내 일정</button>');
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
  await seed(page, [
    { id: "old", title: "지난 것", days: -8, time: "12:00", weekly: false },
    { id: "week", title: "지난 주", days: -7, time: "12:00", weekly: false },
    { id: "weekly", title: "매주 것", days: -21, time: "12:00", weekly: true },
  ]);
  await page.addInitScript((key) => {
    const value = JSON.parse(localStorage.getItem(key));
    if (value.entries.length === 3) {
      value.entries.push({ id: "bad", title: "날짜 없음", time: "12:00" });
      localStorage.setItem(key, JSON.stringify(value));
    }
  }, KEY);
  await gotoReady(page, "/schedule");
  await expect.poll(async () => (await saved(page)).entries.map((entry) => entry.id)).toEqual(["week", "weekly"]);
});

for (const width of [320, 360, 390, 768, 1440])
  for (const show of ["", "?show=mine"])
    test(`${width} /schedule${show}: 저장된 내 일정이 있어도 처음 그림부터 흔들림 0 @regression`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await seed(page, [
        { id: "1", title: "길드 레이드", days: 0, time: "21:00", weekly: true },
        { id: "2", title: "아침 일정", days: 0, time: "08:00", weekly: false },
        { id: "3", title: "다른 날", days: 1, time: "08:00", weekly: false },
      ]);
      await watchShifts(page);
      await gotoReady(page, `/schedule${show}`);
      await expect(mine(page).getByRole("listitem")).toHaveCount(2);
      await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      const shifts = await shiftsSince(page);
      expect(shifts.all, `흔들림: ${shifts.moved}`).toBe(0);
    });
