// 홈 카드 미루기(home.module.css .deferred)를 실제 WebKit(Safari 엔진), 아이폰 크기에서 본다. 미루기는 스크롤 앵커링
// (overflow-anchor)이 있을 때만 켠다: 미리 잡은 높이가 실제보다 조금 작아서, 화면 위쪽 카드가 그려질 때 페이지가 길어지고
// 앵커링이 보이는 화면을 붙잡는다. 앵커링이 없는 Safari(27 전)는 develop처럼 모든 카드를 바로 그리고, 있는 WebKit(지금
// Playwright의 27.x)은 Chromium처럼 미룬다. 어느 쪽이든 맨 아래로 건너뛴 뒤 올라와도, 아래로 내려가도 화면 가운데 요소는
// 움직이지 않는다. 'webkit-phone' 프로젝트만 이 폴더를 돈다(E2E_WEBKIT=1, CI 'e2e webkit').
import { test, expect, gotoReady } from "../support/fixtures.mjs";

const step = (page, y) =>
  page.evaluate(async (target) => {
    const frames = () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
    window.scrollTo({ top: target, behavior: "instant" });
    const asked = scrollY;
    await frames();
    const el = document.elementFromPoint(innerWidth / 2, innerHeight / 2);
    const before = el?.getBoundingClientRect().top ?? 0;
    await frames();
    await new Promise((done) => setTimeout(done, 150));
    const after = el?.isConnected ? el.getBoundingClientRect().top : before;
    return { y: Math.round(asked), jump: Math.round(scrollY - asked), moved: Math.round(after - before) };
  }, y);

test("WebKit 폰: 스크롤 앵커링이 있을 때만 홈 카드를 미루고, 맨 아래로 건너뛴 뒤 올라와도 · 내려가도 화면이 밀리지 않는다", async ({ page }) => {
  await gotoReady(page, "/");
  await page.waitForFunction(() => window.__lkHydrated);
  const { anchoring, cards } = await page.evaluate(() => ({
    anchoring: CSS.supports("overflow-anchor", "auto"),
    cards: [...document.querySelectorAll("main [class*='deferred'] > [class*='column'] > *")].map((card) => getComputedStyle(card).contentVisibility || "visible"),
  }));
  test.info().annotations.push({ type: "anchoring", description: String(anchoring) });
  expect(cards.length, "홈 카드").toBeGreaterThan(0);
  expect(new Set(cards), `앵커링 ${anchoring ? "있음: 미룬다" : "없음: 미루지 않는다"}`).toEqual(new Set([anchoring ? "auto" : "visible"]));
  const stride = await page.evaluate(() => Math.round(innerHeight * 0.7));
  const up = [await step(page, await page.evaluate(() => document.documentElement.scrollHeight - innerHeight))];
  for (let y = up[0].y - stride; y > -stride; y -= stride) up.push(await step(page, Math.max(0, y)));
  const down = [];
  for (let y = stride; y < (await page.evaluate(() => document.documentElement.scrollHeight - innerHeight)) + stride; y += stride)
    down.push(await step(page, y));
  const log = (steps) => steps.map((s) => `${s.y}${s.jump ? `(jump ${s.jump})` : ""}${s.moved ? `(moved ${s.moved})` : ""}`).join(" ");
  console.log(`WebKit 맨 아래→위: ${log(up)}\nWebKit 위→아래: ${log(down)}`);
  expect([...up, ...down].filter((s) => Math.abs(s.moved) > 1), "화면 가운데 요소가 움직인 걸음").toEqual([]);
});
