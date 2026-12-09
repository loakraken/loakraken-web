// 봇 그리기 worker(#2368)를 실제 WebKit(Safari 엔진)에서, 서버가 보내는 그대로의 보안 정책(nonce + 'strict-dynamic',
// worker-src 'self') 아래에서 본다. 'strict-dynamic'과 worker를 브라우저마다 다르게 다뤄 온 적이 있어, Chromium(@regression)만으로는
// Safari를 볼 수 없다(codex #2368 P2).
//  - 정책: 같은 출처 worker는 막히지 않고(위반 0), blob: worker는 막힌다(worker-src 'self'만 허용).
//  - 봇: 캔버스를 worker에 넘길 수 있고 GL이 분명히 하드웨어인 엔진이면(#2609, worker가 보고 판정을 남김) worker가 그리고
//    (넘김 · worker가 그렸다고 알림), 아니면 페이지에서 그린다.
//    어느 쪽이든 그림이 있고 정책 위반은 0. (Playwright의 Windows용 WebKit에는 OffscreenCanvas가 없어 페이지 길이다.)
import { test, expect } from "../support/fixtures.mjs";
import { readGl } from "../support/bot-gl.mjs";

// The blob: worker below is refused on purpose, and the browser reports that refusal on the console: this spec
// checks the console itself and lets that one line through (any other error still fails).
test.use({ allowConsoleErrors: true });

const canvas = (page) => page.locator('section[aria-labelledby="hero-heading"] [data-bot] canvas');

test("홈 봇: 실제 보안 정책 아래 WebKit에서 worker 정책이 맞고 봇이 그려진다(위반 0, 그림 있음)", async ({ page }, testInfo) => {
  const errors = [];
  page.on("console", (message) => { if (message.type() === "error") errors.push(message.text()); });
  page.on("pageerror", (error) => errors.push(`pageerror: ${error.message}`));
  await page.addInitScript(() => {
    window.__violations = [];
    document.addEventListener("securitypolicyviolation", (event) =>
      window.__violations.push({ directive: event.effectiveDirective || event.violatedDirective, blocked: event.blockedURI }),
    );
  });
  await page.emulateMedia({ reducedMotion: "reduce" });
  const response = await page.goto("/");
  await page.waitForLoadState("networkidle");
  const csp = (await response.allHeaders())["content-security-policy"] ?? "";
  expect(csp).toContain("worker-src 'self'");
  expect(csp).toContain("'strict-dynamic'");

  const able = await page.evaluate(
    () => typeof Worker === "function" && typeof OffscreenCanvas === "function" && "transferControlToOffscreen" in HTMLCanvasElement.prototype,
  );
  // The bot drawn: by the worker where the engine can hand a canvas over, else here.
  await expect.poll(async () => Number((await canvas(page).getAttribute("data-bot-frames")) ?? 0), { timeout: 20_000 }).toBeGreaterThan(0);
  // What happened, not what the engine could do: the canvas went over (no 2d context left here) and frames were
  // counted (in the worker path, from its acks), or the page drew it.
  const handedOver = await canvas(page).evaluate((el) => {
    try {
      el.getContext("2d");
      return false;
    } catch {
      return true;
    }
  });
  const path = handedOver ? "worker" : "page";
  // The GL verdict the worker left (null: none, the worker did not answer); the worker draws only with true.
  const gl = await readGl(page);
  testInfo.annotations.push({ type: "path", description: `${path} (offscreen=${able}, gl=${gl})` });
  // Printed before the check below, so a failed run still says which path it took: the CI log (list reporter) shows a
  // test's output but not its annotations. One line, a fixed prefix and key=value fields (grep '\[bot-worker\]').
  // The engine's own version: the project's device preset sets the user agent, so its Safari version says nothing here.
  const version = page.context().browser()?.version() ?? "unknown";
  const frames = Number((await canvas(page).getAttribute("data-bot-frames")) ?? 0);
  console.log(`[bot-worker] engine=webkit version=${version} platform=${process.platform} path=${path} offscreen=${able} gl=${gl} frames=${frames}`);
  const byWorker = able && gl === true;
  expect(handedOver, byWorker ? "worker가 그림(캔버스를 넘김)" : "페이지에서 그림").toBe(byWorker);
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

  // The policy itself, in this engine: a same-origin worker script starts (no violation); a blob: one is refused.
  const started = await page.evaluate(async () => {
    const src = document.querySelector('script[src*="/_next/static/chunks/"]').src;
    const before = window.__violations.length;
    const worker = new Worker(src);
    await new Promise((done) => setTimeout(done, 1500));
    worker.terminate();
    return window.__violations.slice(before);
  });
  expect(started, "같은 출처 worker는 막히지 않음").toEqual([]);
  const blob = await page.evaluate(async () => {
    const before = window.__violations.length;
    const url = URL.createObjectURL(new Blob(["postMessage(1)"], { type: "text/javascript" }));
    let threw = false;
    let answered = false;
    try {
      const worker = new Worker(url);
      worker.onmessage = () => { answered = true; };
      await new Promise((done) => setTimeout(done, 1500));
      worker.terminate();
    } catch {
      threw = true;
    }
    return { threw, answered, violations: window.__violations.slice(before).map((v) => v.directive) };
  });
  expect(blob.answered, "blob: worker는 돌지 않음").toBe(false);
  expect(blob.threw || blob.violations.includes("worker-src"), JSON.stringify(blob)).toBe(true);
  // Console: only the refusal of that blob: worker.
  expect(errors.filter((text) => !/^Refused to load blob:.*worker-src/.test(text)), "콘솔 오류(blob: 거부 말고)").toEqual([]);
});
