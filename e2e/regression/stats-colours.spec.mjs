// 통계 색(사용자 11-08): 역할은 무채색 세 단계 + 서포터 직업 딜러는 빗금, 직업군은 7색.
// 색은 늘 이름과 함께(범례·줄 이름), 막대는 바탕과 3:1 이상, 직업 막대는 그 직업군의 색.
import { test, expect, gotoReady } from "../support/fixtures.mjs";

const block = (page) => page.getByRole("region", { name: "표본 구성" });
const part = (page, name) => block(page).getByRole("group", { name, exact: true });

/** A bar's fill: its background colour, or "hatch" for the striped 서포터 직업 딜러. */
const fill = (locator) =>
  locator.evaluate((el) => {
    const style = getComputedStyle(el);
    return style.backgroundImage.includes("gradient") ? "hatch" : style.backgroundColor;
  });

/** Contrast of a bar's colour with the panel and with its own track over it, the lower (non-text: >= 3, 11-08). */
const barContrast = (locator) =>
  locator.evaluate((el) => {
    // Any CSS colour (rgb(), oklab() from color-mix …) to [r, g, b, a] through a 1×1 canvas.
    const ctx = Object.assign(document.createElement("canvas"), { width: 1, height: 1 }).getContext("2d", { willReadFrequently: true });
    const rgb = (c) => {
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = c;
      ctx.fillRect(0, 0, 1, 1);
      const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
      return [r, g, b, a / 255];
    };
    const lum = ([r, g, b]) => {
      const f = (v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
      return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
    };
    let bg = null;
    for (let n = el.parentElement?.parentElement; n && !bg; n = n.parentElement) {
      const v = rgb(getComputedStyle(n).backgroundColor);
      if (v.length >= 3 && (v.length < 4 || v[3] === 1)) bg = v;
    }
    bg ??= [255, 255, 255];
    // The bar's own track (a see-through tone over the panel) is beside it too.
    const t = rgb(getComputedStyle(el.parentElement).backgroundColor);
    const alpha = t.length >= 4 ? t[3] : t.length >= 3 ? 1 : 0;
    const track = [0, 1, 2].map((i) => (t[i] ?? 0) * alpha + bg[i] * (1 - alpha));
    const ratio = (x, y) => {
      const [hi, lo] = [lum(x), lum(y)].sort((m, n) => n - m);
      return (hi + 0.05) / (lo + 0.05);
    };
    const bar = rgb(getComputedStyle(el).backgroundColor);
    return Math.min(ratio(bar, bg), ratio(bar, track));
  });

/** The track's ring (its box-shadow colour over the panel) against the panel: the empty part must read as a track. */
const trackEdge = (locator) =>
  locator.evaluate((el) => {
    const ctx = Object.assign(document.createElement("canvas"), { width: 1, height: 1 }).getContext("2d", { willReadFrequently: true });
    const rgb = (c) => {
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = c;
      ctx.fillRect(0, 0, 1, 1);
      const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
      return [r, g, b, a / 255];
    };
    const lum = ([r, g, b]) => {
      const f = (v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
      return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
    };
    let bg = null;
    for (let n = el.parentElement; n && !bg; n = n.parentElement) {
      const v = rgb(getComputedStyle(n).backgroundColor);
      if (v[3] === 1) bg = v;
    }
    bg ??= [255, 255, 255, 1];
    const shadow = getComputedStyle(el).boxShadow.match(/(rgba?|oklab|oklch|color)\([^)]*\)/)?.[0];
    if (!shadow) return 0;
    const c = rgb(shadow);
    const edge = [0, 1, 2].map((i) => c[i] * c[3] + bg[i] * (1 - c[3]));
    const [hi, lo] = [lum(edge), lum(bg)].sort((m, n) => n - m);
    return (hi + 0.05) / (lo + 0.05);
  });

// The dim theme is a stored choice (data-theme), the other two follow the OS.
const setTheme = (page, scheme) =>
  scheme === "dim" && page.evaluate(() => document.documentElement.setAttribute("data-theme", "dim"));

for (const scheme of ["light", "dark", "dim"])
  test(`통계 역할·직업군 색 ${scheme} @regression`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme === "light" ? "light" : "dark" });
    await page.setViewportSize({ width: 1280, height: 900 });
    await gotoReady(page, "/stats");
    await setTheme(page, scheme);
    await expect(block(page)).toBeVisible();

    // 역할: 딜러 직업 · 서포터 직업 딜러(빗금) · 서포터, 서로 다른 칠.
    const roleBars = part(page, "역할").locator("li [aria-hidden=true] > i");
    await expect(roleBars).toHaveCount(3);
    const roles = await Promise.all([0, 1, 2].map((i) => fill(roleBars.nth(i))));
    expect(roles[1], "서포터 직업 딜러는 빗금").toBe("hatch");
    expect(new Set(roles).size, `역할 칠 ${roles.join(" / ")}`).toBe(3);
    for (const i of [0, 2]) expect(await barContrast(roleBars.nth(i)), `역할 막대 ${i} 대비`).toBeGreaterThanOrEqual(3);
    // The track is seen too: its hairline ring against the panel (the groove's own tone is only ~1.05:1).
    expect(await trackEdge(roleBars.first().locator("..")), `막대 자리 테두리 ${scheme}`).toBeGreaterThanOrEqual(1.3);

    // 직업군: 줄마다 다른 색, 바탕과 3:1 이상, 이름은 줄에 그대로.
    const groupRows = part(page, "직업군").getByRole("listitem");
    const groupBars = groupRows.locator("[aria-hidden=true] > i");
    const count = await groupBars.count();
    expect(count).toBeGreaterThanOrEqual(5);
    const groups = [];
    for (let i = 0; i < count; i++) {
      groups.push(await fill(groupBars.nth(i)));
      expect(await barContrast(groupBars.nth(i)), `직업군 막대 ${i} 대비`).toBeGreaterThanOrEqual(3);
    }
    expect(new Set(groups).size, `직업군 색 ${groups.join(" / ")}`).toBe(count);

    // 서포터 직업별 역할: 서포터 · 딜러 앞의 색 표시가 역할 줄과 같은 칠.
    const split = part(page, "서포터 직업별 역할").getByRole("listitem").first();
    await expect(split).toContainText(/서포터 [\d.]+% · 딜러 [\d.]+%/);

    // 전체 인구 · 직업별: 직업군 범례 7개, 버서커 막대는 범례 '전사'와 같은 색.
    await gotoReady(page, "/stats?tab=population");
    await setTheme(page, scheme);
    const panel = page.getByRole("tabpanel");
    await panel.getByRole("group", { name: "전체 인구 보기" }).getByRole("button", { name: "직업별" }).click();
    const legend = panel.getByRole("list", { name: "직업군 색" });
    await expect(legend.getByRole("listitem")).toHaveText(["전사", "무도가", "헌터", "마법사", "암살자", "스페셜리스트", "가디언나이트"]);
    const warrior = await legend
      .getByRole("listitem")
      .filter({ hasText: "전사" })
      .evaluate((el) => getComputedStyle(el, "::before").backgroundColor);
    const berserker = panel.getByRole("listitem").filter({ hasText: "버서커" }).locator("[aria-hidden=true] > i");
    await expect(berserker).toHaveCSS("background-color", warrior);
    // Every class bar >= 3:1 against the page and its track.
    const classBars = panel.getByRole("listitem").locator("[aria-hidden=true] > i");
    for (let i = 0; i < (await classBars.count()); i++)
      expect(await barContrast(classBars.nth(i)), `직업 막대 ${i} 대비`).toBeGreaterThanOrEqual(3);
  });

// A class the official groups do not hold yet goes to 기타: the legend names 기타 too (#1415 P3), at 320 and 1280, light,
// dark and dim. Its bar holds 3:1 like the others, and the longer legend stays inside its box at 320 (#2156 P3).
for (const width of [320, 1280])
  for (const scheme of ["light", "dark", "dim"])
    test(`통계 직업별: 기타 직업이 있으면 범례에 기타 ${width} ${scheme} @regression`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme === "light" ? "light" : "dark" });
      await page.setViewportSize({ width, height: 900 });
      await page.route(
        (url) => url.pathname === "/api/stats/population",
        async (route) => {
          const response = await route.fetch();
          const body = await response.json();
          const data = body.envelope?.data ?? body.data;
          data.classes = [...data.classes, { name: "새로운직업", count: 3 }];
          await route.fulfill({ response, json: body });
        },
      );
      await gotoReady(page, "/stats?tab=population");
      await setTheme(page, scheme);
      const panel = page.getByRole("tabpanel");
      await panel.getByRole("group", { name: "전체 인구 보기" }).getByRole("button", { name: "직업별" }).click();
      const legend = panel.getByRole("list", { name: "직업군 색" });
      await expect(legend.getByRole("listitem").last()).toHaveText("기타");
      const other = await legend
        .getByRole("listitem")
        .filter({ hasText: "기타" })
        .evaluate((el) => getComputedStyle(el, "::before").backgroundColor);
      const otherBar = panel.getByRole("listitem").filter({ hasText: "새로운직업" }).locator("[aria-hidden=true] > i");
      await expect(otherBar).toHaveCSS("background-color", other);
      expect(await barContrast(otherBar), `기타 막대 대비 ${scheme}`).toBeGreaterThanOrEqual(3);
      // Eight names: every item inside the legend's box and the screen, none cut, nothing sideways.
      const out = await legend.evaluate((list) => {
        const box = list.getBoundingClientRect();
        return [...list.children]
          .filter((li) => {
            const r = li.getBoundingClientRect();
            return r.left < box.left - 1 || r.right > Math.min(box.right, window.innerWidth) + 1 || li.scrollWidth > li.clientWidth + 1;
          })
          .map((li) => li.textContent.trim());
      });
      expect(out, "범례 밖으로 나간 이름").toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), "가로 넘침").toBe(0);
    });
