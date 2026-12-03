// 선택 상자 글꼴은 CSS 묶음 순서와 상관없이 같다(#2113, #2135). 도구 페이지의 기본 규칙(`.page`의 font: inherit)과 모듈의
// 선택 상자 규칙이 같은 무게였을 때는 늦게 읽힌 쪽이 이겼고, 상관없는 import 하나가 묶음 순서를 바꾸면 랭킹 직업 이름이
// 12 → 14px(320에서 잘림), 시뮬레이터 일괄 숫자가 고정폭으로 바뀌었다. 지금은 기본 규칙이 늘 아래이고, 모듈이 그린 글꼴을
// 스스로 적는다. 여기서는 그 결과를 바로 본다: 폭 예산을 넘기 전에, 글꼴이 바뀐 자리에서 실패한다.
// 빌드가 정한 순서 하나만 보면 다른 순서에서 깨지는 것을 놓치므로, 세 순서에서 같은지 본다: 빌드 그대로, 기본 규칙이
// 마지막, 모듈의 선택 상자 규칙이 마지막(두 규칙이 한 파일에 있어도 되도록 규칙 글자 그대로를 맨 뒤에 한 번 더 둔다).
import { test, expect, gotoReady } from "../support/fixtures.mjs";

/** The select's font against its parent's: size, weight and digit style. */
const fontOf = (locator) =>
  locator.evaluate((s) => {
    const c = getComputedStyle(s);
    const p = getComputedStyle(s.parentElement);
    return { size: c.fontSize, weight: c.fontWeight, digits: c.fontVariantNumeric, parentSize: p.fontSize, parentWeight: p.fontWeight };
  });

const ORDERS = ["빌드 그대로", "기본 규칙이 마지막", "모듈 규칙이 마지막"];

/**
 * Puts one side's select rules last: a copy of each matching rule (its own selector and declarations, so the same
 * weight; inside its @media when it has one) in a style element after every sheet. Returns how many of the copies set a font (the pointer rule alone does not count).
 */
const putLast = (page, order) =>
  page.evaluate((order) => {
    document.querySelectorAll("style[data-order-probe]").forEach((s) => s.remove());
    if (order === "빌드 그대로") return -1;
    // The tool page base (`.<hash>_page … [data-slot="select"]`) or a module's own select rule.
    const re =
      order === "기본 규칙이 마지막"
        ? /_page\b[^,{]*\[data-slot="select"\]/
        : /_(filters|statsBar|server|select|bulk|avatarBulk|mini)\b[^,{]*\[data-slot="select"\]/;
    const copies = [];
    let fonts = 0;
    const walk = (rules, wrap) => {
      for (const rule of rules) {
        if (rule.selectorText) {
          if (re.test(rule.selectorText)) {
            copies.push(wrap(rule.cssText));
            if (/(^|;\s*)font(-[a-z-]+)?\s*:/.test(rule.style.cssText)) fonts++;
          }
        } else if (rule.media && rule.cssRules) walk(rule.cssRules, (text) => wrap(`@media ${rule.media.mediaText} { ${text} }`));
      }
    };
    for (const sheet of document.styleSheets) {
      let rules;
      try {
        rules = sheet.cssRules;
      } catch {
        continue;
      }
      walk(rules, (text) => text);
    }
    const style = document.createElement("style");
    style.dataset.orderProbe = order;
    style.textContent = copies.join("\n");
    document.head.append(style);
    return fonts;
  }, order);

/** Runs `check` in each of the three orders; the two forced ones must have found rules to move. */
async function inEveryOrder(page, check) {
  for (const order of ORDERS) {
    const moved = await putLast(page, order);
    if (order !== "빌드 그대로") expect(moved, `${order}: 옮긴 글꼴 규칙`).toBeGreaterThan(0);
    await check(order);
  }
  await putLast(page, "빌드 그대로");
}

test("랭킹 · 통계 조건의 선택 상자는 이름표 글꼴, 전체 인구의 서버 선택은 제 글꼴 — 세 순서 모두 @regression", async ({ page }) => {
  await gotoReady(page, "/rankings");
  const rankings = page.locator('form[aria-label="랭킹 조건"] [data-slot="select"]');
  await expect(rankings.first()).toBeVisible();
  await inEveryOrder(page, async (order) => {
    for (const font of await Promise.all((await rankings.all()).map(fontOf))) {
      expect(font.size, `랭킹 · ${order}`).toBe(font.parentSize);
      expect(font.weight, `랭킹 · ${order}`).toBe(font.parentWeight);
    }
  });

  await gotoReady(page, "/stats");
  const stats = page.locator('form[aria-label="통계 조건"] [data-slot="select"]');
  await expect(stats.first()).toBeVisible();
  await inEveryOrder(page, async (order) => {
    for (const font of await Promise.all((await stats.all()).map(fontOf))) {
      expect(font.size, `통계 · ${order}`).toBe(font.parentSize);
      expect(font.weight, `통계 · ${order}`).toBe(font.parentWeight);
    }
  });

  await gotoReady(page, "/stats?tab=population");
  await page.getByRole("radio", { name: "직업별" }).or(page.getByRole("tab", { name: "직업별" })).or(page.getByRole("button", { name: "직업별" })).first().click();
  const server = page.locator('[class*="_server"] [data-slot="select"]');
  await expect(server).toBeVisible();
  await inEveryOrder(page, async (order) => {
    expect(await fontOf(server), `전체 인구 · ${order}`).toMatchObject({ size: "14px", weight: "500" });
  });
});

test("재련 계획의 작은 선택 상자는 고정폭 숫자, 시뮬레이터 일괄 선택은 비례 숫자 — 세 순서 모두 @regression", async ({ page }) => {
  await gotoReady(page, "/tools/refining");
  const mini = page.locator('[class*="_mini"] [data-slot="select"]');
  await expect(mini.first()).toBeVisible();
  await inEveryOrder(page, async (order) => {
    expect((await fontOf(mini.first())).digits, `재련 · ${order}`).toBe("tabular-nums");
  });

  await gotoReady(page, "/tools/combat-power");
  await page.getByRole("textbox", { name: "캐릭터 이름" }).fill("아바타읽지못함");
  await page.getByRole("button", { name: "불러오기" }).click();
  const bulk = page.getByRole("combobox", { name: "보석 모두 같은 레벨로" });
  await expect(bulk).toBeVisible();
  await inEveryOrder(page, async (order) => {
    const font = await fontOf(bulk);
    expect(font.digits, `시뮬레이터 · ${order}`).toBe("normal");
    expect(font.size, `시뮬레이터 · ${order}`).toBe(font.parentSize);
  });
});
