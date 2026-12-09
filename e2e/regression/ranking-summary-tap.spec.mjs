// 회귀(#1137): 수집품 랭킹의 'N종 보기'와 원정대 랭킹의 'N명 보기'(펼침 요약)는 글자 높이(17px)만큼만 눌렸다. 휴대폰
// 폭에서는 누르는 칸이 44 × 44여야 하고(A36, hit-44), 그 칸이 자기 표 칸 안에 들어가 이웃 줄과 겹치지 않으며, 표 상자에
// 세로 · 가로 스크롤을 만들지 않아야 한다. 칸의 끝(위 · 아래 · 왼쪽 · 오른쪽 1px 안)을 누르면 그 요약이 받는지
// elementFromPoint로 본다(크롬은 터치 위치를 가까운 단추로 보정하므로 탭이 아니라 좌표의 주인을 본다). 한 줄을 펼친
// 상태도 본다: 요약이 칸 맨 위로 올라가, 가운데에 둔 44px 칸이 표 칸 위로 4.5px 나가 잘리고 목록 첫 줄(원정대 랭킹은
// 캐릭터 링크)을 덮던 경우. 펼친 목록 첫 줄의 가운데는 그 줄이 받아야 한다.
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
      boxes: summaries.map((s, i) => {
        show(s);
        const r = s.getBoundingClientRect();
        // The cells cut what reaches over them (fixed ranking columns: overflow hidden), so the 44px band must fit in the
        // summary's own cell: centred on the summary, or from the cell's top when the summary sits there (an open row).
        const cell = s.closest("td").getBoundingClientRect();
        const cx = r.left + r.width / 2;
        const cy = r.top + r.height / 2;
        const w = Math.max(r.width + 4, 44);
        const h = Math.max(r.height + 4, 44);
        const top = Math.max(cy - h / 2, cell.top);
        const ends = {
          top: owner(cx, top + 1),
          bottom: owner(cx, top + h - 1),
          left: owner(cx - w / 2 + 1, cy),
          right: owner(cx + w / 2 - 1, cy),
        };
        return { i, height: Math.round(r.height), ends: Object.entries(ends).filter(([, o]) => o !== i).map(([k, o]) => `${k}:${o}`) };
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

for (const { name, path, region: prefix } of PAGES)
  test.describe(`${name} 랭킹 펼침 요약 누르는 칸 @regression`, () => {
    for (const width of [320, 360, 390])
      test(`${width}: 펼침 요약은 44px로 눌리고 이웃과 겹치지 않는다`, async ({ page }) => {
        await page.setViewportSize({ width, height: 800 });
        await gotoReady(page, path);
        const summaries = page.getByRole("region", { name: new RegExp(`^${prefix}`) }).locator("tbody summary");
        await expect(summaries.first()).toBeVisible();
        const count = await summaries.count();
        expect(count, "요약이 둘 이상(이웃을 볼 수 있게)").toBeGreaterThan(1);
        for (const open of [null, 1]) {
          // `open`: that row's list unfolded (its summary then sits at the top of a tall cell).
          if (open != null) await summaries.nth(open).click();
          const seen = await probe(page, prefix);
          const label = `${name} ${width}${open != null ? ` (${open + 1}번째 줄 펼침)` : ""}`;
          console.log(`[summary-tap] ${label}: ${JSON.stringify(seen)}`);
          for (const box of seen.boxes)
            expect(box.ends, `${label}: ${box.i + 1}번째 요약(높이 ${box.height})의 44px 칸 끝을 다른 것이 받음`).toEqual([]);
          expect(seen.lists, `${label}: 펼친 목록 첫 줄을 다른 것이 받음`).toEqual(open != null ? ["ok"] : []);
          expect(seen.overflowY, `${label}: 표 상자의 세로 스크롤`).toBeLessThanOrEqual(0);
          // Under 1px: the table's own fractional width (develop 0.5).
          expect(seen.overflowX, `${label}: 표 상자의 가로 넘침(표 너비 밖)`).toBeLessThan(1);
        }
      });
  });
