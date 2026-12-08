// 회귀(#2540): 처음 쓸 때 코드를 받는 부분(캐릭터 화면 검색 목록, 머리글 검색 창과 그 물방울 바탕, 숙제 도구, 체크리스트, 순서
// 목록)은 코드가 오지 않아도(연결 끊김, 배포 뒤 옛 이름) 그 부분만 멈춘다. 전에는 Next의 영어 화면이 머리글까지 페이지 전체를
// 덮었다. 이제 검색 목록과 물방울 바탕은 조용히 빠지고(입력 칸은 그대로 검색), 검색 창은 열리던 자리에 한 줄, 숙제 도구 ·
// 체크리스트 · 순서 목록은 그 자리에 한 줄과 '다시 불러오기'가 나온다. 다시 쓰면(다시 초점, 다시 누름, 다시 불러오기) 코드를
// 다시 받아 그린다.
import { test, expect, gotoReady, fixtureIgnoresConsole } from "../support/fixtures.mjs";

const CHUNK = /\/_next\/static\/chunks\/[^?]+\.js(\?|$)/;
const ERROR_SCREEN = /This page couldn.t load|Application error/;

test.beforeEach(() => test.skip(test.info().project.name !== "desktop-1440", "한 번이면 된다(코드 받기, 너비와 무관)"));
// The fixture's blanket console check is off here; onlyExpectedErrors keeps every other error failing.
test.use({ allowConsoleErrors: true });

/**
 * The failing legs log on purpose (the failed script, the ChunkLoadError, React's report of what the part's boundary
 * caught): those lines only; any other console or page error still fails the test.
 */
function onlyExpectedErrors(page) {
  const allowed = /ChunkLoadError|Failed to load chunk|Failed to load resource|net::ERR_FAILED/;
  const errors = [];
  page.on("console", (m) => m.type() === "error" && !fixtureIgnoresConsole(m) && !allowed.test(m.text()) && errors.push(m.text()));
  page.on("pageerror", (e) => !allowed.test(String(e)) && errors.push(String(e)));
  return () => expect(errors, "예상한 것 말고 다른 콘솔 오류가 없어야 한다").toEqual([]);
}

/**
 * The scripts a part asks for: a second page does `open`, then `trigger`, and the scripts first asked for after the
 * trigger (until `until` resolves, when given) are the part's. Chunk names change with every build, so they are found,
 * not written down.
 */
async function scoutChunks(page, { open, trigger, until }) {
  const scout = await page.context().newPage();
  const asked = [];
  scout.on("request", (r) => CHUNK.test(r.url()) && asked.push(new URL(r.url()).pathname));
  await open(scout);
  await scout.waitForLoadState("networkidle");
  const before = new Set(asked);
  const from = asked.length;
  await trigger(scout);
  if (until) await until(scout);
  else await scout.waitForLoadState("networkidle");
  const part = new Set(asked.slice(from).filter((p) => !before.has(p)));
  // Same context as the test's page: what the scout saved (a roster) must not be there when the test opens the page.
  await scout.evaluate(() => localStorage.clear());
  await scout.close();
  expect(part.size, "이 부분이 받는 스크립트가 있어야 한다").toBeGreaterThan(0);
  return part;
}

/** Fails every ask for these scripts until `release()` (asks after that go through). */
async function failChunks(page, chunks) {
  const handler = (route) => route.abort("failed");
  const match = (url) => chunks.has(url.pathname);
  await page.route(match, handler);
  return () => page.unroute(match, handler);
}

/** The page is still ours: the header, no error screen. */
async function pageKept(page) {
  await expect(page.getByRole("banner")).toBeVisible();
  await expect(page.locator("body")).not.toContainText(ERROR_SCREEN);
}

const CHARACTER = `/character/${encodeURIComponent("전투력계산")}`;
const detailSearch = (page) => page.locator("#detail-search");

test("캐릭터 화면 검색 목록의 코드가 오지 않으면 목록만 빠지고, 다음 초점에 다시 받는다 @regression", async ({ page }) => {
  const check = onlyExpectedErrors(page);
  const chunks = await scoutChunks(page, {
    open: (p) => p.goto(CHARACTER),
    trigger: (p) => detailSearch(p).focus(),
    until: async (p) => {
      const panel = await detailSearch(p).getAttribute("aria-controls");
      await p.locator(`[id="${panel}"]`).waitFor({ state: "attached" });
    },
  });
  await gotoReady(page, CHARACTER);
  const release = await failChunks(page, chunks);
  const failedAsk = page.waitForEvent("requestfailed", (r) => chunks.has(new URL(r.url()).pathname));
  await detailSearch(page).focus();
  await failedAsk;
  await pageKept(page);
  await expect(page.getByRole("navigation", { name: "캐릭터 정보 탭" })).toBeVisible();
  // No list to point at: the field says it is closed, and still takes a name.
  await expect(detailSearch(page)).toHaveAttribute("aria-expanded", "false");
  await detailSearch(page).fill("다른캐릭터");
  await expect(detailSearch(page)).toHaveValue("다른캐릭터");
  // The code back: the next focus asks again, and the list is there.
  await release();
  await detailSearch(page).blur();
  await detailSearch(page).focus();
  const panel = await detailSearch(page).getAttribute("aria-controls");
  await expect(page.locator(`[id="${panel}"]`)).toBeAttached();
  await expect(detailSearch(page)).toHaveAttribute("aria-expanded", "true");
  check();
});

const headerSearch = (page) => page.getByRole("banner").getByRole("button", { name: "캐릭터 검색" });
const searchDialog = (page) => page.getByRole("dialog", { name: "캐릭터 검색" });
const searchFailed = (page) => page.getByRole("alert").filter({ hasText: "검색 창을 열지 못했어요. 다시 누르면 다시 불러와요." });

/**
 * The scripts the dialog asks for (its own and the liquid surface's, which it asks for once it is up and the page
 * idle), and among them the liquid surface's: those that hold its class name (liquid-pill.tsx, 'cmd-liquid').
 */
async function scoutSearch(page) {
  const scout = await page.context().newPage();
  const asked = [];
  scout.on("request", (r) => CHUNK.test(r.url()) && asked.push(new URL(r.url()).pathname));
  await scout.goto("/about");
  await scout.waitForLoadState("networkidle");
  const before = new Set(asked);
  const from = asked.length;
  await headerSearch(scout).click();
  await searchDialog(scout).waitFor();
  await scout.keyboard.type("가");
  await expect(scout.locator(".cmd-liquid")).toBeAttached();
  await scout.close();
  const all = [...new Set(asked.slice(from).filter((p) => !before.has(p)))];
  const liquid = new Set();
  for (const path of all) if ((await (await page.request.get(path)).text()).includes("cmd-liquid")) liquid.add(path);
  const dialog = new Set(all.filter((p) => !liquid.has(p)));
  expect(dialog.size, "검색 창 스크립트").toBeGreaterThan(0);
  expect(liquid.size, "물방울 바탕 스크립트").toBeGreaterThan(0);
  return { dialog, liquid };
}

test("머리글 검색 창의 코드가 오지 않으면 열리던 자리에 한 줄이 나오고, 다시 누르면 다시 받아 연다 @regression", async ({ page }) => {
  const check = onlyExpectedErrors(page);
  const { dialog } = await scoutSearch(page);
  await gotoReady(page, "/about");
  const release = await failChunks(page, dialog);
  await headerSearch(page).click();
  await expect(searchFailed(page)).toBeVisible();
  await pageKept(page);
  await expect(page.getByRole("main")).toBeVisible();
  await expect(searchDialog(page)).toHaveCount(0);
  // Esc puts the line away.
  await page.keyboard.press("Escape");
  await expect(searchFailed(page)).toHaveCount(0);
  await headerSearch(page).click();
  await expect(searchFailed(page)).toBeVisible();
  await release();
  await headerSearch(page).click();
  await expect(searchDialog(page)).toBeVisible();
  await expect(searchFailed(page)).toHaveCount(0);
  await expect(searchDialog(page).getByRole("combobox")).toBeFocused();
  check();
});

test("검색 창 물방울 바탕의 코드가 오지 않아도 검색 창은 그대로 쓴다(안내 없음) @regression", async ({ page }) => {
  const check = onlyExpectedErrors(page);
  const { liquid } = await scoutSearch(page);
  await gotoReady(page, "/about");
  await failChunks(page, liquid);
  const failedAsk = page.waitForEvent("requestfailed", (r) => liquid.has(new URL(r.url()).pathname));
  await headerSearch(page).click();
  await expect(searchDialog(page)).toBeVisible();
  await page.keyboard.type("가");
  await failedAsk;
  await page.waitForTimeout(500);
  await expect(searchDialog(page)).toBeVisible();
  await expect(searchDialog(page).getByRole("combobox")).toHaveValue("가");
  await expect(page.getByRole("alert").filter({ hasText: /불러오지 못했어요/ })).toHaveCount(0);
  // The header is hidden from the tree while the modal is open: checked once it is closed.
  await page.keyboard.press("Escape");
  await expect(searchDialog(page)).toHaveCount(0);
  await pageKept(page);
  check();
});

const toolFailed = (scope, what) => scope.getByRole("alert").filter({ hasText: `${what} 불러오지 못했어요.` });

test("숙제 도구의 코드가 오지 않으면 머리글은 두고 도구 자리에 한 줄, '다시 불러오기'로 다시 받는다 @regression", async ({ page }) => {
  const check = onlyExpectedErrors(page);
  // The tool comes after the page wakes (browser only): every script the page's HTML does not name is the tool's.
  const html = await (await page.request.get("/tools/homework")).text();
  let blocking = true;
  await page.route(
    (url) => CHUNK.test(url.href),
    (route) => (blocking && !html.includes(new URL(route.request().url()).pathname) ? route.abort("failed") : route.continue()),
  );
  await page.goto("/tools/homework");
  const line = toolFailed(page, "도구를");
  await expect(line).toBeVisible({ timeout: 15_000 });
  await pageKept(page);
  await expect(line.getByRole("button", { name: "새로고침" })).toBeVisible();
  blocking = false;
  await line.getByRole("button", { name: "다시 불러오기" }).click();
  await expect(page.getByRole("textbox", { name: "캐릭터 이름" })).toBeVisible();
  await expect(line).toHaveCount(0);
  check();
});

async function addCharacter(page) {
  await page.getByRole("textbox", { name: "캐릭터 이름" }).fill("상세");
  await page.getByRole("button", { name: "불러오기" }).click();
  await page.getByRole("button", { name: /^\d+명 추가$/ }).click();
  return page.getByRole("region", { name: "상세 숙제" });
}

const homework = async (p) => {
  await p.goto("/tools/homework");
  await p.getByRole("textbox", { name: "캐릭터 이름" }).waitFor();
};

test("체크리스트 · 순서 목록의 코드가 오지 않으면 그 자리에만 한 줄과 '다시 불러오기', 도구는 그대로 쓴다 @regression", async ({ page }) => {
  const check = onlyExpectedErrors(page);
  const checklist = await scoutChunks(page, {
    open: homework,
    trigger: async (p) => (await addCharacter(p)).waitFor(),
  });
  const arrange = await scoutChunks(page, {
    open: async (p) => {
      await homework(p);
      await (await addCharacter(p)).waitFor();
    },
    trigger: (p) => p.getByRole("region", { name: "상세 숙제" }).getByRole("button", { name: "순서 바꾸기" }).click(),
  });
  // Both parts' scripts fail (each part asks only for its own; one shared script would fail both anyway).
  await homework(page);
  const release = await failChunks(page, new Set([...checklist, ...arrange]));
  const card = await addCharacter(page);
  await expect(card).toBeVisible();
  const checklistLine = toolFailed(card, "체크리스트를");
  await expect(checklistLine).toBeVisible();
  // A small part of a working page: no reload button, the rest of the card works.
  await expect(checklistLine.getByRole("button", { name: "새로고침" })).toHaveCount(0);
  await card.getByRole("button", { name: "순서 바꾸기" }).click();
  const arrangeLine = toolFailed(card, "순서 목록을");
  await expect(arrangeLine).toBeVisible();
  await pageKept(page);
  await release();
  await checklistLine.getByRole("button", { name: "다시 불러오기" }).click();
  await expect(card.getByRole("checkbox", { name: "전체 완료" })).toBeVisible();
  await expect(checklistLine).toHaveCount(0);
  await arrangeLine.getByRole("button", { name: "다시 불러오기" }).click();
  await expect(card.getByRole("list", { name: "상세 레이드 순서" })).toBeVisible();
  await expect(arrangeLine).toHaveCount(0);
  check();
});
