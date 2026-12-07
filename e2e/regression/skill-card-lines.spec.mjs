// 회귀(#2466): 폰의 전투 탭 스킬 카드(짧은 카드)는 회색 줄을 둘로 나눈다. 레벨 · 룬이 첫 줄, 부위 파괴 · 카운터가 있으면 둘째
// 줄이다. 그래서 카드의 줄 수가 글이 꺾이는 곳이 아니라 데이터로 정해지고, 늦게 그리는 스킬 패널의 높이(defer-estimates)가
// 그 줄 수를 센다. 폰에서 카드는 320 폭의 카드(260px)보다 좁아지지 않는다(두 개씩은 592부터). 가장 좁은 카드(320, 592)에
// 가장 긴 값을 넣어도 두 줄이 각각 한 줄에 들어가는지 본다(사이트 글꼴, CI의 Linux와 Windows 모두). 넓은 화면은 한 줄 그대로.
import { test, expect, gotoReady, characterPath } from "../support/fixtures.mjs";
import { drawnFace } from "../support/fonts.mjs";

/** Longer than any real value: a 2-digit level, a rune name twice the real two letters, 부위 파괴 Lv.2 and 카운터. */
const LEVEL_RUNE = "Lv.14 · 질풍노도";
const BREAK = "부위 파괴 Lv.2 · 카운터";

const warmSiteFont = async (page) => {
  await gotoReady(page, "/");
  await page.evaluate(() => Promise.all([document.fonts.load("12px kraken"), document.fonts.load("700 12px kraken")]));
};

/** The first short skill card with a 부위 파괴 · 카운터 line, its lines filled with the longest values, measured. */
const longestCard = (page) =>
  page.evaluate(
    ([levelRune, breakText]) => {
      const panel = document.querySelector('#character-main section[aria-label="스킬"]');
      panel.style.contentVisibility = "visible";
      const card = [...panel.querySelectorAll("ul[data-compact] > li")].find((li) => li.querySelector("small > span"));
      const small = card.querySelector("small");
      const breakLine = small.querySelector(":scope > span");
      // The level and rune are the text before the break line's span.
      for (const node of [...small.childNodes]) if (node !== breakLine) node.remove();
      small.insertBefore(document.createTextNode(levelRune), breakLine);
      breakLine.lastChild.textContent = breakText;
      const lineHeight = parseFloat(getComputedStyle(small).lineHeight) || breakLine.getBoundingClientRect().height;
      return {
        width: card.getBoundingClientRect().width,
        smallLines: small.getBoundingClientRect().height / lineHeight,
        breakLines: breakLine.getBoundingClientRect().height / lineHeight,
        breakBlock: getComputedStyle(breakLine).display,
      };
    },
    [LEVEL_RUNE, BREAK],
  );

test.describe("스킬 카드의 부위 파괴 · 카운터 줄 @regression", () => {
  test.beforeEach(() => test.skip(test.info().project.name !== "desktop-1440", "폭은 각 시험이 정한다"));

  // The narrowest short card in each phone range: one a row at 320, two a row from 592.
  for (const width of [320, 592])
    test(`${width}: 가장 좁은 카드에서 가장 긴 값도 줄마다 한 줄`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await warmSiteFont(page);
      await gotoReady(page, characterPath("상세"));
      expect(await drawnFace(page), "사이트 글꼴로 그림").toBe("site");
      const card = await longestCard(page);
      expect(card.width, "카드 폭은 320의 카드보다 좁지 않다").toBeGreaterThanOrEqual(259.5);
      expect(card.breakBlock, "부위 파괴 · 카운터는 제 줄").toBe("block");
      expect(Math.round(card.breakLines), "부위 파괴 · 카운터 줄").toBe(1);
      expect(Math.round(card.smallLines), "회색 줄 전체(레벨 · 룬 + 부위 파괴 · 카운터)").toBe(2);
    });

  test("넓은 화면: 한 줄에 그대로", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await gotoReady(page, characterPath("상세"));
    const shown = await page.evaluate(() => {
      const card = [...document.querySelectorAll('#character-main section[aria-label="스킬"] ul[data-compact] > li')].find((li) =>
        li.querySelector("small > span"),
      );
      const breakLine = card.querySelector("small > span");
      return { display: getComputedStyle(breakLine).display, text: card.querySelector("small").textContent };
    });
    expect(shown.display).toBe("inline");
    expect(shown.text).toMatch(/ · (부위 파괴 Lv\.\d+|카운터)/);
  });
});
