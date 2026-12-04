// 봇 그리기 worker(#2368)를 실제 WebKit(Safari 엔진)에서: 서버가 보내는 그대로의 보안 정책(nonce + 'strict-dynamic',
// worker-src 'self') 아래에서 worker가 막히지 않고 시작해 캔버스를 넘겨받아 봇을 그린다. 'strict-dynamic'과 worker를
// 브라우저마다 다르게 다뤄 온 적이 있어, Chromium(@regression)만으로는 Safari를 볼 수 없다(codex #2368 P2).
// 막혔다면 페이지 길로 그려 봇은 보이지만, 이 시험은 worker 길이어야 통과한다.
import { test, expect } from "../support/fixtures.mjs";

const canvas = (page) => page.locator('section[aria-labelledby="hero-heading"] [data-bot] canvas');

test("홈 봇: 실제 보안 정책 아래 WebKit에서 worker가 그린다(위반 0, 그림 있음)", async ({ page }) => {
  await page.addInitScript(() => {
    window.__violations = [];
    document.addEventListener("securitypolicyviolation", (event) =>
      window.__violations.push(`${event.violatedDirective} ${event.blockedURI}`),
    );
  });
  await page.emulateMedia({ reducedMotion: "reduce" });
  const response = await page.goto("/");
  await page.waitForLoadState("networkidle");
  const csp = (await response.allHeaders())["content-security-policy"] ?? "";
  expect(csp).toContain("worker-src 'self'");
  expect(csp).toContain("'strict-dynamic'");

  // This engine can hand a canvas to a worker; otherwise the page path is right and this check says so.
  const able = await page.evaluate(
    () => typeof Worker === "function" && typeof OffscreenCanvas === "function" && "transferControlToOffscreen" in HTMLCanvasElement.prototype,
  );
  expect(able, "WebKit에 Worker · OffscreenCanvas · transferControlToOffscreen").toBe(true);

  await expect(canvas(page)).toHaveAttribute("data-bot-turn", /,/, { timeout: 20_000 });
  // The worker's word that it drew (not only what the page sent).
  await expect.poll(async () => Number((await canvas(page).getAttribute("data-bot-frames")) ?? 0), { timeout: 20_000 }).toBeGreaterThan(0);
  const handedOver = await canvas(page).evaluate((el) => {
    try {
      el.getContext("2d");
      return false;
    } catch {
      return true;
    }
  });
  expect(handedOver, "worker가 그림(캔버스를 넘김)").toBe(true);
  expect(await page.evaluate(() => window.__violations)).toEqual([]);

  // Inked: the drawn bot as the screen shows it, against the corner's colour.
  await expect(canvas(page)).toHaveCSS("opacity", "1");
  const shot = await canvas(page).screenshot();
  const inked = await page.evaluate(async (src) => {
    const img = new Image();
    img.src = `data:image/png;base64,${src}`;
    await img.decode();
    const c = Object.assign(document.createElement("canvas"), { width: img.width, height: img.height });
    const g = c.getContext("2d", { willReadFrequently: true });
    g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, img.width, img.height).data;
    let n = 0;
    for (let p = 0; p < d.length; p += 4)
      if (Math.max(Math.abs(d[p] - d[0]), Math.abs(d[p + 1] - d[1]), Math.abs(d[p + 2] - d[2])) > 24) n++;
    return n / (img.width * img.height);
  }, shot.toString("base64"));
  expect(inked, "봇이 그려져 있음").toBeGreaterThan(0.05);
});
