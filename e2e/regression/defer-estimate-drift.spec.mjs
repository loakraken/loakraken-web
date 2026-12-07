// 회귀(#2460): 폰의 캐릭터 전투 탭은 첫 화면 아래 패널을 화면 가까이 올 때까지 그리지 않고, 그동안 데이터로 구한 높이
// (lib/character/defer-estimates.ts)로 자리를 잡는다(#2439). 그 높이는 CSS에서 잰 숫자를 더한 값이라, CSS가 바뀌면 조용히
// 틀어진다(뒤로 가기 · 새로고침으로 되살린 스크롤 위치에 다른 패널이 온다). 미루는 패널마다 그리기 전 높이와 그린 높이를
// 비교해 2px를 넘으면 실패한다. 내용이 다 찬 캐릭터(상세)와 적은 캐릭터(희소), 높이 단계(#2466)의 양쪽과 흔한 폰 폭.
// 예외 목록은 없다. 사이트 글꼴로 그린 때만 잰다(대체 글꼴은 줄바꿈이 달라 CSS와 상관없이 어긋난다).
// .panelHead 아래 여백을 10px 바꾸면 네 경우 모두 실패하는 것을 봤다(#2460).
import { test, expect, gotoReady, characterPath } from "../support/fixtures.mjs";
import { rankSettled } from "../support/deferred-panels.mjs";
import { drawnFace } from "../support/fonts.mjs";

/**
 * The site font asked for once before the page under test (as rank-panel-defer-height): with font-display optional a
 * cold first visit can draw the fallback face, whose wraps differ, so the heights would say nothing about the CSS.
 */
const warmSiteFont = async (page) => {
  await gotoReady(page, "/");
  await page.evaluate(() => Promise.all([document.fonts.load("12px kraken"), document.fonts.load("700 12px kraken")]));
};

const DEFERRED = ["보석", "아크 그리드", "카드", "순위", "특성", "각인", "아크 패시브", "조회수", "스킬"];

/**
 * Widths: both sides of every step (DEFER_STEPS in defer-estimates.ts: 353, 360, 384, 468, 481, 521, 552, 592, 636),
 * the smallest phones (320), common Android and iPhone widths (390, 412, 430), 640 and the last phone width (699).
 */
const WIDTHS = [320, 352, 353, 359, 360, 383, 384, 390, 412, 430, 467, 468, 480, 481, 520, 521, 551, 552, 591, 592, 635, 636, 640, 699];

/** Each deferred panel's height (border box) while it is not drawn yet, by title. A drawn one is left out. */
const undrawnHeights = (page) =>
  page.evaluate(() =>
    Object.fromEntries(
      [...document.querySelectorAll("#character-main section[data-defer]")]
        .filter((panel) => !panel.querySelector("h2").checkVisibility({ contentVisibilityAuto: true }))
        .map((panel) => [panel.getAttribute("aria-label"), Math.round(panel.getBoundingClientRect().height * 10) / 10]),
    ),
  );

const drawnHeights = (page, names) =>
  page.evaluate(
    (titles) =>
      Object.fromEntries(
        titles.map((title) => {
          const panel = document.querySelector(`#character-main section[aria-label="${title}"]`);
          return [title, panel.querySelector("h2").checkVisibility() ? Math.round(panel.getBoundingClientRect().height * 10) / 10 : null];
        }),
      ),
    names,
  );

test.describe("캐릭터 미루기 패널 높이 @regression", () => {
  test.beforeEach(() => test.skip(test.info().project.name !== "desktop-1440", "폭은 각 시험이 정한다"));

  for (const mock of ["상세", "희소"])
    for (const width of WIDTHS)
      test(`${mock} ${width}: 그리기 전 높이와 그린 높이가 2px 안이다`, async ({ page }) => {
        // A short screen: only the equipment panel is in it, so every deferred panel is still undrawn when measured.
        await page.setViewportSize({ width, height: 200 });
        await warmSiteFont(page);
        await gotoReady(page, characterPath(mock));
        expect(await drawnFace(page), "사이트 글꼴로 그림").toBe("site");
        if (mock === "희소") await rankSettled(page);
        else await page.getByRole("region", { name: "순위", exact: true }).getByText(/\d위$/).first().waitFor({ state: "attached" });
        await page.waitForLoadState("networkidle");
        const before = await undrawnHeights(page);
        // Every deferred panel this character has is measured undrawn (else the check would skip it).
        const present = await page.evaluate(
          (names) => names.filter((name) => document.querySelector(`#character-main section[aria-label="${name}"][data-defer]`)),
          DEFERRED,
        );
        expect(Object.keys(before).sort(), "그리기 전에 잰 패널").toEqual(present.sort());
        expect(present.length, "미루는 패널").toBeGreaterThanOrEqual(mock === "상세" ? 9 : 7);

        await page.addStyleTag({ content: "section[data-defer] { content-visibility: visible !important; }" });
        await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
        const after = await drawnHeights(page, present);
        // Every panel was measured drawn (a null would pass the check below without measuring anything).
        for (const name of present) expect(Number.isFinite(after[name]), `${name}: 그린 높이를 잼`).toBe(true);

        const rows = present.map((name) => ({ name, given: before[name], drawn: after[name], off: Math.round((after[name] - before[name]) * 10) / 10 }));
        const table = rows.map((r) => `${r.name} ${r.given}→${r.drawn} (${r.off})`).join(", ");
        test.info().annotations.push({ type: "heights", description: table });
        console.log(`[defer-drift] ${mock} ${width}: ${table}`);
        for (const { name, given, drawn, off } of rows)
          expect.soft(Math.abs(off), `${name}: 정해 둔 ${given}px, 그린 ${drawn}px`).toBeLessThanOrEqual(2);
      });
});
