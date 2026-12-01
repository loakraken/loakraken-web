// 회귀(api #1218): 목표 전투력 경로의 줄도 그 단계의 상세를 연다 — 앞 단계를 올린 뒤 기준(같은 칸 보석 9→10은 앞 단계 8→9
// 다음이라 사는 보석 10레벨 · 파는 보석 9레벨). 목표 경로와 다른 경로에서 센 답(캐릭터 · 시세 시각이 다름)은 보이지 않고
// 목표 경로를 한 번만 다시 받는다. 단계 상세가 없는 api(배포 전)는 지금 장비 기준 상세로 열고 카드가 그렇게 말한다.
// 줄의 대상은 글자 그대로의 단추라 줄 높이가 그대로다.
import { test, expect, specUpListPath } from "../support/fixtures.mjs";

const TARGET = "12507";
const goalOf = (page) => page.getByRole("region", { name: "목표 전투력" });
const steps = (page) => goalOf(page).getByRole("list", { name: "효율 순으로 고른 경로" }).getByRole("listitem");
async function findPath(page, name) {
  await page.goto(specUpListPath(name));
  const goal = goalOf(page);
  await goal.getByRole("textbox", { name: "목표 전투력" }).fill(TARGET);
  await goal.getByRole("button", { name: "경로 찾기" }).click();
  await expect(steps(page)).toHaveCount(3);
}
const open = (page, i) => steps(page).nth(i).getByRole("button").first().click();

test("2단계 줄은 그 단계의 상세: 사는 보석 10레벨 · 파는 보석 9레벨, 목표와 재화 가치를 그대로 보냄 @regression", async ({ page }) => {
  await findPath(page, "스펙목표단계");
  const asked = page.waitForRequest((r) => r.url().includes("/api/characters/spec-up/goal/steps/2?"));
  await open(page, 1);
  expect(new URL((await asked).url()).searchParams.get("targetCombatPower")).toBe(TARGET);
  const card = page.getByRole("dialog");
  await expect(card).toContainText("10레벨 겁화의 보석");
  await expect(card).toContainText("9레벨 겁화의 보석");
  await expect(card).not.toContainText("지금 장비 기준");
});

test("목표 경로와 다른 경로에서 센 답은 보이지 않고, 목표 경로는 한 번만 다시 받는다 @regression", async ({ page }) => {
  await findPath(page, "스펙목표단계바뀜");
  let goals = 0;
  page.on("request", (r) => r.url().includes("/api/characters/spec-up/goal?") && goals++);
  await open(page, 1);
  const card = page.getByRole("dialog");
  await expect(card).toContainText("이 후보가 바뀌었어요.");
  await expect(card).not.toContainText("겁화의 보석");
  await page.waitForTimeout(3000);
  expect(goals).toBe(1);
});

test("단계 상세가 없는 api면 지금 장비 기준 상세로 열고 카드가 그렇게 말한다 @regression", async ({ page }) => {
  await findPath(page, "스펙목표단계옛");
  const fallback = page.waitForRequest((r) => r.url().includes("/api/characters/spec-up/candidates/"));
  await open(page, 0);
  expect(decodeURIComponent(new URL((await fallback).url()).pathname)).toContain("GEM_LEVEL:0:9");
  const card = page.getByRole("dialog");
  await expect(card).toContainText("앞 단계를 올리기 전, 지금 장비 기준이에요.");
});

for (const width of [320, 1280])
  test(`${width}: 줄의 대상은 그림 없는 글자 단추(줄 안에 그대로), 키보드 초점 테두리가 보임 @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await findPath(page, "스펙목표단계");
    const target = steps(page).nth(0).getByRole("button").first();
    // The row's own text as the button: no picture, inline (the table's 28px picture button would make the row taller
    // than the room its skeleton held).
    await expect(target.locator("img, [data-grade]")).toHaveCount(0);
    if (width === 1280) {
      // A button set to inline computes as inline-block (it is its own box); either way it flows with the row's text.
      expect(["inline", "inline-block"]).toContain(await target.evaluate((el) => getComputedStyle(el).display));
    } else {
      // Phones: every step's target is its own 44px-high box inside its own row, so no tap area reaches over the next
      // step's (rows are 6px apart; a centred 44px area on a 20px line would).
      const boxes = await steps(page).evaluateAll((items) =>
        items.map((li) => {
          const row = li.getBoundingClientRect();
          const button = li.querySelector("button").getBoundingClientRect();
          return { top: row.top, bottom: row.bottom, buttonTop: button.top, buttonBottom: button.bottom, height: button.height };
        }),
      );
      for (const [i, box] of boxes.entries()) {
        expect(box.height, `${i + 1}단계 대상 높이`).toBeGreaterThanOrEqual(44);
        expect(box.buttonTop).toBeGreaterThanOrEqual(box.top - 0.5);
        expect(box.buttonBottom).toBeLessThanOrEqual(box.bottom + 0.5);
        if (i > 0) expect(box.top).toBeGreaterThanOrEqual(boxes[i - 1].bottom);
      }
    }
    await target.focus();
    await page.keyboard.press("Shift+Tab");
    await page.keyboard.press("Tab");
    expect(await target.evaluate((el) => getComputedStyle(el).outlineStyle)).not.toBe("none");
  });
