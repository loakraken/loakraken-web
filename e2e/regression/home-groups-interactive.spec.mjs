// #2613: the home grid hydrates per card group (one Suspense each), not in one pass. Each group must still answer a
// press made right after load, before the page is idle: React hydrates the pressed group first and replays the press.
// One control per group whose answer comes only from React state (a native link or <details> would work unhydrated).
import { test, expect } from "../support/fixtures.mjs";

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 900 });
  // No wait for network idle: the press below lands while the page may still be hydrating.
  await page.goto("/");
});

test("일정 묶음: 로드 직후 '보상 더 보기'가 펼쳐진다 @regression", async ({
  page,
}) => {
  const more = page
    .getByRole("button", { name: /보상 \d+개 더 보기$/ })
    .first();
  const controls = await more.getAttribute("aria-controls");
  await more.click();
  await expect(
    page.locator(`button[aria-controls="${controls}"]`),
  ).toHaveAttribute("aria-expanded", "true");
});

test("인기 묶음: 로드 직후 인기 길드 '7일'이 눌린다 @regression", async ({
  page,
}) => {
  const card = page.getByRole("region", { name: /^인기 길드/ });
  const week = card
    .getByRole("group", { name: "인기 길드 기간" })
    .getByRole("button", { name: "7일" });
  await week.click();
  await expect(week).toHaveAttribute("aria-pressed", "true");
  await expect(page).toHaveURL(/[?&]guildPeriod=7d(&|$)/);
});

test("소식 묶음: 로드 직후 '패치노트' 탭으로 바뀐다 @regression", async ({
  page,
}) => {
  const news = page.getByRole("region", { name: "공지사항" });
  const patch = news
    .getByRole("tablist", { name: "공지 종류" })
    .getByRole("tab", { name: "패치노트" });
  await patch.click();
  await expect(patch).toHaveAttribute("aria-selected", "true");
  await expect(news.getByRole("link", { name: /전체 보기/ })).toHaveAttribute(
    "href",
    "/news?tab=patch",
  );
});
