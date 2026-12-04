// 회귀(접근성 점검 12-02, PM 총괄): 직업 통계 고정 줄은 이름에 비율·인원까지(이름이 내용을 대신하므로), 빈 '고정한 세팅'
// 막대는 휴대폰에서도 옆으로 넘치지 않음(키보드로 못 미는 글 없음), '상위 30명' 표의 영역은 감싼 영역과 다른 이름,
// 휘장 목록은 순위를 한 번만 읽음.
import { test, expect, gotoReady } from "../support/fixtures.mjs";

const BLADE = `/stats/classes/${encodeURIComponent("블레이드")}`;

test("직업 통계: 고정할 수 있는 줄은 이름에 고정 · 비율 · 인원 @regression", async ({ page }) => {
  await gotoReady(page, BLADE);
  const engravings = page.getByRole("region", { name: "각인 채용률" });
  await expect(engravings.getByRole("button", { name: /^원한 고정/ })).toHaveAccessibleName("원한 고정, 94.0%, 827명");
  // Every fixable row on the page: the action, then the share and the count it shows.
  const names = await page.locator("main button[aria-pressed]").evaluateAll((els) =>
    els.filter((el) => el.closest("ol")).map((el) => el.getAttribute("aria-label") ?? ""),
  );
  expect(names.length, "고정할 수 있는 줄").toBeGreaterThan(8);
  expect(names.filter((name) => !/^.+ 고정, [\d.]+%, [\d,]+(명|개)$/.test(name)), "이름에 비율 · 인원이 없는 줄").toEqual([]);
});

for (const width of [320, 360])
  test(`직업 통계 ${width}: 아무것도 고정하지 않은 막대는 옆으로 넘치지 않고 높이 그대로 @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await gotoReady(page, BLADE);
    const bar = page.getByRole("group", { name: "고정한 세팅" });
    await expect(bar).toContainText("세팅을 누르면 그 세팅을 쓰는 캐릭터만 남겨 다시 세요(3개까지)");
    const box = await bar.evaluate((el) => ({ scroll: el.scrollWidth, client: el.clientWidth, height: Math.round(el.getBoundingClientRect().height) }));
    expect(box.scroll, "막대가 옆으로 넘침(키보드로 밀 수 없는 글)").toBeLessThanOrEqual(box.client);
    expect(box.height, "막대 높이(한 줄 자리 44px)").toBe(44);
  });

test("직업 통계: 상위 30명 표의 영역은 감싼 영역과 다른 이름 @regression", async ({ page }) => {
  await gotoReady(page, BLADE);
  await expect(page.getByRole("region", { name: "이 세팅을 쓰는 상위 30명", exact: true })).toHaveCount(1);
  await expect(page.getByRole("region", { name: "이 세팅을 쓰는 상위 30명 표", exact: true }).getByRole("rowheader")).toHaveCount(30);
});

test("휘장 목록은 순위를 한 번만 읽음(아이콘 이름 '1위 휘장') @regression", async ({ page }) => {
  await gotoReady(page, "/stats?tab=emblems");
  const first = page.getByRole("list", { name: "휘장 장착 비율" }).getByRole("listitem").first();
  await expect(first.getByRole("img", { name: "1위 휘장" })).toHaveCount(1);
  const tree = await first.ariaSnapshot();
  expect(tree, "순위 숫자를 따로 읽음").not.toMatch(/text: "?1"?\s*$/m);
  expect(tree).toContain("43.33% 520명");
});
