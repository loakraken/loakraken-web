// 레이드 컨닝페이퍼 한 장 보기(PM 총괄 12-05): 관문마다 HP 줄 사다리에 패턴을 그 줄에 놓고(순서대로, 비율 아님),
// 줄 정보가 없는 패턴은 '줄 정보 없음' 목록에 따로 둔다(짐작한 줄에 놓지 않음). 보기는 주소(?view=sheet)에 남고 처음
// HTML부터 그 보기라 흔들림 0(320 · 390 · 1440). 인쇄는 고른 보기의 관문 칸만, 단추 없이, 테마와 상관없이 검은 글씨.
import { test, expect, gotoReady } from "../support/fixtures.mjs";
import { watchShifts, shiftsSince } from "../support/shifts.mjs";

const PATH = "/tools/raid-cheatsheet";
const card = (page, name) => page.getByRole("region", { name });
const unlined = (page) => page.getByRole("region", { name: "줄 정보 없음" });

for (const width of [320, 390, 1440])
  test(`${width} ?view=sheet: 처음 그림부터 한 장 보기, 흔들림 0 @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await watchShifts(page);
    await gotoReady(page, `${PATH}?view=sheet`);
    const gate = card(page, "1관문 · 카제로스");
    await expect(gate.getByRole("group", { name: "보기" }).getByRole("button", { name: "한 장 보기" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(gate).toContainText("1000~700줄");
    await expect(unlined(page)).toBeVisible();
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const shifts = await shiftsSince(page);
    expect(shifts.all, `흔들림: ${shifts.moved}`).toBe(0);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });

test("사다리: 줄 순서대로 놓고, 줄 정보가 없는 패턴은 모두 '줄 정보 없음'에, 비율이 아니라는 안내 @regression", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await gotoReady(page, `${PATH}?view=sheet`);
  const gate = card(page, "1관문 · 카제로스");
  await expect(gate).toContainText("총 1000줄");
  const lines = await gate.locator("ol > li > span:first-child").allTextContents();
  expect(lines).toEqual(["1000~700줄", "900줄", "700줄", "700~300줄", "300~0줄"]);
  // The 5 time · gauge patterns of this gate have no line: all in the list, none on the ladder.
  await expect(unlined(page).getByRole("listitem")).toHaveCount(5);
  await expect(unlined(page)).toContainText("전기 장판 + 회오리");
  await expect(gate.locator("ol").getByText("전기 장판 + 회오리")).toHaveCount(0);
  await expect(gate).toContainText("줄 간격은 실제 체력 비율과 달라요.");
  // No counterShort: the whole counterplay, never cut after its first sentence (code review P2).
  await expect(gate.locator("ol")).toContainText("딜러가 협동 카운터, 서포터가 일반 카운터. 실패하면 넓은 범위 피해.");
});

test("총 줄 수가 없는 관문(세르카)은 가장 높은 줄부터, 줄이 다 있으면 '줄 정보 없음'은 없다 @regression", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await gotoReady(page, `${PATH}?raid=serka&view=sheet`);
  const gate = card(page, "1관문 · 세르카");
  await expect(gate).toContainText("총 줄 수 정보가 없어, 패턴이 나오는 가장 높은 줄부터 그렸어요.");
  await expect(gate).not.toContainText(/총 \d+줄/);
  const lines = await gate.locator("ol > li > span:first-child").allTextContents();
  expect(lines).toEqual(["235줄", "195줄", "180줄", "100줄", "80줄"]);
  await expect(unlined(page)).toHaveCount(0);
});

// No gate of the data is without lines since the 벨가르딘 2관문 gimmicks (12-05); that case is a unit test (gateSheet).
test("벨가르딘 2관문: 줄이 알려진 기믹 넷만 사다리에, 짧은 대응은 따로 쓴 한 줄(없으면 대응 전체), 통상 · 잡기는 '줄 정보 없음' @regression", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await gotoReady(page, `${PATH}?raid=belgardin&gate=2&view=sheet`);
  const gate = card(page, "2관문 · 페투스 안 크라그마");
  const lines = await gate.locator("ol > li > span:first-child").allTextContents();
  expect(lines).toEqual(["360줄", "320줄", "280줄", "200줄"]);
  const ladder = gate.locator("ol");
  // Long counterplays (rows 1-2): the short line, not the whole text.
  await expect(ladder).toContainText("촉수마다 필요한 딜만, 주력기는 그로기에");
  await expect(ladder).not.toContainText("주력기는 아껴 두었다가");
  await expect(ladder).toContainText("남길 장로 수 미리 정하기");
  await expect(ladder).not.toContainText("두 마리를 남긴 채");
  // Short counterplays (rows 3-4, 저스트 가드 · 무력화): no short line, the whole counterplay.
  await expect(ladder).toContainText("보스의 백·헤드 위치를 미리 맞춰 두고, 가드 뒤에 생기는 틈을 딜 시간으로 쓴다.");
  await expect(ladder).toContainText("보스의 백·헤드 위치를 맞춰 두고 무력화와 딜을 같이 넣는다.");
  await expect(gate).toContainText("총 줄 수 정보가 없어, 패턴이 나오는 가장 높은 줄부터 그렸어요.");
  await expect(gate).not.toContainText("이 관문은 패턴이 나오는 줄 정보가 아직 없어요.");
  await expect(unlined(page).getByRole("listitem")).toHaveCount(13);
});

test("끝 줄만 알려진 패턴('300줄까지')은 시작 줄을 짐작하지 않고 그 줄 자리에(같은 줄이면 '-부터' 앞), 목록에도 같은 글 @regression", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await gotoReady(page, `${PATH}?gate=2&view=sheet`);
  const gate = card(page, "2관문 · 카제로스");
  const lines = await gate.locator("ol > li > span:first-child").allTextContents();
  expect(lines).toEqual(["700줄부터", "300줄까지", "300줄부터"]);
  await expect(unlined(page).getByRole("listitem")).toHaveCount(6);
  await page.getByRole("group", { name: "보기" }).getByRole("button", { name: "목록" }).click();
  await expect(gate.getByText("300줄까지")).toHaveCount(4);
  await expect(gate.getByText("줄 구간 정보 없음")).toHaveCount(6);
});

test("보기는 주소(?view)에, 목록은 주소에서 빠지고, 모르는 값은 목록, 대표 주소에는 없다 @regression", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await gotoReady(page, `${PATH}?view=map`);
  const view = page.getByRole("group", { name: "보기" });
  await expect(view.getByRole("button", { name: "목록" })).toHaveAttribute("aria-pressed", "true");
  await expect(page).toHaveURL(new RegExp(`${PATH}$`));
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", new RegExp(`${PATH}$`));

  await view.getByRole("button", { name: "한 장 보기" }).click();
  await expect(page).toHaveURL(new RegExp(`${PATH}\\?view=sheet$`));
  await expect(unlined(page)).toBeVisible();
  await page.getByRole("radio", { name: "2관문" }).click();
  await expect(page).toHaveURL(/[?&]gate=2/);
  await expect(page).toHaveURL(/[?&]view=sheet/);
  await view.getByRole("button", { name: "목록" }).click();
  await expect(page).not.toHaveURL(/view=/);
  await expect(unlined(page)).toHaveCount(0);
});

test("인쇄: 고른 보기의 관문 칸만(목록이면 목록), 단추 · 고르기 · 사이트 머리 없이, 어두운 테마도 검은 글씨 @regression", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.addInitScript(() => {
    window.print = () => {
      window.__printed = (window.__printed ?? 0) + 1;
    };
  });
  await gotoReady(page, PATH);
  await page.getByRole("button", { name: "인쇄하기" }).click();
  expect(await page.evaluate(() => window.__printed)).toBe(1);

  await page.evaluate(() => document.documentElement.setAttribute("data-theme", "dark"));
  await page.emulateMedia({ media: "print" });
  const gate = card(page, "1관문 · 카제로스");
  // 목록 open: the list prints, not a blank page.
  await expect(gate.getByRole("heading", { level: 3, name: "어글자 3연타" })).toBeVisible();
  await expect(page.getByRole("button", { name: "인쇄하기" })).toBeHidden();
  await expect(page.getByRole("group", { name: "보기" })).toBeHidden();
  await expect(page.getByRole("region", { name: "레이드와 관문" })).toBeHidden();
  await expect(page.getByRole("heading", { level: 1, name: "레이드 컨닝페이퍼" })).toBeHidden();
  await expect(page.getByRole("banner")).toBeHidden();
  await expect(page.getByRole("region", { name: "사이트 정보" })).toBeHidden();
  // A white sheet under the ink, the dark theme's page color gone (when background graphics print).
  const paper = await page.evaluate(() => [document.documentElement, document.body].map((el) => getComputedStyle(el).backgroundColor));
  expect(paper).toEqual(["rgb(255, 255, 255)", "rgb(255, 255, 255)"]);
  // No screen-high room in print (one page area exactly; a margin above it would spill an empty page).
  expect(await page.evaluate(() => getComputedStyle(document.querySelector(".page-room")).minHeight)).toBe("0px");
  const ink = await gate.getByRole("heading", { level: 3, name: "어글자 3연타" }).evaluate((el) => getComputedStyle(el).color);
  expect(ink).toBe("rgb(0, 0, 0)");

  await page.emulateMedia({ media: "screen" });
  await page.getByRole("group", { name: "보기" }).getByRole("button", { name: "한 장 보기" }).click();
  await page.emulateMedia({ media: "print" });
  await expect(unlined(page)).toBeVisible();
  await expect(gate).toContainText("1000~700줄");
  await expect(page.getByRole("button", { name: "인쇄하기" })).toBeHidden();
});
