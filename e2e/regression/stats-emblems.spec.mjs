// 회귀(Wave C #19, api #697 · #1291, PM 총괄 12-02): 통계 '휘장' 탭 — 확인한 캐릭터 중 그 휘장을 장착한 캐릭터의 비율.
// 이름이 없어 공식 아이콘으로만, 5명 미만 휘장은 숨김 줄 하나(합 비율), 표본이 짧으면 참고값. 쓴 필터는 답의 appliedFilters로
// 읽고(api #1343: 전부), 그 필드가 없는 예전 답(목의 카마인)은 서버와 기간만 쓴 것으로 읽는다(stats-applied-filters.spec).
// 첫 HTML에 들어 있어 첫 로드 흔들림 0. 스위치(EMBLEM_STATS)가 꺼진 서버는 armor-off/emblems-off.spec.
import { test, expect, gotoReady, chooseOption, expectNoHorizontalOverflow } from "../support/fixtures.mjs";
import { shiftMark, shiftsDuring, shiftsSince, watchShifts } from "../support/shifts.mjs";

const list = (page) => page.getByRole("list", { name: "휘장 장착 비율" });

for (const width of [320, 1280])
  test(`${width}: 휘장 탭 — 아이콘 · 비율 · 수, 숨김 줄, 요약, 첫 로드 흔들림 0 @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await watchShifts(page);
    await gotoReady(page, "/stats?tab=emblems");
    await expect(page.getByRole("tab", { name: "휘장", selected: true })).toBeVisible();
    await expect(list(page).getByRole("listitem")).toHaveCount(5);
    const first = list(page).getByRole("listitem").first();
    // No name in the official profile: the icon, named by its rank.
    await expect(first.getByRole("img", { name: "1위 휘장" })).toHaveCount(1);
    await expect(first).toContainText("43.33%");
    await expect(first).toContainText("520명");
    await expect(page.getByText("확인한 캐릭터 1,200명 · 휘장 없음 240명", { exact: true })).toBeVisible();
    await expect(page.getByText(/\d+종/)).toHaveCount(0);
    await expect(page.getByText(/공식 정보에는 휘장 이름이 없어 아이콘으로만 보여 드려요\. 한 캐릭터가 휘장을 여러 개 달 수 있어/)).toBeVisible();
    await expect(page.getByText("장착 캐릭터가 5명 미만인 휘장은 숨겼어요 · 숨긴 휘장 비율 합 0.58%.")).toBeVisible();
    await expect(page.getByText(/표본 30명 미만이라 참고값/)).toHaveCount(0);
    // Walk 2 F6: one population on the tab — the basis note counts the same 1,200 as the summary, and the page sample's
    // cards (another population) are not on this tab.
    await expect(page.getByRole("region", { name: "집계 기준 안내" })).toContainText("집계 대상 1,200명");
    await expect(page.getByText("최근 30일 안에 확인한 캐릭터", { exact: true })).toHaveCount(0);
    await page.waitForTimeout(600);
    const { all, moved } = await shiftsSince(page);
    expect(all, `첫 로드 흔들림 (${moved})`).toBe(0);
    if (width === 320) await expectNoHorizontalOverflow(page);
  });

// PM-프론트 #2264 P3 (reserve, never dodge): a tap on the tab before any early fetch can land (every 휘장 answer held
// 800 ms; the tap comes right after load, before the page's own prefetch) shows the loading line inside a box already
// the answer's shape. When the list lands nothing grows: the foot line under the box keeps its place, shift 0.
for (const width of [320, 1280])
  test(`${width}: 답이 오기 전에 휘장 탭을 눌러도(답 800ms 지연) 자리가 잡혀 있어 늘지 않음, 흔들림 0 @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.route("**/api/emblems/equipped**", async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 800));
      await route.continue();
    });
    await watchShifts(page);
    await gotoReady(page, "/stats");
    // PM 총괄 (walk 2 F6): the cards above leave on the tap itself, so nothing moves outside the input window.
    const tap = await shiftMark(page);
    await page.getByRole("tablist", { name: "통계 보기" }).getByRole("tab", { name: "휘장" }).click();
    await expect(page.getByRole("status").filter({ hasText: "휘장 통계를 불러오고 있어요…" })).toBeVisible();
    const foot = page.locator("[class*=emblemFoot]");
    const before = await foot.boundingBox();
    // #2274 review: the basis note stands from the tap in the answer's shape, so the tab's end does not grow late —
    // checked by position (below the fold a move is not counted as a shift).
    const note = page.getByRole("region", { name: "집계 기준 안내" });
    const end = () => page.evaluate(() => document.documentElement.scrollHeight);
    // Now, while the box still says it is loading (no waiting: a note that comes with the answer must fail here).
    expect(await note.count(), "답이 오기 전에 집계 기준 안내 자리가 없음").toBe(1);
    const noteBefore = await note.boundingBox();
    const endBefore = await end();
    const mark = await shiftMark(page);
    await expect(list(page).getByRole("listitem")).toHaveCount(5);
    await expect(note).toContainText("집계 대상 1,200명");
    await page.waitForTimeout(600);
    const after = await foot.boundingBox();
    expect(after.y, "목록이 와서 아래 줄이 밀림").toBe(before.y);
    expect(after.height, "아래 줄 높이가 바뀜").toBe(before.height);
    expect(await note.boundingBox(), "답이 와서 집계 기준 안내가 움직이거나 늘어남").toEqual(noteBefore);
    expect(await end(), "답이 와서 페이지 끝이 움직임").toBe(endBefore);
    const { all, moved } = await shiftsSince(page, mark);
    expect(all, `답이 와서 흔들림 (${moved})`).toBe(0);
    const fromTap = await shiftsSince(page, tap);
    expect(fromTap.quiet, `누른 뒤 입력 창 밖 흔들림 (${fromTap.moved})`).toBe(0);
  });
// PM 총괄 #2264: an api before #1291 (every 휘장, one worn by 2, no minimum fields; the mock's 카단) fails closed —
// no rows at all, '휘장 통계는 아직 보여 드릴 수 없어요.' (no retry: pressing again cannot help, #2243) in the middle of the
// same held box, nothing under it moves. A real failure (502) keeps the stats problem with 다시 시도 (below).
for (const width of [320, 1280])
  test(`${width}: 최소 칸 규칙이 없는 옛 답이면 목록 없이 같은 상자 안에 '아직 보여 드릴 수 없어요', 다시 시도 없음, 흔들림 0 @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.route("**/api/emblems/equipped**", async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 800));
      await route.continue();
    });
    await watchShifts(page);
    // Opened on another tab, then the tap (the problem arrives after the loading line, as on a slow network).
    await gotoReady(page, `/stats?server=${encodeURIComponent("카단")}`);
    await page.getByRole("tablist", { name: "통계 보기" }).getByRole("tab", { name: "휘장" }).click();
    await expect(page.getByRole("status").filter({ hasText: "휘장 통계를 불러오고 있어요…" })).toBeVisible();
    const foot = page.locator("[class*=emblemFoot]");
    const before = await foot.boundingBox();
    // The note's room stays (unseen) after the failure: the page end holds.
    const end = () => page.evaluate(() => document.documentElement.scrollHeight);
    const endBefore = await end();
    const mark = await shiftMark(page);
    const box = page.locator("[class*=emblemBox]");
    await expect(box.getByText("휘장 통계는 아직 보여 드릴 수 없어요.", { exact: true })).toBeVisible();
    await expect(box.getByRole("button", { name: /다시 시도/ })).toHaveCount(0);
    await expect(box.getByText("통계를 불러오지 못했어요.")).toHaveCount(0);
    await expect(list(page)).toHaveCount(0);
    await expect(page.getByRole("img", { name: /위 휘장/ })).toHaveCount(0);
    await page.waitForTimeout(600);
    const after = await foot.boundingBox();
    expect(after.y, "문제 문장이 와서 아래 줄이 밀림").toBe(before.y);
    expect(await end(), "문제 문장이 와서 페이지 끝이 움직임").toBe(endBefore);
    const { all, moved } = await shiftsSince(page, mark);
    expect(all, `문제 문장이 와서 흔들림 (${moved})`).toBe(0);
  });

// #2264 review (no remount): another answer on the same tab (the server changed, the answer held 800 ms) changes the
// rows in place — row n stays row n, numbers are one text node from the left, the summary is one text node — so
// nothing is drawn anew to hide a move, and nothing moves.
for (const width of [320, 1280])
  test(`${width}: 서버를 바꿔 다른 답이 와도(800ms) 줄은 자리 그대로 글만 바뀜, 흔들림 0 @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await watchShifts(page);
    await gotoReady(page, "/stats?tab=emblems");
    await expect(list(page).getByRole("listitem")).toHaveCount(5);
    await page.route("**/api/emblems/equipped**", async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 800));
      await route.continue();
    });
    const moved = await shiftsDuring(page, () => chooseOption(page, page.getByRole("combobox", { name: "서버" }), "아만"), 2000);
    await expect(list(page).getByRole("listitem")).toHaveCount(2);
    await expect(list(page).getByRole("listitem").first()).toContainText("9명");
    await expect(page.getByText("확인한 캐릭터 24명 · 휘장 없음 5명", { exact: true })).toBeVisible();
    expect(moved.all, `다른 답이 와서 흔들림 (${moved.moved})`).toBe(0);
  });

// #2264 P3: the line in the middle of the box holds two lines, so a sentence that wraps (a larger font: forced here)
// does not grow it and lift its first glyph. Loading fits one line, '아직 …' wraps to two; the first glyph stays put.
test("가운데 줄은 두 줄을 잡아 두어, 글이 줄바꿈되어도 첫 글자가 올라가지 않음 @regression", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 900 });
  await page.route("**/api/emblems/equipped**", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 800));
    await route.continue();
  });
  await watchShifts(page);
  await gotoReady(page, `/stats?server=${encodeURIComponent("카단")}`);
  await page.getByRole("tablist", { name: "통계 보기" }).getByRole("tab", { name: "휘장" }).click();
  const line = page.locator("[class*=emblemBox] > p[data-centred]");
  // The forced wrap: the line just as wide as the loading sentence (a larger font or a narrower phone does the same),
  // so the longer '아직 …' sentence must take a second line.
  await expect(line).toHaveText("휘장 통계를 불러오고 있어요…");
  const fit = await line.evaluate((el) => {
    const range = document.createRange();
    range.selectNodeContents(el);
    return Math.ceil(range.getBoundingClientRect().width) + 2;
  });
  await page.addStyleTag({ content: `[class*=emblemBox] > p[data-centred] { width: ${fit}px; }` });
  const glyph = () =>
    line.evaluate((el) => {
      const range = document.createRange();
      range.selectNodeContents(el);
      const rects = [...range.getClientRects()];
      return { top: Math.round(rects[0].top), lines: new Set(rects.map((r) => Math.round(r.top))).size };
    });
  await expect(line).toHaveText("휘장 통계를 불러오고 있어요…");
  const before = await glyph();
  const mark = await shiftMark(page);
  await expect(line).toHaveText("휘장 통계는 아직 보여 드릴 수 없어요.");
  const after = await glyph();
  expect(before.lines, "불러오는 줄은 한 줄").toBe(1);
  expect(after.lines, "아직 문장은 두 줄로 줄바꿈").toBe(2);
  expect(after.top, "첫 글자가 올라감").toBe(before.top);
  await page.waitForTimeout(600);
  const { all, moved } = await shiftsSince(page, mark);
  expect(all, `줄바꿈으로 흔들림 (${moved})`).toBe(0);
});

// #2274 review (a7 /stats @360 in CI): the notice's last sentence (filters the answer did not use) has its room held at
// every width, so the notice keeps its height and the box under it stays put whether it shows or not (CI's text wrapped
// at 360 where this machine's did not: several phone widths, by position, so the leg fails wherever a line would be
// added). On api #1343 pressing 딜러 uses it (no sentence); on an api before it (the mock's 카마인) 역할 cannot be
// pressed on this tab, so 딜러 picked on another tab shows the sentence.
test("휘장 탭에서 딜러를 눌러도, 쓰지 않는다는 문장이 보여도 안내 줄 수가 같아 아래 상자가 그대로 @regression", async ({ page }) => {
  const notice = page.getByText(/^LOAKraken이 확인한 캐릭터 중 그 휘장을/);
  const box = page.locator("[class*=emblemBox]");
  const unused = page.getByText("역할·아이템 레벨·전투력·대표 캐릭터 조건은 이 표에 쓰지 않아요.", { exact: false });
  // The box against the notice (the bar's sample line above names the server and the role, so it can wrap on its own).
  const measure = async () => {
    const [n, b] = [await notice.boundingBox(), await box.boundingBox()];
    return { notice: n.height, box: Math.round((b.y - n.y) * 100) / 100 };
  };
  const kamain = encodeURIComponent("카마인");
  for (const width of [320, 340, 360, 375, 390, 412, 430]) {
    await page.setViewportSize({ width, height: 900 });
    await gotoReady(page, "/stats?tab=emblems");
    await expect(list(page).getByRole("listitem")).toHaveCount(5);
    const before = await measure();
    await page.getByRole("radiogroup", { name: "역할" }).getByRole("radio", { name: "딜러" }).click();
    await expect(page.getByText("확인한 캐릭터 900명 · 휘장 없음 180명", { exact: true })).toBeVisible();
    await expect(unused).toBeHidden();
    expect(await measure(), `${width}: 딜러를 누른 뒤 안내 높이 · 상자 위치`).toEqual(before);
    await gotoReady(page, `/stats?tab=emblems&server=${kamain}`);
    await expect(list(page).getByRole("listitem")).toHaveCount(5);
    const older = await measure();
    expect(older, `${width}: 예전 답의 안내 높이 · 상자 위치`).toEqual(before);
    await gotoReady(page, `/stats?tab=emblems&server=${kamain}&role=DEALER`);
    await expect(unused).toBeVisible();
    expect(await measure(), `${width}: 쓰지 않는다는 문장이 보일 때 안내 높이 · 상자 위치`).toEqual(before);
  }
});

test("진짜 실패(502)는 기존 문제 문장과 다시 시도 @regression", async ({ page }) => {
  await page.route("**/api/emblems/equipped**", (route) =>
    route.fulfill({ status: 502, contentType: "application/json", body: JSON.stringify({ ok: false, error: { code: "LOST_ARK_API_ERROR", status: 502 } }) }),
  );
  await gotoReady(page, "/stats");
  await page.getByRole("tablist", { name: "통계 보기" }).getByRole("tab", { name: "휘장" }).click();
  const box = page.locator("[class*=emblemBox]");
  await expect(box.getByText("통계를 불러오지 못했어요.")).toBeVisible();
  await expect(box.getByRole("button", { name: "다시 시도" })).toBeVisible();
  await expect(box.getByText("휘장 통계는 아직 보여 드릴 수 없어요.")).toHaveCount(0);
});
test("짧은 표본은 참고값, 휘장이 없으면 빈 문장, 예전 답이면 다른 조건은 쓰지 않는다고 말한다 @regression", async ({ page }) => {
  await gotoReady(page, `/stats?tab=emblems&server=${encodeURIComponent("아만")}`);
  await expect(list(page).getByRole("listitem")).toHaveCount(2);
  await expect(page.getByText(/표본 30명 미만이라 참고값이에요\./)).toBeVisible();
  await gotoReady(page, `/stats?tab=emblems&server=${encodeURIComponent("니나브")}`);
  await expect(page.getByText("아직 확인한 휘장이 없어요.")).toBeVisible();
  await expect(page.getByText(/숨겼어요/)).toHaveCount(0);
  await gotoReady(page, `/stats?tab=emblems&role=SUPPORT&server=${encodeURIComponent("카마인")}`);
  await expect(page.getByText(/역할·아이템 레벨·전투력·대표 캐릭터 조건은 이 표에 쓰지 않아요\./)).toBeVisible();
});
