// 회귀(api #1208): 추천 순서 줄은 그 단계의 상세를 연다 — 앞 단계를 올린 뒤 기준(같은 칸 보석 9→10은 앞 단계 8→9 다음이라
// 사는 보석 10레벨 · 파는 보석 9레벨). 경로와 다른 경로에서 센 답(캐릭터 · 시세 시각이 다름)은 보이지 않고 경로를 다시
// 받는다. 단계 상세가 없는 api(배포 전)는 지금 장비 기준 상세로 열고 카드가 그렇게 말한다.
import { test, expect, characterPath } from "../support/fixtures.mjs";

const answer = (page) => page.getByRole("region", { name: "추천 순서" });
const row = (page, i) => answer(page).locator("tbody tr").nth(i);
const open = (page, i) => row(page, i).locator('[data-cell="target"]').getByRole("button").first().click();

test("2단계 줄은 그 단계의 상세: 사는 보석 10레벨 · 파는 보석 9레벨, '지금 장비 기준' 안내 없음 @regression", async ({ page }) => {
  await page.goto(characterPath("스펙단계", "specup"));
  await expect(row(page, 1)).toContainText("9레벨 → 10레벨");
  const asked = page.waitForRequest((r) => r.url().includes("/api/characters/spec-up/path/steps/2?"));
  await open(page, 1);
  const sent = new URL((await asked).url()).searchParams;
  expect(sent.get("sort")).toBe("EFFICIENCY");
  const card = page.getByRole("dialog");
  await expect(card).toContainText("10레벨 겁화의 보석");
  await expect(card).toContainText("9레벨 겁화의 보석");
  await expect(card).not.toContainText("지금 장비 기준");
  await expect(page.getByText(/지금 장비 기준/)).toHaveCount(0);
});

test("1단계 줄은 1단계 상세(사는 보석 9레벨) @regression", async ({ page }) => {
  await page.goto(characterPath("스펙단계", "specup"));
  const asked = page.waitForRequest((r) => r.url().includes("/api/characters/spec-up/path/steps/1?"));
  await open(page, 0);
  await asked;
  const card = page.getByRole("dialog");
  await expect(card).toContainText("9레벨 겁화의 보석");
  await expect(card).toContainText("8레벨 겁화의 보석");
});

test("경로와 다른 경로에서 센 단계 답은 보이지 않고, 바뀌었다고 말하며 경로를 다시 받는다 @regression", async ({ page }) => {
  await page.goto(characterPath("스펙단계바뀜", "specup"));
  await expect(row(page, 1)).toBeVisible();
  const again = page.waitForRequest((r) => r.url().includes("/api/characters/spec-up/path?"));
  await open(page, 1);
  const card = page.getByRole("dialog");
  await expect(card).toContainText("이 후보가 바뀌었어요. 목록을 새로 불러오고 있어요.");
  await expect(card).not.toContainText("겁화의 보석");
  await again;
});

// codex P1 on #2117: an open card read the path again on every render (its row's step object is new each time), an
// endless stream of path requests. With the card left open: exactly one read again for the changed answer.
test("바뀐 단계 답의 카드를 열어 두어도 추천 순서는 한 번만 다시 받는다 @regression", async ({ page }) => {
  await page.goto(characterPath("스펙단계바뀜", "specup"));
  await expect(row(page, 1)).toBeVisible();
  await expect(answer(page)).not.toHaveAttribute("aria-busy", "true");
  let paths = 0;
  page.on("request", (r) => r.url().includes("/api/characters/spec-up/path?") && paths++);
  await open(page, 1);
  await expect(page.getByRole("dialog")).toContainText("이 후보가 바뀌었어요.");
  // Long enough for a loop to show (each read again takes a few ms on the mock).
  await page.waitForTimeout(3000);
  await expect(page.getByRole("dialog")).toBeVisible();
  expect(paths).toBe(1);
});

test("단계 상세가 없는 api면 지금 장비 기준 상세로 열고 카드가 그렇게 말한다 @regression", async ({ page }) => {
  // The mock list has this gem on slot 0 (the path mock moves its steps to slot 1): the candidate detail is served
  // from there, as an api before #1208 would answer the row's own candidate.
  await page.route("**/api/characters/spec-up/candidates/**", (route) =>
    route.fetch({ url: route.request().url().replace(/GEM_LEVEL(%3A|:)1(%3A|:)/, "GEM_LEVEL$10$2") }).then((response) => route.fulfill({ response })),
  );
  await page.goto(characterPath("스펙단계옛", "specup"));
  await expect(row(page, 0)).toBeVisible();
  const fallback = page.waitForRequest((r) => r.url().includes("/api/characters/spec-up/candidates/"));
  await open(page, 0);
  expect(decodeURIComponent(new URL((await fallback).url()).pathname)).toContain("GEM_LEVEL:1:9");
  const card = page.getByRole("dialog");
  await expect(card).toContainText("앞 단계를 올리기 전, 지금 장비 기준이에요.");
  await expect(card).toContainText("겁화의 보석");
});
