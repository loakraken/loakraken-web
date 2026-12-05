// 진단 전용(병합 안 함): market-detail-title.spec.mjs:79를 320 · 390에서 20번씩, 사이트 글꼴 파일을 100~150ms 늦게 보내며
// 되풀이한다. 실패시키지 않고 기록만 남긴다: 레이아웃 흔들림 항목의 원본 출처(소수점 상자, 노드 경로), 그때의 스크롤 위치,
// 시세판 갱신 줄(p.note)의 상자(처음 · 끝), 글꼴 상태(어느 글꼴로 그려졌는지). 줄마다 'NOTEDIAG '로 시작하는 JSON 한 줄.
import { test, expect, gotoReady } from "../support/fixtures.mjs";
import { watchShifts } from "../support/shifts.mjs";

const board = (page) => page.locator('section[aria-labelledby="board-heading"]');
const detail = (page) => page.locator("section").filter({ has: page.getByRole("heading", { name: "시세 추이" }) }).first();
const NOTE = "section[aria-labelledby=board-heading] [class*=freshness] > p";
const RUNS = 20;

/** Every layout-shift entry, raw: value, input flag, time, scroll at that moment, each source's node path and rects. */
const recordShifts = () => {
  window.__rawShifts = [];
  window.__faces = [];
  const path = (node) => {
    const parts = [];
    for (let el = node?.nodeType === 3 ? node.parentElement : node; el && parts.length < 4; el = el.parentElement)
      parts.unshift(`${el.tagName.toLowerCase()}${typeof el.className === "string" && el.className ? "." + el.className.split(" ")[0] : ""}`);
    return parts.join(">") + (node?.nodeType === 3 ? ">#text" : "");
  };
  const rect = (r) => (r ? [r.x, r.y, r.width, r.height].map((n) => +n.toFixed(3)) : null);
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries())
      window.__rawShifts.push({
        t: +entry.startTime.toFixed(1),
        v: +entry.value.toFixed(5),
        input: entry.hadRecentInput,
        scroll: [scrollX, scrollY],
        sources: (entry.sources ?? []).map((s) => ({ node: path(s.node), text: s.node?.nodeType === 3 ? s.node.nodeValue.slice(0, 40) : undefined, prev: rect(s.previousRect), now: rect(s.currentRect) })),
      });
  }).observe({ type: "layout-shift", buffered: true });
  const done = (state) => (event) => {
    for (const face of event.fontfaces) window.__faces.push(`${face.family.replace(/["']/g, "")} ${face.weight} ${state} ${Math.round(performance.now())}ms`);
  };
  document.fonts?.addEventListener("loadingdone", done("loaded"));
  document.fonts?.addEventListener("loadingerror", done("error"));
};

/** The note's rect and which face draws it: its width against clones drawn in the fallback faces only and in the site face. */
const readNote = (sel) => {
  const p = document.querySelector(sel);
  if (!p) return null;
  const r = p.getBoundingClientRect();
  const family = getComputedStyle(p).fontFamily;
  const clone = (fam) => {
    const c = p.cloneNode(true);
    c.style.cssText = `position:absolute;visibility:hidden;white-space:nowrap;font-family:${fam}`;
    p.parentElement.append(c);
    const w = c.getBoundingClientRect().width;
    c.remove();
    return +w.toFixed(3);
  };
  return {
    rect: [r.x, r.y, r.width, r.height].map((n) => +n.toFixed(3)),
    text: p.textContent,
    asPage: clone(family),
    fallbackOnly: clone(family.split(",").slice(1).join(",")),
    visibility: getComputedStyle(p.parentElement).visibility,
    fonts: `${document.fonts.status}:${[...document.fonts].map((f) => `${f.family.replace(/["']/g, "")}/${f.weight}/${f.status}`).join(",")}`,
    scroll: [scrollX, scrollY],
    t: Math.round(performance.now()),
  };
};

// Round 2: the board's observedAt is pinned per request so the note's minute changes between the first load and the sort:
// 06:40 → 06:41 (a '0' becomes a narrower '1') against 07:34 → 07:35 (nearly the same width). No font delay.
const TURNS = { narrower: ["2026-12-05T21:40:30Z", "2026-12-05T21:41:30Z"], same: ["2026-12-05T22:34:30Z", "2026-12-05T22:35:30Z"] };
for (const width of [320, 390])
  for (let run = 1; run <= RUNS; run++) {
    const turn = run % 2 ? "narrower" : "same";
    const delay = 0;
    test(`진단 ${width} #${run} 분 바뀜 ${turn}: 정렬 · 쪽 바꿈 동안 갱신 줄 기록 @regression`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await watchShifts(page);
      await page.addInitScript(recordShifts);
      let shown = null;
      await page.route("**/api/markets/board?*", async (route) => {
        let response;
        let body;
        try {
          response = await route.fetch();
          body = await response.json();
        } catch (error) {
          if (/disposed|aborted|cancell?ed/i.test(String(error?.message))) return;
          throw error;
        }
        if (body.ok) body.envelope.data.observedAt = TURNS[turn][shown ? 1 : 0];
        if (body.ok && shown) {
          body.envelope.data.items = structuredClone(shown);
          const first = body.envelope.data.items[0];
          if (route.request().url().includes("page=2")) Object.assign(first, { bundleCount: 1, tradesYesterday: null, trades7d: null, volumeDate: null });
          else Object.assign(first, { bundleCount: 100 });
        }
        await route.fulfill({ response, json: body });
      });
      await gotoReady(page, "/market");
      const facts = detail(page).locator("dl").first();
      await expect(facts).toBeVisible();
      shown = await page.evaluate(async () => (await (await fetch("/api/markets/board?tab=REFINING&tier=4&page=1&sort=default")).json()).envelope.data.items);
      const start = await page.evaluate(readNote, NOTE);
      const from = await page.evaluate(() => window.__rawShifts.length);
      const steps = [];
      for (const [act, check] of [
        [() => board(page).getByRole("group", { name: "정렬" }).getByRole("button", { name: "고가" }).click(), /개당/],
        [() => board(page).getByRole("navigation", { name: "페이지" }).getByRole("button", { name: "2" }).click(), /전일 거래량—/],
      ]) {
        await act();
        await expect(facts).toContainText(check);
        await page.waitForTimeout(500);
        steps.push(await page.evaluate(readNote, NOTE));
      }
      const out = await page.evaluate((from) => ({ before: window.__rawShifts.slice(0, from), during: window.__rawShifts.slice(from), faces: window.__faces, helper: window.__shiftLog }), from);
      console.log(`NOTEDIAG ${JSON.stringify({ width, run, delay, turn, noteShift: out.during.some((e) => e.sources.some((s) => s.node.includes("note"))), start, steps, ...out })}`);
    });
  }
