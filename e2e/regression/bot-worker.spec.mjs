// 봇 그리기를 worker로(성능): 마스코트 캔버스는 worker가 굽고 그린다(메인 스레드에서 굽기 ~130ms가 빠짐). 브라우저에
// worker · OffscreenCanvas가 없으면 예전처럼 페이지에서 그린다. 두 길 모두
//  - 같은 그림(줄인 동작의 정지 자세를 화면으로 찍어 비교), 같은 상자, 흔들림 0(320 · 768 · 1440, 홈 · 시세판);
//  - 한 번 그릴 때마다 data-bot-draws가 하나 오른다(페이지에서 그리는 길에서 clearRect 수의 절반 — 라이브러리도 한 번 지움 —, worker 길에서는
//    움직이는 동안 오르고 쉬면 멈춤). 그린 수를 보는 검사(bot-hero · bot-looks)가 이 수를 믿는다.
// worker는 GL이 분명히 하드웨어일 때만 그린다(#2609): worker 길을 보는 시험은 그 판정을 미리 넣는다(forceGl).
import { test, expect, gotoReady } from "../support/fixtures.mjs";
import { watchShifts, shiftsSince } from "../support/shifts.mjs";
import { forceGl, readGl, setCheck, storeGl } from "../support/bot-gl.mjs";

const hero = (page) => page.locator('section[aria-labelledby="hero-heading"]');
const bot = (page) => hero(page).locator("[data-bot]");
const canvas = (page) => bot(page).locator("canvas");
const FALLBACK = () => { delete window.OffscreenCanvas; };

/** Drawn in a worker: the canvas was handed over, so it has no context here. */
const inWorker = (page) =>
  canvas(page).evaluate((el) => {
    try {
      el.getContext("2d");
      return false;
    } catch {
      return true;
    }
  });

/** Two PNG screenshots compared in the page: share of pixels off by more than 16 in a channel, and of inked pixels. */
const compare = (page, a, b) =>
  page.evaluate(async ([a, b]) => {
    const read = async (src) => {
      const img = new Image();
      img.src = `data:image/png;base64,${src}`;
      await img.decode();
      const c = Object.assign(document.createElement("canvas"), { width: img.width, height: img.height });
      const g = c.getContext("2d", { willReadFrequently: true });
      g.drawImage(img, 0, 0);
      return { w: img.width, h: img.height, d: g.getImageData(0, 0, img.width, img.height).data };
    };
    const [x, y] = [await read(a), await read(b)];
    if (x.w !== y.w || x.h !== y.h) return { same: false, size: `${x.w}x${x.h} vs ${y.w}x${y.h}` };
    let off = 0, inked = 0;
    const n = x.w * x.h;
    for (let p = 0; p < x.d.length; p += 4) {
      const d = Math.max(Math.abs(x.d[p] - y.d[p]), Math.abs(x.d[p + 1] - y.d[p + 1]), Math.abs(x.d[p + 2] - y.d[p + 2]));
      if (d > 16) off++;
      // ink: away from the corner's colour (the hero background)
      const e = Math.max(Math.abs(x.d[p] - x.d[0]), Math.abs(x.d[p + 1] - x.d[1]), Math.abs(x.d[p + 2] - x.d[2]));
      if (e > 24) inked++;
    }
    return { same: true, off: off / n, inked: inked / n };
  }, [a.toString("base64"), b.toString("base64")]);

async function load(page, width, motion = "reduce") {
  await page.setViewportSize({ width, height: 900 });
  await page.emulateMedia({ reducedMotion: motion });
  await gotoReady(page, "/");
  await expect(canvas(page)).toHaveAttribute("data-bot-turn", /,/, { timeout: 15_000 });
  // Drawn (here, or the worker's word): the pose is set before the worker is ready, and the canvas goes over only
  // then. Looking at the canvas before that (getContext) would give it a context and keep it from going over.
  await expect.poll(async () => Number((await canvas(page).getAttribute("data-bot-frames")) ?? 0), { timeout: 15_000 }).toBeGreaterThan(0);
}

test.describe("봇 그리기 worker · 페이지 길 @regression", () => {
  for (const width of [320, 768, 1440])
    test(`@A7 홈 ${width}: worker와 페이지 길이 같은 그림 · 같은 상자, 흔들림 0`, async ({ page }) => {
      await forceGl(page, true);
      await watchShifts(page);
      await load(page, width);
      expect(await inWorker(page), "worker가 그림").toBe(true);
      // worker가 실제로 그렸다고 알려 옴(보낸 수가 아니라 그린 수).
      await expect.poll(async () => Number(await canvas(page).getAttribute("data-bot-frames"))).toBeGreaterThan(0);
      await page.waitForTimeout(800);
      const workerShifts = await shiftsSince(page, 0);
      expect(workerShifts.all, workerShifts.moved).toBe(0);
      const workerBox = { frame: await bot(page).boundingBox(), canvas: await canvas(page).boundingBox() };
      const workerShot = await canvas(page).screenshot();

      await page.addInitScript(FALLBACK);
      await load(page, width);
      expect(await inWorker(page), "페이지에서 그림").toBe(false);
      await page.waitForTimeout(800);
      const pageShifts = await shiftsSince(page, 0);
      expect(pageShifts.all, pageShifts.moved).toBe(0);
      expect({ frame: await bot(page).boundingBox(), canvas: await canvas(page).boundingBox() }).toEqual(workerBox);
      const result = await compare(page, workerShot, await canvas(page).screenshot());
      expect(result.same, result.size).toBe(true);
      expect(result.inked, "봇이 그려져 있음").toBeGreaterThan(0.05);
      expect(result.off, "두 길의 그림이 같음").toBeLessThan(0.01);
    });

  for (const width of [320, 1440])
    test(`@A7 시세판 ${width}: worker와 페이지 길 모두 봇이 그려지고 흔들림 0`, async ({ page }) => {
      await forceGl(page, true);
      await watchShifts(page);
      for (const fallback of [false, true]) {
        if (fallback) await page.addInitScript(FALLBACK);
        await page.setViewportSize({ width, height: 900 });
        await page.emulateMedia({ reducedMotion: "no-preference" });
        await gotoReady(page, "/market");
        const drawn = page.locator("canvas[data-bot-turn]").first();
        await expect(drawn).toBeAttached({ timeout: 15_000 });
        await page.waitForTimeout(800);
        const shifts = await shiftsSince(page, 0);
        expect(shifts.all, `${fallback ? "페이지" : "worker"}: ${shifts.moved}`).toBe(0);
        expect(Number(await drawn.getAttribute("data-bot-draws"))).toBeGreaterThan(0);
      }
    });

  // 한 번 그리기 = 캔버스 지우기 두 번: 우리가 한 번(bot-mascot의 paint), 라이브러리가 그림 안에서 한 번 더(같은 크기,
  // 1배 화면에서는 같은 인자라 둘을 가를 수 없다). 잠들어 멈추는 프레임은 두 번 그리므로(마지막 자세 + 멈춘 자세)
  // 프레임 수가 아니라 지운 수로 센다.
  test("한 번 그릴 때마다 data-bot-draws가 하나: 페이지 길에서 지운 수의 절반과 같다", async ({ page }) => {
    await page.addInitScript(FALLBACK);
    await load(page, 1280, "no-preference");
    expect(await inWorker(page)).toBe(false);
    const start = await canvas(page).evaluate((el) => {
      window.__clears = 0;
      const ctx = el.getContext("2d");
      const clear = ctx.clearRect;
      ctx.clearRect = function (...args) { window.__clears++; return clear.apply(this, args); };
      return Number(el.dataset.botDraws);
    });
    // 포인터를 움직여 봇을 깨우고(프레임마다 그림), 쉬어 멈출 때까지 본다.
    const area = await hero(page).boundingBox();
    await page.mouse.move(area.x + 4, area.y + 40, { steps: 10 });
    await page.mouse.move(area.x + area.width - 4, area.y + 40, { steps: 10 });
    await expect(canvas(page)).toHaveAttribute("data-bot-loop", "parked", { timeout: 12_000 });
    const clears = await page.evaluate(() => window.__clears);
    expect(clears, "움직이는 동안 그림").toBeGreaterThan(40);
    expect(Number(await canvas(page).getAttribute("data-bot-draws")) - start).toBe(clears / 2);
  });

  // worker가 막히거나(보안 정책 등) 오류로 멈추거나 답하지 않으면: 캔버스는 넘어가지 않고 페이지에서 그린다. 캔버스는 worker가
  // 준비됐다고 알린 뒤에만 넘기므로 빈 봇이 남지 않는다. 가짜 Worker는 메시지를 받으면 던진다(넘기려 하면 시험이 깨짐).
  for (const [name, fake] of [
    ["오류", () => {
      window.Worker = class extends EventTarget {
        constructor() { super(); setTimeout(() => this.dispatchEvent(new Event("error")), 50); }
        postMessage(m) { if (m?.t !== "start") throw new Error("worker에 보냄"); }
        terminate() {}
      };
    }],
    ["답 없음", () => {
      window.Worker = class extends EventTarget {
        postMessage(m) { if (m?.t !== "start") throw new Error("worker에 보냄"); }
        terminate() {}
      };
    }],
  ])
    test(`worker가 시작하지 못하면(${name}) 페이지에서 그린다, 흔들림 0`, async ({ page }) => {
      test.setTimeout(60_000);
      const errors = [];
      page.on("pageerror", (error) => errors.push(error.message));
      await page.addInitScript(fake);
      await watchShifts(page);
      await load(page, 1280);
      // 답 없음은 기다린 뒤(10초) 페이지에서 그린다.
      await expect.poll(async () => Number(await canvas(page).getAttribute("data-bot-draws")), { timeout: 20_000 }).toBeGreaterThan(0);
      expect(await inWorker(page), "페이지에서 그림").toBe(false);
      const shot = await canvas(page).screenshot();
      const result = await compare(page, shot, shot);
      expect(result.inked, "봇이 그려져 있음").toBeGreaterThan(0.05);
      const shifts = await shiftsSince(page, 0);
      expect(shifts.all, shifts.moved).toBe(0);
      expect(errors).toEqual([]);
    });

  // 보낸 수(data-bot-draws)가 아니라 worker가 그렸다고 알려 온 수(data-bot-frames)로: 움직이는 동안 worker가 그리고,
  // 보낸 것은 모두 그려지며, 쉬면 둘 다 멈춘다.
  test("worker 길: 움직이는 동안 worker가 그린 수가 오르고, 보낸 만큼 그려지며, 쉬면 멈춘다", async ({ page }) => {
    await forceGl(page, true);
    await load(page, 1280, "no-preference");
    expect(await inWorker(page)).toBe(true);
    const count = async () => ({
      draws: Number(await canvas(page).getAttribute("data-bot-draws")),
      frames: Number(await canvas(page).getAttribute("data-bot-frames") ?? 0),
    });
    const area = await hero(page).boundingBox();
    const before = await count();
    await page.mouse.move(area.x + 4, area.y + 40, { steps: 10 });
    await page.mouse.move(area.x + area.width - 4, area.y + 40, { steps: 10 });
    await expect.poll(async () => (await count()).frames - before.frames).toBeGreaterThan(20);
    await expect(canvas(page)).toHaveAttribute("data-bot-loop", "parked", { timeout: 12_000 });
    await expect.poll(async () => { const c = await count(); return c.frames - c.draws; }, { message: "보낸 만큼 그림" }).toBe(0);
    const parked = await count();
    await page.waitForTimeout(1500);
    expect(await count()).toEqual(parked);
  });

  // 캔버스를 넘겨받은 worker가 그 뒤에 멈추면(오류): 그 캔버스는 아무도 그릴 수 없으니, 새 캔버스로 바꿔 페이지에서 그린다.
  test("worker가 캔버스를 받은 뒤 멈추면 새 캔버스에 페이지에서 그린다, 흔들림 0", async ({ page }) => {
    await forceGl(page, true);
    await page.addInitScript(() => {
      const Real = window.Worker;
      window.Worker = class extends Real {
        constructor(...args) { super(...args); window.__drawer = this; }
      };
    });
    await watchShifts(page);
    await load(page, 1280);
    expect(await inWorker(page)).toBe(true);
    await expect.poll(async () => Number(await canvas(page).getAttribute("data-bot-frames"))).toBeGreaterThan(0);
    const old = await canvas(page).elementHandle();
    await page.evaluate(() => window.__drawer.dispatchEvent(new Event("error")));
    await expect.poll(() => old.evaluate((el) => el.isConnected)).toBe(false);
    await expect.poll(async () => Number(await canvas(page).getAttribute("data-bot-frames") ?? 0)).toBeGreaterThan(0);
    expect(await inWorker(page), "새 캔버스는 페이지에서 그림").toBe(false);
    const shot = await canvas(page).screenshot();
    const result = await compare(page, shot, shot);
    expect(result.inked, "봇이 그려져 있음").toBeGreaterThan(0.05);
    const shifts = await shiftsSince(page, 0);
    expect(shifts.all, shifts.moved).toBe(0);
  });

  // #2609: worker는 GL이 분명히 하드웨어일 때만 그린다(GPU 없이 그리는 Chrome에서 worker가 캔버스에 그리면 페이지가 멈출 수
  // 있었다). 처음 방문에 worker가 GL을 보고(그리기 전에, 메인 스레드 밖에서) 판정을 이 브라우저에 남기고, 그 판정대로
  // 그린다. 다시 오면 소프트웨어 판정은 그대로 써서 worker를 만들지 않고, 하드웨어 판정은 그사이 소프트웨어로 바뀌었을
  // 수 있어(GPU 오류 · 드라이버 차단) worker가 다시 본다. 이 시험은 어느 판정이든(로컬 GPU · CI 소프트웨어) 판정대로인지 본다.
  test("GL 판정: 처음에 보고 남기며 판정대로 그리고, 다시 오면 하드웨어는 다시 보고 소프트웨어는 worker 없이 그린다", async ({ page }) => {
    await page.addInitScript(() => {
      const Real = window.Worker;
      window.__workers = 0;
      window.__starts = [];
      window.Worker = class extends Real {
        constructor(...args) { super(...args); window.__workers++; }
        postMessage(m, ...rest) {
          if (m?.t === "start") window.__starts.push(m.t);
          return super.postMessage(m, ...rest);
        }
      };
    });
    await load(page, 1280);
    const gpu = await readGl(page);
    expect(gpu, "판정을 남김").not.toBeNull();
    // CI는 소프트웨어(SwiftShader)로 그린다: 실제 확인 그대로 두면 페이지에서 그려야 한다(#2609).
    if (process.env.CI) expect(gpu, "CI의 소프트웨어 GL은 페이지 길").toBe(false);
    expect(await page.evaluate(() => window.__starts), "처음에는 worker가 GL을 봄").toEqual(["start"]);
    expect(await inWorker(page), `판정(하드웨어 ${gpu})대로 그림`).toBe(gpu);
    await load(page, 1280);
    expect(await page.evaluate(() => window.__starts), "하드웨어는 다시 봄, 소프트웨어는 worker 없음").toEqual(gpu ? ["start"] : []);
    expect(await page.evaluate(() => window.__workers), "소프트웨어 판정이면 worker를 만들지 않음").toBe(gpu ? 1 : 0);
    expect(await inWorker(page)).toBe(gpu);
  });

  // 남긴 하드웨어 판정은 믿지 않고 다시 본다(GPU 오류 · 드라이버 차단으로 소프트웨어가 될 수 있음): 이번 확인이 소프트웨어면
  // worker는 그리지 않고 페이지에서 그리며, 판정을 소프트웨어로 바꿔 남긴다.
  test("남긴 하드웨어 판정이 있어도 다시 보고, 이번에 소프트웨어면 페이지에서 그리고 판정을 바꾼다", async ({ page }) => {
    await storeGl(page, true);
    await setCheck(page, false);
    await load(page, 1280);
    await expect.poll(() => readGl(page), { message: "판정을 소프트웨어로 바꿔 남김" }).toBe(false);
    expect(await inWorker(page), "페이지에서 그림").toBe(false);
  });

  test("소프트웨어 판정이면 worker를 만들지 않고 페이지에서 그린다, 흔들림 0", async ({ page }) => {
    await forceGl(page, false);
    await page.addInitScript(() => {
      const Real = window.Worker;
      window.__workers = 0;
      window.Worker = class extends Real {
        constructor(...args) { super(...args); window.__workers++; }
      };
    });
    await watchShifts(page);
    await load(page, 1280, "no-preference");
    expect(await page.evaluate(() => window.__workers)).toBe(0);
    expect(await inWorker(page), "페이지에서 그림").toBe(false);
    const shot = await canvas(page).screenshot();
    const result = await compare(page, shot, shot);
    expect(result.inked, "봇이 그려져 있음").toBeGreaterThan(0.05);
    const shifts = await shiftsSince(page, 0);
    expect(shifts.all, shifts.moved).toBe(0);
  });
});
