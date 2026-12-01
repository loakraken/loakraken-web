// 2부 날 캐릭터 화면(2부 대비 화면 목록 4): 공식 데이터에서 품질 · 연마 · 어빌리티 스톤 · 카르마 · 진화 · 도약이 빠져도
// (api가 null · 빈 값으로 보내는 꼴과 0 · 빈 목록으로 보내는 꼴 둘 다) 모든 탭이 오류 없이 그려진다: 콘솔 오류 없음,
// 'undefined' · 'NaN' 글자 없음, 내용 없이 테두리만 남은 상자 없음, 흔들림 없음(320 · 1280), 깨달음은 남는다.
import { test, expect, characterPath, gotoReady, expectNoHorizontalOverflow } from "../support/fixtures.mjs";
import { shiftsSince, watchShifts } from "../support/shifts.mjs";

// tests/mock/gear.mjs TWO_PART_ABSENT / TWO_PART_EMPTY.
const SHAPES = [
  ["빠진 값(null)", "이부필드없음"],
  ["빈 값(0 · 빈 목록)", "이부필드빈값"],
];
const TABS = [
  ["combat", "전투"],
  ["simulator", "시뮬레이터"],
  ["specup", "스펙업"],
  ["skills", "스킬"],
  ["arkpassive", "아크 패시브"],
  ["collectibles", "내실"],
  ["avatars", "아바타"],
  ["stats", "통계"],
  ["siblings", "원정대"],
  ["guild", "길드"],
  ["evidence", "세팅 점검"],
];

/** Boxes drawn with a border on all four sides but nothing inside (no text, no image, no control), bigger than a dot. */
const emptyBoxes = (page) =>
  page.locator("main").evaluate((main) => {
    const out = [];
    for (const el of main.querySelectorAll("*")) {
      const style = getComputedStyle(el);
      if (style.visibility === "hidden" || style.display === "none") continue;
      // A control is a bordered box with no text by nature.
      if (el.matches("input, select, textarea, button")) continue;
      const sides = ["Top", "Right", "Bottom", "Left"].filter((side) => parseFloat(style[`border${side}Width`]) > 0 && style[`border${side}Style`] !== "none");
      if (sides.length < 4) continue;
      const box = el.getBoundingClientRect();
      if (box.width < 24 || box.height < 24) continue;
      if (el.innerText.trim() || el.querySelector("img, svg, input, select, textarea, canvas, button, [role=img], [role=progressbar], [role=meter]"))
        continue;
      if (el.closest("[aria-hidden=true], [aria-busy=true]")) continue;
      out.push(`${el.tagName.toLowerCase()}.${String(el.className).slice(0, 60)} ${Math.round(box.width)}x${Math.round(box.height)}`);
    }
    return out;
  });

// Two trees (진화 gone, 깨달음 · 도약 kept, tests/mock/gear.mjs TWO_TREES): the effects grid at two tracks on a wide
// screen and one column on a phone (the data-trees rule must not outrank the phone's one-column rule), no shift.
for (const width of [320, 1280])
  test(`두 트리 ${width}: 활성 효과는 넓은 화면 두 칸 · 휴대폰 한 칸, 요약 카드는 두 칸, 흔들림 없음 @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await watchShifts(page);
    await gotoReady(page, characterPath("이부두트리", "arkpassive"));
    await expect(page.getByRole("tablist", { name: "아크 패시브 트리" }).getByRole("tab")).toHaveText([/^깨달음 95$/, /^도약 60$/]);
    // The effects columns: side by side only when wide (one row at 1280, two stacked at 320).
    const effects = page.locator("main div[data-trees]").filter({ has: page.getByRole("region", { name: "깨달음 활성 효과" }) });
    const rows = await effects.evaluate((grid) => new Set([...grid.children].map((cell) => Math.round(cell.getBoundingClientRect().top))).size);
    expect(rows, "활성 효과 줄 수").toBe(width === 320 ? 2 : 1);
    // The summary card: its two cells side by side at every width (as the three are today).
    const summary = page.locator("main dl[data-trees]");
    await expect(summary).toHaveAttribute("data-trees", "2");
    const summaryRows = await summary.evaluate((grid) => new Set([...grid.children].map((cell) => Math.round(cell.getBoundingClientRect().top))).size);
    expect(summaryRows, "요약 카드 줄 수").toBe(1);
    await page.waitForTimeout(500);
    const { all, moved } = await shiftsSince(page, 0);
    expect(all, `흔들림 (${moved})`).toBe(0);
  });

for (const [shape, name] of SHAPES)
  for (const width of [320, 1280])
    test.describe(`${shape} ${width}`, () => {
      for (const [tab, label] of TABS)
        test(`${label} 탭: 오류 · undefined · NaN · 빈 상자 · 흔들림 없음 @regression`, async ({ page }) => {
          await page.setViewportSize({ width, height: 900 });
          await watchShifts(page);
          await gotoReady(page, characterPath(name, tab));
          await expect(page.getByRole("heading", { name: `${label} 탭` })).toBeAttached();
          // Lazy parts and late answers settle.
          await page.waitForLoadState("networkidle");
          await page.waitForTimeout(500);
          const text = await page.locator("main").innerText();
          expect(text, "undefined · NaN · null 글자").not.toMatch(/\bundefined\b|\bNaN\b|\bnull\b/);
          expect(await emptyBoxes(page), "내용 없이 테두리만 남은 상자").toEqual([]);
          await expectNoHorizontalOverflow(page);
          if (tab === "arkpassive") {
            // 깨달음 stays (its tree tab, its points, its node). The screen follows the data: with 진화 · 도약 gone from
            // it they are not drawn at all; kept at 0 they are drawn with 0.
            const trees = page.getByRole("tablist", { name: "아크 패시브 트리" }).getByRole("tab");
            await expect(trees).toHaveText(name === "이부필드없음" ? [/^깨달음 95$/] : [/^진화 0$/, /^깨달음 95$/, /^도약 0$/]);
            await expect(page.getByRole("region", { name: "깨달음 활성 효과" })).toContainText("테스트 깨달음 노드");
            if (name === "이부필드없음") await expect(page.locator("main")).not.toContainText(/진화|도약/);
            // The grids are sized by the trees drawn: 깨달음 alone takes its row (no two empty tracks beside it); with
            // all three the grids are as before (no data-trees on them).
            const grids = page.locator("main [data-trees]");
            if (name === "이부필드없음") {
              await expect(grids).toHaveCount(2);
              const fill = await grids.evaluateAll((list) =>
                list.map((grid) => {
                  const width = grid.getBoundingClientRect().width;
                  return { trees: grid.dataset.trees, full: [...grid.children].every((cell) => Math.abs(cell.getBoundingClientRect().width - width) < 1) };
                }),
              );
              expect(fill).toEqual([{ trees: "1", full: true }, { trees: "1", full: true }]);
            } else await expect(grids).toHaveCount(0);
          }
          const { all, moved } = await shiftsSince(page, 0);
          expect(all, `흔들림 (${moved})`).toBe(0);
        });
    });
