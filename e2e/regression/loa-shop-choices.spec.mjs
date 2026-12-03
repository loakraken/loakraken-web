// 회귀(백로그 15번 줄 PR2, PM 총괄 11-29): 로아샵 효율 카드마다 구매 횟수(1 · 2 · 3+1, 공지의 구매 제한까지)와 구성품
// 넣기/빼기. 횟수를 바꾸면 세트 · 판매가 · 수량 · 이득이 다시 계산되고, 뺀 구성품은 '뺌'으로 적고 합계와 이득에서 빠진다
// (시세가 없는 구성품을 빼면 이득을 계산함). 고른 값은 주소(buy · drop)에 남고 다시 열어도 그대로, 바꿀 때마다 카드의 새
// 결과를 읽어 준다. 한 번만 살 수 있는 패키지는 횟수 단추가 없다. 첫 화면 흔들림 0, 320 터치에서 넣기 칸 44.
// 목 서버 시세는 합성 시세라 값이 아니라 관계(세트 · 판매가 · 수량 · 미확인 → 계산)를 본다. 목 서버에서 용암의 숨결은 시세가 없다.
import { test, expect, gotoReady, expectNoHorizontalOverflow } from "../support/fixtures.mjs";
import { shiftsDuring, shiftsSince, watchShifts } from "../support/shifts.mjs";

const RATE = /게임 안 크리스탈 교환소 시세\(블루 크리스탈 100개당 골드\)/;
const GROWTH = "[3+1] 월간 운명의 성장 패키지+";
const card = (page, name) => page.getByRole("region", { name, exact: true });
const counts = (page, name) => card(page, name).getByRole("radiogroup", { name: `${name} 구매 횟수` });
const row = (page, name, item) => card(page, name).getByRole("row", { name: new RegExp(`^${item}`) });
const include = (page, name, item) => card(page, name).getByRole("checkbox", { name: `${item} 계산에 넣기` });

test.beforeEach(async ({ page }) => {
  // Inside the 한가위 sale week, as the shop smoke test (the packages are the official notices').
  await page.clock.setFixedTime(new Date("2026-10-15T12:00:00+09:00"));
});

for (const width of [320, 1280])
  test(`${width}: 구매 횟수와 구성품 빼기로 다시 계산하고, 주소에 남고, 결과를 읽어 주고, 흔들림 0 @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await watchShifts(page);
    await gotoReady(page, "/tools/loa-shop");
    const growth = card(page, GROWTH);
    // The notice's limit is 3 a month and every 3 give one more set: 1회 · 2회 · 3+1, the bonus round first.
    await expect(counts(page, GROWTH).getByRole("radio")).toHaveText(["1회", "2회", "3+1"]);
    await expect(counts(page, GROWTH).getByRole("radio", { name: "3+1" })).toBeChecked();
    await expect(growth.getByText("상시 판매 · 3회 구매 + 보너스 = 4세트 기준 (1회 33,000)", { exact: true })).toBeVisible();
    await expect(growth.getByText(/^99,000\s*로열 크리스탈/)).toBeVisible();
    await expect(row(page, GROWTH, "운명의 파괴석 결정")).toContainText("60,000");
    // One purchase only: no count to pick.
    await expect(card(page, "[한정] 아이템 레벨 1,700 달성").getByRole("radiogroup")).toHaveCount(0);
    // 한가위 미니 전투 지원: up to 5, no bonus.
    await expect(counts(page, "한가위 미니 전투 지원 패키지").getByRole("radio")).toHaveText(["1회", "2회", "3회", "4회", "5회"]);
    expect((await shiftsSince(page)).all, "첫 화면 흔들림").toBe(0);
    const history = await page.evaluate(() => window.history.length);
    await page.getByRole("textbox", { name: RATE }).fill("27300");
    // 용암의 숨결 has no price here: no gain yet.
    await expect(growth.getByText("미확인 구성품이 있어 이득을 계산하지 않았어요.")).toBeVisible();

    // One purchase: one set at one price, the contents a quarter of the bonus round.
    await counts(page, GROWTH).getByRole("radio", { name: "1회" }).click();
    await expect(growth.getByText("상시 판매 · 1회 구매 기준", { exact: true })).toBeVisible();
    await expect(growth.getByText(/^33,000\s*로열 크리스탈/)).toBeVisible();
    await expect(row(page, GROWTH, "운명의 파괴석 결정")).toContainText("15,000");
    await expect.poll(() => new URL(page.url()).searchParams.get("buy")).toBe("monthly-growth-plus:1");
    const told = growth.getByRole("status");
    await expect(told).toContainText(`${GROWTH} 1회 구매 기준`);

    // 용암의 숨결 out: said '뺌', out of the total, and the gain is now worked out.
    await include(page, GROWTH, "용암의 숨결").uncheck();
    await expect(include(page, GROWTH, "용암의 숨결")).not.toBeChecked();
    await expect(row(page, GROWTH, "용암의 숨결")).toContainText("뺌");
    await expect(growth.getByText("넣은 구성품 가치")).toBeVisible();
    await expect(growth.getByText("뺀 구성품 1개", { exact: true })).toBeVisible();
    await expect(growth.getByText(/^판매가보다/)).toBeVisible();
    await expect(told).toContainText("뺀 구성품 1개: 판매가보다");
    await expect.poll(() => new URL(page.url()).searchParams.get("drop")).toBe("monthly-growth-plus:3");

    // Every line out: nothing to value, no gain (never a loss of the whole price).
    for (const item of ["운명의 파괴석 결정", "운명의 수호석 결정", "상급 아비도스 융화 재료", "빙하의 숨결"])
      await include(page, GROWTH, item).uncheck();
    await expect(growth.getByText("구성품을 모두 뺐어요.")).toBeVisible();
    await expect(told).toContainText("구성품을 모두 뺐어요");

    // All back in and the bonus round again: the address loses both keys; no history entries were added.
    for (const item of ["운명의 파괴석 결정", "운명의 수호석 결정", "상급 아비도스 융화 재료", "용암의 숨결", "빙하의 숨결"])
      await include(page, GROWTH, item).check();
    await counts(page, GROWTH).getByRole("radio", { name: "3+1" }).click();
    await expect.poll(() => new URL(page.url()).search).not.toMatch(/buy=|drop=/);
    await expect(growth.getByText("상시 판매 · 3회 구매 + 보너스 = 4세트 기준 (1회 33,000)", { exact: true })).toBeVisible();
    expect(await page.evaluate(() => window.history.length), "replaceState: 기록이 쌓이지 않음").toBe(history);
    await expectNoHorizontalOverflow(page);
  });

test("주소의 buy · drop으로 다시 열면 첫 HTML부터 그 선택, 모르는 값은 버린다 @regression", async ({ page, request }) => {
  const query = "buy=monthly-growth-plus:2,nowhere:2&drop=monthly-growth-plus:0_9";
  const html = await (await request.get(`/tools/loa-shop?${query}`)).text();
  expect(html).toContain("2회 구매 기준 (1회 33,000)");
  await watchShifts(page);
  await gotoReady(page, `/tools/loa-shop?${query}`);
  await expect(counts(page, GROWTH).getByRole("radio", { name: "2회" })).toBeChecked();
  await expect(include(page, GROWTH, "운명의 파괴석 결정")).not.toBeChecked();
  await expect(row(page, GROWTH, "운명의 파괴석 결정")).toContainText("뺌");
  await expect(include(page, GROWTH, "운명의 수호석 결정")).toBeChecked();
  expect((await shiftsSince(page)).all, "첫 화면 흔들림").toBe(0);
  // The unknown package and the line past the end were dropped from the address.
  await expect.poll(() => new URL(page.url()).searchParams.get("buy")).toBe("monthly-growth-plus:2");
  await expect.poll(() => new URL(page.url()).searchParams.get("drop")).toBe("monthly-growth-plus:0");
});

// #2039 (PM-프론트 11-29): an untradeable line has no box and stays '거래 불가' even if the address leaves it out;
// leaving out a crystal line or a market line moves nothing (the crystal comparison line stays, saying so); a 페온-only
// package reads a plain sentence, not '0G'.
test("거래 불가 줄은 넣기 칸이 없고 주소로도 안 빠지고, 빼도 움직임 0, 페온만 든 패키지는 그 말로 @regression", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 900 });
  await watchShifts(page);
  // Both 생명의 기운 회복물약 are untradeable here.
  await gotoReady(page, "/tools/loa-shop?drop=hangawi-life:0");
  const LIFE = "[주간] 한가위 미니 생활 패키지";
  await expect(row(page, LIFE, "고급 생명의 기운 회복물약")).toContainText("거래 불가");
  await expect(card(page, LIFE).getByRole("checkbox")).toHaveCount(0);
  await expect(card(page, LIFE).getByText("뺀 구성품", { exact: false })).toHaveCount(0);
  expect((await shiftsSince(page)).all, "첫 화면 흔들림(시세가 와서 칸이 빠져도)").toBe(0);
});

test("#2039: 크리스탈이나 구성품을 빼도 아무것도 움직이지 않는다(크리스탈 비교 줄은 그대로, 뺌이라고) @regression", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 900 });
  await watchShifts(page);
  await gotoReady(page, "/tools/loa-shop");
  // The crystal line out: its comparison line stays, saying so; nothing moves.
  const LEVEL = "[한정] 아이템 레벨 1,700 달성";
  await include(page, LEVEL, "크리스탈").scrollIntoViewIfNeeded();
  // The card's source line below, in page coordinates: layout-shift reports only what moves on screen.
  const source = card(page, LEVEL).getByText(/^공식 상점 공지 /);
  const pageBox = () =>
    source.evaluate((el) => {
      const r = el.getBoundingClientRect();
      return { x: r.x + scrollX, y: r.y + scrollY, height: r.height };
    });
  const before = await pageBox();
  const crystal = await shiftsDuring(
    page,
    async () => {
      await include(page, LEVEL, "크리스탈").uncheck();
      await expect(card(page, LEVEL).getByText("구성품을 모두 뺐어요.")).toBeVisible();
    },
    1000,
  );
  expect(crystal.all, `크리스탈 빼기 흔들림 (${crystal.moved})`).toBe(0);
  expect(await pageBox(), "크리스탈을 빼도 아래 줄 자리 그대로").toEqual(before);
  // The shown sentence (the unused one shares its cell, unseen).
  await expect(card(page, LEVEL).getByText("이 상품은 2,600개예요(계산에서 뺌).", { exact: false })).toBeVisible();
  await expect(card(page, LEVEL).getByText(/이 상품은 2,600개예요\.$/)).toBeHidden();
  // A market line out: nothing moves either.
  await include(page, GROWTH, "운명의 파괴석 결정").scrollIntoViewIfNeeded();
  const market = await shiftsDuring(
    page,
    async () => {
      await include(page, GROWTH, "운명의 파괴석 결정").uncheck();
      await expect(row(page, GROWTH, "운명의 파괴석 결정")).toContainText("뺌");
    },
    1000,
  );
  expect(market.all, `구성품 빼기 흔들림 (${market.moved})`).toBe(0);
});

test("#2039: 페온만 든 패키지는 횟수를 바꾸면 '0G'가 아니라 그 말로 읽어 준다 @regression", async ({ page }) => {
  await gotoReady(page, "/tools/loa-shop");
  // 페온 only: a count change reads a plain sentence.
  const PEON = "[할인] 한가위 페온 [50개]";
  await counts(page, PEON).getByRole("radio", { name: "2회" }).click();
  await expect(card(page, PEON).getByRole("status")).toHaveText(`${PEON} 2회 구매 기준 (1회 5,500): 페온만 들어 있어 골드로 매기지 않아요`);
});

test.describe("320 터치", () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 320, height: 800 } });
  test("구성품 넣기 칸은 이름까지 44 높이, 가운데 위아래 21px 안이 그 칸 @regression", async ({ page }) => {
    await gotoReady(page, "/tools/loa-shop");
    for (const item of ["운명의 파괴석 결정", "용암의 숨결", "빙하의 숨결"]) {
      // A page-rooted `has`: it is looked up inside each label.
      const label = card(page, GROWTH)
        .locator("label")
        .filter({ has: page.getByRole("checkbox", { name: `${item} 계산에 넣기` }) });
      await label.evaluate((el) => el.scrollIntoView({ block: "center" }));
      const misses = await label.evaluate((el) => {
        const r = el.getBoundingClientRect();
        const out = [];
        if (r.height < 44) out.push(`height ${r.height}`);
        for (const dx of [-r.width / 2 + 4, 0, r.width / 2 - 4])
          for (const dy of [-21, 0, 21]) {
            const hit = document.elementFromPoint(r.left + r.width / 2 + dx, r.top + r.height / 2 + dy);
            if (!hit || !el.contains(hit)) out.push(`(${Math.round(dx)},${dy}) → ${hit?.tagName}`);
          }
        return out;
      });
      expect(misses, item).toEqual([]);
    }
  });
});
