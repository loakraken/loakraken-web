// 숙제 체크 긴 이름(한글 12자)을 실제 WebKit(Safari 엔진, 휴대폰 크기 · 터치)에서 320으로 본다. 넘침이 날 수 있는 곳은
// Chromium보다 WebKit · Gecko 쪽이라 @regression(Chromium)만으로는 모자란다(#2387 codex P3).
//  - 카드 머리: 대표 · 빼기는 카드 안, 이름은 한 줄에서 줄임표(짧은 이름과 같은 높이), 대표를 켜도 끄도 머리 높이 · 자리 그대로.
//  - 터치 화면이라 대표는 44px 높이(A36).
//  - 표 보기: 이름은 10em 한도 안에서 줄임표 모양, 대표 앞에서 끝나고 둘 다 이름 칸 안, 페이지는 옆으로 넘치지 않는다.
// WebKit에는 layout-shift 측정이 없어 흔들림은 자리 · 높이로 본다. 요청은 가로채지 않는다(원정대는 이 브라우저 저장에 미리 넣음).
import { test, expect, gotoReady } from "../support/fixtures.mjs";
import { LONG, seedLongName, longCard, checkLongNameCard, checkLongNameTable } from "../support/homework-long-name.mjs";

test("320 긴 이름(WebKit): 카드 머리 대표 · 빼기는 카드 안, 이름은 줄임표 한 줄, 대표 44px, 표 이름 칸도 넘치지 않는다", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 844 });
  await seedLongName(page);
  await gotoReady(page, "/tools/homework");
  const card = longCard(page);
  const main = card.getByRole("button", { name: `${LONG} 대표 캐릭터` });
  const heading = card.getByRole("heading", { level: 3 });

  await checkLongNameCard(page, "대표 없음");
  expect(await page.evaluate(() => matchMedia("(pointer: coarse)").matches), "터치 화면").toBe(true);
  expect((await main.boundingBox()).height, "대표는 터치에서 44px").toBeGreaterThanOrEqual(44);

  // 대표 on: the head keeps its place and height (no layout-shift API in WebKit, so measured directly, in page
  // coordinates: the click scrolls the card into view, which moves it on screen but not on the page).
  const onPage = (locator) =>
    locator.evaluate((el) => {
      const r = el.getBoundingClientRect();
      const at = (v) => Math.round(v * 100) / 100;
      return { x: at(r.x + scrollX), y: at(r.y + scrollY), width: at(r.width), height: at(r.height) };
    });
  const before = { head: await onPage(heading), card: await onPage(card) };
  await main.click();
  await expect(main).toHaveAttribute("aria-pressed", "true");
  await checkLongNameCard(page, "대표");
  expect(await onPage(heading), "대표를 켜도 이름 자리 · 크기 그대로").toEqual(before.head);
  expect(await onPage(card), "대표를 켜도 카드 자리 · 크기 그대로").toEqual(before.card);
  await card.screenshot({ path: test.info().outputPath("long-name-webkit-320.png") });

  await page.getByRole("button", { name: "표 보기" }).click();
  await checkLongNameTable(page);
});
