// 회귀(사용자 11-02): 아바타 탭에 아바타마다 성향(지성·담력·매력·친절) 점수, 맨 위에 장착한 아바타의 성향 합계.
// 합계는 아바타 몫만이고 캐릭터 전체 성향(내실 탭)이 아님을 밝힌다. 성향이 없는 아바타(이동 효과)는 줄이 없다.
// 서버에서 함께 그려져 흔들림 0, 좁은 화면에서도 넘침 없음. 320~1280 · 라이트 · 다크에서 성향 줄은 한 줄로, 잘리지 않고,
// 배경과 4.5:1 이상 대비된다(#1109; 기능은 #1307에서 들어감).
import { test, expect, characterPath, gotoReady, expectNoHorizontalOverflow, CONTRACT_FAILURE } from "../support/fixtures.mjs";
import { shiftsSince, watchShifts } from "../support/shifts.mjs";

const panelOf = (page, title) =>
  // The innermost section with that heading (an outer wrapper section would hold every panel).
  page.locator("section", { has: page.getByRole("heading", { name: title, exact: true }) }).last();

const TENDENCY = /^(지성|담력|매력|친절) \d+( · (지성|담력|매력|친절) \d+)*$/;

/**
 * Every 성향 line in the list: its text, whether it wraps (more than one line box), whether it is cut (its text
 * wider than its box, or its box past the row's right edge), and its contrast with the first opaque background
 * above it (WCAG AA 4.5:1 for 12px text). A see-through text colour or an opacity on the way up is blended over
 * that background first, so a faded line is measured as drawn.
 */
async function tendencyLines(list) {
  return list.locator("li small").evaluateAll((els, source) => {
    const pattern = new RegExp(source);
    // Any computed colour (rgb(), color(srgb …) from color-mix, oklch(), …) read back as sRGB through a canvas.
    const ctx = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
    const parse = (c) => {
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = "#000";
      ctx.fillStyle = c;
      ctx.fillRect(0, 0, 1, 1);
      const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
      return { r, g, b, a: a / 255 };
    };
    const lum = ({ r, g, b }) => {
      const f = (v) =>
        (v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
      return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
    };
    return els
      .filter((el) => pattern.test(el.textContent.trim()))
      .map((el) => {
        const range = document.createRange();
        range.selectNodeContents(el);
        const tops = new Set(
          [...range.getClientRects()].map((r) => Math.round(r.top)),
        );
        const box = el.getBoundingClientRect();
        const row = el.closest("li").getBoundingClientRect();
        let node = el;
        let bg = null;
        let opacity = 1;
        while (node && !bg) {
          const style = getComputedStyle(node);
          const c = parse(style.backgroundColor);
          if (c.a >= 0.95) bg = c;
          else opacity *= Number(style.opacity);
          node = node.parentElement;
        }
        bg ??= { r: 255, g: 255, b: 255 };
        const fg = parse(getComputedStyle(el).color);
        const a = fg.a * opacity;
        const drawn = { r: fg.r * a + bg.r * (1 - a), g: fg.g * a + bg.g * (1 - a), b: fg.b * a + bg.b * (1 - a) };
        const [hi, lo] = [lum(drawn), lum(bg)].sort((x, y) => y - x);
        return {
          text: el.textContent.trim(),
          lines: tops.size,
          cut:
            el.scrollWidth > el.clientWidth + 1 ||
            box.right > row.right + 0.5 ||
            box.width < 1,
          contrast: Math.round(((hi + 0.05) / (lo + 0.05)) * 100) / 100,
        };
      });
  }, TENDENCY.source);
}

async function expectTendencyLinesFit(list, label) {
  // A one-shot read (no auto-wait): the rows are in (the callers' toHaveText waits), and the web font must be in
  // too, or a line measured in the fallback font could wrap differently once the real one lands.
  await list.page().evaluate(() => document.fonts.ready);
  const lines = await tendencyLines(list);
  expect(lines.length, `${label}: 성향 줄이 하나도 없음`).toBeGreaterThan(0);
  for (const line of lines) {
    expect(line.lines, `${label}: "${line.text}" ${line.lines ? "줄바꿈" : "보이지 않음"}`).toBe(1);
    expect(line.cut, `${label}: "${line.text}" 잘림`).toBe(false);
    expect(
      line.contrast,
      `${label}: "${line.text}" 대비`,
    ).toBeGreaterThanOrEqual(4.5);
  }
}

const CASES = ["light", "dark"].flatMap((scheme) => [1280, 390, 360, 320].map((width) => [width, scheme]));

for (const [width, scheme] of CASES)
  test(`${width} ${scheme}: 아바타 성향 합계와 아바타별 성향 줄 @regression`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await page.setViewportSize({ width, height: 900 });
    await watchShifts(page);
    await gotoReady(page, characterPath("상세", "avatars"));
    const totals = panelOf(page, "아바타 성향");
    await expect(totals).toBeVisible();
    // 지성·담력·매력·친절 in the game's order, the sums of the worn avatars in the mock, without the two
    // 덧입기 (지성 5, 담력 5): their points do not apply either (PM 총괄 11-15).
    await expect(totals.locator("dt")).toHaveText(["지성", "담력", "매력", "친절"]);
    await expect(totals.locator("dd")).toHaveText(["+20", "+15", "+35", "+15"]);
    await expect(totals).toContainText("캐릭터 전체 성향은 내실 탭에 있어요.");

    const list = panelOf(page, "아바타 목록");
    const row = (name) => list.locator("li").filter({ hasText: name }).first();
    await expect(row("합성 하의 (패스)")).toContainText("담력 5 · 매력 15");
    await expect(row("합성 무기 아바타")).toContainText("지성 5 · 담력 5 · 매력 5 · 친절 5");
    // The two 덧입기 carry 민첩 +1% each with overlay true: not applied, so the effect total is the four
    // others' 2 + 2 + 2 + 1, not 9 (QA v0.3.13 RC P0-1).
    const effects = panelOf(page, "아바타 효과");
    await expect(effects.locator("dt")).toHaveText(["민첩"]);
    await expect(effects.locator("dd")).toHaveText(["+7%"]);
    // 기본 and 덧입기 as the game shows them (user 11-12): the official answer names both "무기 아바타";
    // IsInner true is the base, false the 덧입기 over it.
    await expect(row("합성 무기 아바타").locator("small").first()).toHaveText("무기");
    await expect(row("합성 무기 덧입기").locator("small").first()).toHaveText("무기 덧입기");
    await expect(row("합성 상의 (패스)").locator("small").first()).toHaveText("상의");
    await expect(row("합성 상의 덧입기").locator("small").first()).toHaveText("상의 덧입기");
    // No 성향 line where the avatar gives none.
    await expect(row("합성 이동 효과").locator("small")).toHaveText(["이동 효과"]);
    await expectTendencyLinesFit(list, `${width} ${scheme}`);
    // The panel sits above the list (first in the column).
    const order = await page.evaluate(() =>
      [...document.querySelectorAll("h2, h3")].map((h) => h.textContent?.trim()).filter((t) => t === "아바타 성향" || t === "아바타 목록"),
    );
    expect(order).toEqual(["아바타 성향", "아바타 목록"]);
    await page.waitForTimeout(500);
    const { all, moved } = await shiftsSince(page);
    expect(all, `흔들림 (${moved})`).toBe(0);
    await expectNoHorizontalOverflow(page);
  });

// 덧입기 아바타의 상세 카드는 능력치가 적용되지 않는다고 한 줄로 말한다: 공식 툴팁의 문구가 근거이고, 아바타 효과
// 합계도 그 효과를 뺀다(QA v0.3.13 RC P0-1, web #1708; PM 총괄 11-15). 기본 아바타 카드에는 그 줄이 없다.
test("덧입기 아바타 상세에는 '능력치가 적용되지 않아요', 기본 아바타에는 없음 @regression", async ({ page }) => {
  await gotoReady(page, characterPath("상세", "avatars"));
  await page.getByRole("button", { name: "합성 무기 덧입기 상세 보기" }).click();
  const card = page.getByRole("dialog");
  await expect(card).toContainText("덧입기 칸에 착용 중이라 능력치가 적용되지 않아요.");
  await page.keyboard.press("Escape");
  await expect(card).toHaveCount(0);
  await page.getByRole("button", { name: "합성 무기 아바타 상세 보기" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(page.getByRole("dialog")).not.toContainText("덧입기 칸에 착용 중");
});

// PM 총괄 11-15: IsInner=false alone is not a 덧입기. A lone avatar in its slot (the mock's 머리, false with no base
// next to it, as real raws have it) is labelled 머리, not 머리 덧입기, and its card has no 덧입기 line.
test("혼자 착용한 IsInner=false 아바타는 기본 칸으로 표시하고 덧입기 문구가 없다 @regression", async ({ page }) => {
  await gotoReady(page, characterPath("상세", "avatars"));
  const row = page.getByRole("region", { name: "아바타 목록" }).locator("li").filter({ hasText: "합성 머리" });
  await expect(row).toHaveCount(1);
  await expect(row.locator("small").first()).toHaveText("머리");
  await row.getByRole("button", { name: "합성 머리 상세 보기" }).click();
  const card = page.getByRole("dialog");
  // The card's body is in (its 기본 효과) before the absence is read, so a half-drawn card cannot pass it.
  await expect(card).toContainText("민첩 +1.00%");
  await expect(card).not.toContainText("덧입기 칸에 착용 중");
});

// #1109: the avatars of one saved real response as the api returned them (names neutral, the rest as is). Each
// row's 성향 line is that avatar's 성향 line in its official tooltip, word for word; the total is every piece
// except the four 덧입기 (overlay true): the 4 base and 3 lone pieces, so no 친절, which none of them gives.
test("실제 응답 모양: 아바타마다 툴팁의 성향 줄 그대로, 합계는 덧입기 빼고 @regression", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 900 });
  await watchShifts(page);
  await gotoReady(page, characterPath("아바타실제모양", "avatars"));
  const totals = panelOf(page, "아바타 성향");
  await expect(totals.locator("dt")).toHaveText(["지성", "담력", "매력"]);
  await expect(totals.locator("dd")).toHaveText(["+20", "+40", "+50"]);
  const list = panelOf(page, "아바타 목록");
  const expected = [
    ["실제모양 무기", "매력 20"],
    ["실제모양 머리", "담력 20"],
    ["실제모양 상의", "담력 10 · 매력 15"],
    ["실제모양 하의", "지성 5 · 담력 10 · 매력 10"],
    ["실제모양 악기", "지성 10"],
    ["실제모양 얼굴1", "매력 5"],
    ["실제모양 얼굴2", "지성 5"],
    ["실제모양 무기 덧입기", "담력 10 · 매력 5"],
    ["실제모양 머리 덧입기", "매력 10 · 친절 5"],
    ["실제모양 상의 덧입기", "담력 5 · 친절 15"],
    ["실제모양 하의 덧입기", "지성 5 · 담력 10 · 매력 5"],
  ];
  for (const [name, line] of expected)
    await expect(
      list
        .locator("li")
        .filter({ hasText: name })
        .first()
        .locator("small")
        .filter({ hasText: TENDENCY }),
      name,
    ).toHaveText(line);
  await expect(
    list
      .locator("li")
      .filter({ hasText: "실제모양 이동 효과" })
      .locator("small"),
  ).toHaveText(["이동 효과"]);
  await expectTendencyLinesFit(list, "실제 응답 모양 320");
  expect((await tendencyLines(list)).length).toBe(expected.length);
  await page.waitForTimeout(500);
  const { all, moved } = await shiftsSince(page);
  expect(all, `흔들림 (${moved})`).toBe(0);
  await expectNoHorizontalOverflow(page);
});

// Every avatar sends an empty tendencies list (required since api #1167) and no overlay field (an api
// before #941): the tab draws as before, with no 성향 panel and no 성향 lines (never zeros), and the
// contract check does not fail.
test("성향이 모두 빈 목록 · 덧입기 표시 없는 응답: 아바타 탭은 그대로, 성향 칸·줄 없음 @regression", async ({ page }) => {
  await gotoReady(page, characterPath("아바타옛응답", "avatars"));
  await expect(page.getByRole("heading", { name: "아바타 목록", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "아바타 효과", exact: true })).toBeVisible();
  // No overlay field either: the slot pairing leaves out the same two 덧입기 (QA v0.3.13 RC P0-1).
  await expect(panelOf(page, "아바타 효과").locator("dd")).toHaveText(["+7%"]);
  await expect(page.getByRole("heading", { name: "아바타 성향", exact: true })).toHaveCount(0);
  const list = panelOf(page, "아바타 목록");
  await expect(list.locator("li").filter({ hasText: "합성 하의 (패스)" }).first()).toBeVisible();
  await expect(list).not.toContainText(/(지성|담력|매력|친절) \d/);
  await expect(page.getByText(CONTRACT_FAILURE)).toHaveCount(0);
});
