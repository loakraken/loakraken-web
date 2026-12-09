// 회귀(#1137): 수집품 랭킹의 'N종 보기'와 원정대 랭킹의 'N명 보기'(펼침 요약)는 글자 높이(17px)만큼만 눌렸다. 휴대폰
// 폭에서는 누르는 칸이 44 × 44여야 하고(A36, hit-44), 그 칸이 자기 표 칸 안에 들어가 이웃 줄과 겹치지 않으며, 표 상자에
// 세로 · 가로 스크롤을 만들지 않아야 한다. 표 칸 안을 글자 가운데를 지나 0.5px 간격으로 훑어, 그 요약이 끊김 없이 받는
// 높이 · 너비를 elementFromPoint로 잰다(크롬은 터치 위치를 가까운 단추로 보정하므로 탭이 아니라 좌표의 주인을 본다).
// 한 줄을 펼친 상태도 본다: 요약이 칸 맨 위로 올라가, 가운데에 둔 44px 칸이 표 칸 위로 4.5px 나가 잘리고 목록 첫
// 줄(원정대 랭킹은 캐릭터 링크)을 덮던 경우. 펼친 목록 첫 줄의 가운데는 그 줄이 받아야 한다.
// 배치(320 · 360 · 390 · 768 · 1280): 펼침은 그 줄만 키운다. 표 위치, 다른 줄의 높이, 위 줄의 위치가 그대로이고, 아래
// 줄은 그 줄이 커진 만큼만 내려가며, 펼친 줄의 다른 칸 내용은 늘어나지 않는다. 닫힌 줄 높이와 펼친 줄이 목록 밖으로
// 더 커지는 값(extra)은 로그로 남겨 develop과 비교한다.
import { test, expect, gotoReady } from "../support/fixtures.mjs";

const PAGES = [
  { name: "수집품", path: "/rankings?type=collectibles", region: "수집품 랭킹" },
  { name: "원정대", path: "/rankings?type=roster", region: "원정대 " },
];

// Each summary's tap box (44 × 44 at least) and who owns the points just inside its four edges; with a row open, who
// owns the middle of its list's first line.
const probe = (page, prefix) =>
  page.evaluate((prefix) => {
    const region = document.querySelector(`[role='region'][aria-label^='${prefix}']`);
    const summaries = [...region.querySelectorAll("tbody summary")];
    const name = (el) =>
      el ? `${el.tagName.toLowerCase()}${el.className && typeof el.className === "string" ? `.${el.className.split(" ")[0]}` : ""}` : "none";
    const owner = (x, y) => {
      const el = document.elementFromPoint(x, y);
      // Its index, or what else is there (tag.class), or "none" (off screen).
      const i = el ? summaries.indexOf(el.closest("summary")) : -1;
      return i >= 0 ? i : name(el);
    };
    // Brought on screen first (the table scrolls sideways on phones; the column is at its right end): scroll values set
    // directly, so the layout read below is the settled one.
    const show = (el) => {
      region.scrollLeft = region.scrollWidth;
      window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - window.innerHeight / 2);
    };
    return {
      // Row heights and column widths, logged for the develop / branch comparison (the tap box must move nothing).
      rows: [...region.querySelectorAll("tbody tr")].map((tr) => Math.round(tr.getBoundingClientRect().height * 10) / 10),
      cols: [...region.querySelectorAll("thead th")].map((th) => Math.round(th.getBoundingClientRect().width * 10) / 10),
      // The table box itself must not scroll because of a tap box (it only scrolls sideways when the table is wider).
      overflowY: region.scrollHeight - region.clientHeight,
      overflowX: region.scrollWidth - Math.max(region.clientWidth, region.querySelector("table").getBoundingClientRect().width),
      // The area that answers for each summary, found by walking its cell in 0.5px steps through the middle of its text:
      // the unbroken run of points it owns, down and across. The cells cut what reaches over them (fixed ranking columns:
      // overflow hidden), so only what is inside the cell can count; a run cut short by anything else shows its owner.
      boxes: summaries.map((s, i) => {
        show(s);
        const cell = s.closest("td").getBoundingClientRect();
        const text = document.createRange();
        text.selectNodeContents(s);
        const t = text.getBoundingClientRect();
        const cx = t.left + t.width / 2;
        const cy = t.top + t.height / 2;
        // The longest unbroken run of this summary's points, and what owns the points on either side of it.
        const run = (from, to, at) => {
          const points = [];
          for (let p = from + 0.25; p < to; p += 0.5) points.push(at(p));
          let best = { length: 0, stops: [] };
          let start = -1;
          for (let k = 0; k <= points.length; k++) {
            if (k < points.length && points[k] === i) {
              if (start < 0) start = k;
              continue;
            }
            if (start >= 0 && (k - start) * 0.5 > best.length)
              best = { length: (k - start) * 0.5, stops: [points[start - 1] ?? "cell edge", points[k] ?? "cell edge"] };
            start = -1;
          }
          return best;
        };
        const down = run(cell.top, cell.bottom, (y) => owner(cx, y));
        const across = run(cell.left, cell.right, (x) => owner(x, cy));
        return { i, height: down.length, width: across.length, stops: [...new Set([...down.stops, ...across.stops])] };
      }),
      // An open list's first line: its middle belongs to that line (its link on the roster ranking), not to the summary.
      lists: [...region.querySelectorAll("tbody details[open] li:first-child")].map((li) => {
        show(li);
        const target = li.querySelector("a") ?? li;
        const r = target.getBoundingClientRect();
        const el = document.elementFromPoint(r.left + Math.min(r.width / 2, 20), r.top + r.height / 2);
        return el && li.contains(el) ? "ok" : name(el);
      }),
    };
  }, prefix);

// The table's layout, page coordinates (no scrolling in between): each body row's top and height, and the height of each
// cell's own content (a Range over it: a cell box grows with its row, its content must not).
const layout = (page, prefix) =>
  page.evaluate((prefix) => {
    const region = document.querySelector(`[role='region'][aria-label^='${prefix}']`);
    const round = (n) => Math.round(n * 10) / 10;
    const range = document.createRange();
    return {
      tableTop: round(region.getBoundingClientRect().top + window.scrollY),
      rows: [...region.querySelectorAll("tbody tr")].map((tr) => ({
        top: round(tr.getBoundingClientRect().top + window.scrollY),
        height: round(tr.getBoundingClientRect().height),
        cells: [...tr.cells].map((cell) => {
          if (cell.querySelector("details")) return null;
          range.selectNodeContents(cell);
          return round(range.getBoundingClientRect().height);
        }),
      })),
      list: round(region.querySelector("tbody details[open] ol")?.getBoundingClientRect().height ?? 0),
    };
  }, prefix);

const OPEN = 1;

for (const { name, path, region: prefix } of PAGES)
  test.describe(`${name} 랭킹 펼침 요약 누르는 칸 @regression`, () => {
    for (const width of [320, 360, 390, 768, 1280])
      test(`${width}: 펼침 요약은 휴대폰에서 44px로 눌리고, 펼침은 그 줄만 키운다`, async ({ page }) => {
        // Under 700 the tap area is on (hit-44); 768 and 1280 only check that the layout is the same as before.
        const phone = width < 700;
        await page.setViewportSize({ width, height: 800 });
        await gotoReady(page, path);
        const summaries = page.getByRole("region", { name: new RegExp(`^${prefix}`) }).locator("tbody summary");
        await expect(summaries.first()).toBeVisible();
        const count = await summaries.count();
        expect(count, "요약이 둘 이상(이웃을 볼 수 있게)").toBeGreaterThan(1);
        await page.evaluate(() => window.scrollTo(0, 0));
        const closed = await layout(page, prefix);
        for (const open of [null, OPEN]) {
          const label = `${name} ${width}${open != null ? ` (${open + 1}번째 줄 펼침)` : ""}`;
          if (open != null) {
            // That row's list unfolded (its summary then sits at the top of a tall cell). Measured from the same scroll.
            await summaries.nth(open).click();
            await page.evaluate(() => window.scrollTo(0, 0));
            const opened = await layout(page, prefix);
            const row = opened.rows[open];
            const grow = Math.round((row.height - closed.rows[open].height) * 10) / 10;
            // What the row grows by beyond its list's own height (the summary's space and the list's margin).
            console.log(`[summary-layout] ${label}: ${JSON.stringify({ closedRows: closed.rows.map((r) => r.height), grow, list: opened.list, extra: Math.round((grow - opened.list) * 10) / 10 })}`);
            expect(opened.tableTop, `${label}: 표가 움직임`).toBe(closed.tableTop);
            opened.rows.forEach((r, i) => {
              if (i === open) return;
              expect(r.height, `${label}: ${i + 1}번째 줄 높이가 바뀜`).toBe(closed.rows[i].height);
              // Rows above stay put; rows below move by the open row's growth only.
              expect(r.top, `${label}: ${i + 1}번째 줄 위치`).toBeCloseTo(closed.rows[i].top + (i > open ? grow : 0), 0);
            });
            // The open row's other cells: the cells grow with the row, their content does not stretch.
            expect(row.cells, `${label}: 펼친 줄의 다른 칸 내용 높이`).toEqual(closed.rows[open].cells);
          } else {
            console.log(`[summary-layout] ${label}: ${JSON.stringify({ closedRows: closed.rows.map((r) => r.height) })}`);
          }
          if (!phone) continue;
          const seen = await probe(page, prefix);
          console.log(`[summary-tap] ${label}: ${JSON.stringify(seen)}`);
          // 44px down and across inside its own cell (0.5px steps: 43.5 at the least).
          for (const box of seen.boxes) {
            expect(box.height, `${label}: ${box.i + 1}번째 요약이 받는 높이(끊은 것: ${box.stops})`).toBeGreaterThanOrEqual(43.5);
            expect(box.width, `${label}: ${box.i + 1}번째 요약이 받는 너비(끊은 것: ${box.stops})`).toBeGreaterThanOrEqual(43.5);
          }
          expect(seen.lists, `${label}: 펼친 목록 첫 줄을 다른 것이 받음`).toEqual(open != null ? ["ok"] : []);
          expect(seen.overflowY, `${label}: 표 상자의 세로 스크롤`).toBeLessThanOrEqual(0);
          // Under 1px: the table's own fractional width (develop 0.5).
          expect(seen.overflowX, `${label}: 표 상자의 가로 넘침(표 너비 밖)`).toBeLessThan(1);
        }
      });
  });
