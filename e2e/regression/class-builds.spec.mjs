// 회귀(M12 직업 통계): 직업 상세 — 표본·직업 전체·실제로 쓴 최소 아이템 레벨(1680)·기준 시각,
// 항목별 막대, 숨긴 칸은 한 캐릭터가 여러 칸에 드는 항목(각인·팔찌)과 보석이면 사람 수 없이.
// 직업 각인·기간 전환(누른 직후 포함) 흔들림 0, 표본이 적으면 안내, 통계 표·분석 메뉴에서 들어온다.
import { test, expect, characterPath, gotoReady, expectNoHorizontalOverflow } from "../support/fixtures.mjs";
import { shiftsDuring, shiftsSince, watchShifts } from "../support/shifts.mjs";

const BLADE = `/stats/classes/${encodeURIComponent("블레이드")}`;

for (const width of [1280, 360])
  test(`@M12 ${width} 직업 상세: 항목·숨김 문구·조건 전환 흔들림 0 @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await watchShifts(page);
    await gotoReady(page, BLADE);
    await expect(page.getByRole("heading", { level: 1, name: "블레이드" })).toBeVisible();
    await expect(page.getByText(/표본 880명\(장비를 확인한 캐릭터\) · 블레이드 전체 2,480명 · 아이템 레벨 1,680 이상 · 최근 30일/)).toBeVisible();
    const combos = page.getByRole("region", { name: "각인 조합" });
    await expect(combos.getByRole("listitem")).toHaveCount(2);
    await expect(combos).toContainText("표본이 적은 항목 31명은 숨김");
    // Several cells per character: no people in the hidden line.
    const engravings = page.getByRole("region", { name: "각인 채용률" });
    await expect(engravings).toContainText("표본이 적은 항목은 숨김");
    await expect(engravings).not.toContainText(/숨김.*명|명은 숨김/);
    // Each engraving row its icon (user 11-08) in an 18px box; the names line up.
    const marks = engravings.locator("li [data-engraving-icon]");
    await expect(marks).toHaveCount(await engravings.getByRole("listitem").count());
    const boxes = await marks.evaluateAll((els) => els.map((el) => [Math.round(el.getBoundingClientRect().width), Math.round(el.getBoundingClientRect().left)]));
    expect(new Set(boxes.map(([w]) => w)), "각인 아이콘 칸 폭").toEqual(new Set([18]));
    expect(new Set(boxes.map(([, x]) => x)).size, "각인 아이콘 시작 위치").toBe(1);
    await expect(page.getByRole("region", { name: "팔찌 전투 특성" })).toContainText("팔찌를 못 읽은 7명 제외");
    await expect(page.getByRole("region", { name: "팔찌 전투 특성" })).not.toContainText("명은 숨김");
    await expect(page.getByRole("region", { name: "피해 증가 보석" })).toContainText("표본이 적은 항목은 숨김");
    await expect(page.getByRole("region", { name: "주력 전투 특성" })).toContainText("4명은 치명→특화→신속→제압→인내→숙련 순으로");
    await page.waitForTimeout(600);
    expect((await shiftsSince(page)).all, "첫 로드 흔들림").toBe(0);

    const classEngraving = page.getByRole("group", { name: "직업 각인" });
    const moved = await shiftsDuring(page, () => classEngraving.getByRole("button", { name: "잔재된 기운" }).click());
    await expect(page).toHaveURL(/classEngraving=/);
    await expect(page.getByText(/표본 640명/)).toBeVisible();
    expect(moved.all, `직업 각인 전환 흔들림 (${moved.moved})`).toBe(0);
    const days = await shiftsDuring(page, () => page.getByRole("group", { name: "최근 확인" }).getByRole("button", { name: "7일" }).click());
    await expect(page.getByText(/표본 320명/)).toBeVisible();
    expect(days.all, `기간 전환 흔들림 (${days.moved})`).toBe(0);
    await expectNoHorizontalOverflow(page);
  });

test("@M12 표본이 적은 직업은 안내만 @regression", async ({ page }) => {
  await gotoReady(page, `/stats/classes/${encodeURIComponent("기상술사")}`);
  await expect(page.getByText("아직 표본이 12명이라 보여 드리지 않아요.")).toBeVisible();
  await expect(page.getByText(/표본 30명이 모이면 보여 드려요/)).toBeVisible();
  await expect(page.getByRole("region", { name: "각인 조합" })).toHaveCount(0);
  // The whole class is short too, so no class engravings either.
  await expect(page.getByRole("region", { name: "직업 각인" })).toHaveCount(0);
});

for (const width of [1280, 360])
  test(`@M12 ${width} 고른 직업 각인 표본이 적어도 직업 각인 비율은 보임 @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await watchShifts(page);
    await gotoReady(page, `${BLADE}?classEngraving=${encodeURIComponent("버스트")}`);
    await expect(page.getByText(/표본 240명/)).toBeVisible();
    // 버스트 · 7일 is short of 30: sections go, the class engravings (whole class) stay.
    const moved = await shiftsDuring(page, () => page.getByRole("group", { name: "최근 확인" }).getByRole("button", { name: "7일" }).click());
    await expect(page.getByText("버스트 표본이 아직 20명이라 항목은 보여 드리지 않아요. 직업 각인 비율은 직업 전체 표본으로 보여 드려요.")).toBeVisible();
    const classEngravings = page.getByRole("region", { name: "직업 각인" });
    await expect(classEngravings.getByRole("listitem")).toHaveCount(2);
    await expect(classEngravings).toContainText("잔재된 기운");
    await expect(page.getByRole("region", { name: "각인 조합" })).toHaveCount(0);
    // Nothing here is a reference value: the basis note says what happens instead.
    await expect(page.getByText(/참고값/)).toHaveCount(0);
    await expect(page.getByRole("region", { name: "집계 기준 안내" })).toContainText(
      "표본이 30명 미만이면 항목을 보여 드리지 않고, 인원(보석은 개수)이 5 미만인 칸은 숨겨요.",
    );
    expect(moved.all, `표본 적은 쪽으로 전환 흔들림 (${moved.moved})`).toBe(0);
    // The filter buttons stay, so the way back is there.
    const back = await shiftsDuring(page, () => page.getByRole("group", { name: "직업 각인" }).getByRole("button", { name: "잔재된 기운" }).click());
    await expect(page.getByText(/표본 320명/)).toBeVisible();
    await expect(page.getByRole("region", { name: "각인 조합" })).toBeVisible();
    expect(back.all, `다시 항목으로 전환 흔들림 (${back.moved})`).toBe(0);
    await expectNoHorizontalOverflow(page);
  });

for (const width of [1280, 360])
  test(`@M12 ${width} 짧은 표본 주소로 시작해 다른 직업 각인으로 흔들림 0 @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await watchShifts(page);
    // Where the analysis menu's class link lands for a 버스트 character, a week back.
    await gotoReady(page, `${BLADE}?classEngraving=${encodeURIComponent("버스트")}&activeDays=7`);
    await expect(page.getByText(/버스트 표본이 아직 20명이라/)).toBeVisible();
    // The held room is not blank: the sections to come, by name, inside it.
    const upcoming = page.getByRole("list", { name: "표본이 모이면 보여 드릴 항목" });
    await expect(upcoming.getByRole("listitem")).toHaveCount(12);
    await expect(upcoming.getByRole("listitem").last()).toContainText("스킬 · 트라이포드 · 룬");
    const room = await upcoming.evaluate((el) => {
      const hold = el.closest("[data-short]").getBoundingClientRect();
      return { bottom: el.getBoundingClientRect().bottom, hold: hold.bottom };
    });
    expect(room.bottom, "자리표시가 잡아 둔 높이 안").toBeLessThanOrEqual(room.hold);
    await page.waitForTimeout(600);
    expect((await shiftsSince(page)).all, "첫 로드 흔들림").toBe(0);
    const moved = await shiftsDuring(page, () => page.getByRole("group", { name: "직업 각인" }).getByRole("button", { name: "잔재된 기운" }).click());
    await expect(page.getByText(/표본 320명/)).toBeVisible();
    await expect(page.getByRole("region", { name: "각인 조합" })).toBeVisible();
    expect(moved.all, `짧은 표본에서 항목으로 전환 흔들림 (${moved.moved})`).toBe(0);
    const all = await shiftsDuring(page, () => page.getByRole("group", { name: "직업 각인" }).getByRole("button", { name: "전체" }).click());
    await expect(page.getByText(/표본 440명/)).toBeVisible();
    expect(all.all, `전체로 전환 흔들림 (${all.moved})`).toBe(0);
    await expectNoHorizontalOverflow(page);
  });

test("@M12 통계 직업 표와 캐릭터 분석 메뉴에서 직업 상세로 @regression", async ({ page }) => {
  await gotoReady(page, "/stats");
  await page.getByRole("link", { name: "블레이드", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`${BLADE}$`));
  await expect(page.getByRole("heading", { level: 1, name: "블레이드" })).toBeVisible();

  await gotoReady(page, characterPath("상세"));
  await page.getByRole("button", { name: /^분석/ }).click();
  const link = page.getByRole("menuitem", { name: /^직업 통계/ });
  await expect(link).toHaveAttribute("href", /^\/stats\/classes\//);
});

// A37 (#1421 review): on phones the engraving icon takes room in the name cell;
// names wrap beside it instead of being cut, and the icons still line up.
for (const width of [320, 360])
  test(`직업 각인·각인 채용률 이름이 잘리지 않음 @${width} @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await gotoReady(page, `/stats/classes/${encodeURIComponent("블레이드")}`);
    for (const name of ["직업 각인", "각인 채용률"]) {
      const section = page.getByRole("region", { name, exact: true });
      await expect(section.locator("li [data-engraving-icon]").first()).toBeVisible();
      // The longest real names (the mock's are short): the cell is CSS, the text only fills it.
      await section.locator("ol > li [class*=label]").evaluateAll((els) =>
        ["아르데타인의 기술", "멈출 수 없는 충동"].forEach((long, i) => {
          const text = els[i] && [...els[i].childNodes].findLast((node) => node.nodeType === 3);
          if (text) text.textContent = long;
        }),
      );
      const cells = await section.locator("ol > li [class*=label]").evaluateAll((els) =>
        els.map((el) => ({ text: el.textContent.trim(), cut: el.scrollWidth > el.clientWidth + 1, lines: Math.round(el.getBoundingClientRect().height / 18) })),
      );
      expect(cells.length, `${name} 줄`).toBeGreaterThan(0);
      expect(cells.filter((cell) => cell.cut).map((cell) => cell.text), `${name} 잘린 이름`).toEqual([]);
      const lefts = await section.locator("li [data-engraving-icon]").evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().left)));
      expect(new Set(lefts).size, `${name} 아이콘 시작 위치`).toBe(1);
      console.log(`A37 ${width} ${name}: ${cells.map((cell) => `${cell.text}(${cell.lines})`).join(", ")}`);
    }
  });

test("각인 아이콘 파일은 오래 캐시(immutable) @regression", async ({ page }) => {
  const response = await page.request.get("/engravings/01.webp");
  expect(response.status()).toBe(200);
  expect(response.headers()["cache-control"]).toContain("immutable");
});
