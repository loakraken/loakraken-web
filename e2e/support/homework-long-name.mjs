// 숙제 체크의 긴 이름(한글 12자) 카드 머리 · 표 이름 칸 검사, Chromium(@regression)과 실제 WebKit(e2e/webkit)이 같이 쓴다.
// 원정대는 페이지를 열기 전에 이 브라우저 저장에 넣는다(요청은 가로채지 않는다).
import { expect, expectNoHorizontalOverflow } from "./fixtures.mjs";

export const LONG = "가나다라마바사아자차카타";
export const SHORT = "짧은이름";

/** Saves a roster of LONG and SHORT (no raids) before the page loads, kept across reloads. */
export const seedLongName = (page) =>
  page.addInitScript(
    ([long, short]) => {
      const KST = 9 * 3600_000;
      const now = Date.now();
      const kst = new Date(now + KST);
      const day = (kst.getUTCDay() + 7 - 3) % 7;
      let week = Date.UTC(kst.getUTCFullYear(), kst.getUTCMonth(), kst.getUTCDate() - day, 6) - KST;
      if (week > now) week -= 7 * 86400_000;
      const characters = [long, short].map((n, i) => ({
        name: n,
        server: "시험서버",
        className: "블레이드",
        itemLevel: 1700 - i,
        gold: true,
        raids: [],
      }));
      if (!localStorage.getItem("loakraken-homework"))
        localStorage.setItem("loakraken-homework", JSON.stringify({ version: 1, week, characters }));
    },
    [LONG, SHORT],
  );

export const longCard = (page) => page.getByRole("region", { name: `${LONG} 숙제` });

/**
 * The card head with the long name: 대표 and 빼기 inside the card, the name cut on one line (as tall as a short
 * name's), the full name in the heading text and its title, and the page not scrolling sideways.
 */
export async function checkLongNameCard(page, where) {
  const card = longCard(page);
  const heading = card.getByRole("heading", { level: 3 });
  await expect(heading).toHaveText(LONG);
  const box = await card.boundingBox();
  for (const name of [`${LONG} 대표 캐릭터`, `${LONG} 빼기`]) {
    const b = await card.getByRole("button", { name }).boundingBox();
    expect(b.x, `${where}: ${name} 왼쪽`).toBeGreaterThanOrEqual(box.x);
    expect(b.x + b.width, `${where}: ${name} 오른쪽`).toBeLessThanOrEqual(box.x + box.width + 0.5);
  }
  expect(await heading.evaluate((h) => h.scrollWidth > h.clientWidth), `${where}: 이름은 줄임표`).toBe(true);
  const short = await page.getByRole("region", { name: `${SHORT} 숙제` }).getByRole("heading", { level: 3 }).boundingBox();
  expect((await heading.boundingBox()).height, `${where}: 이름은 한 줄 (짧은 이름과 같은 높이)`).toBe(short.height);
  // The cut name is still whole for a pointer hover (title) and for a reader (the heading text above).
  await expect(heading).toHaveAttribute("title", LONG);
  await expectNoHorizontalOverflow(page);
}

/**
 * 표 보기 (already open): the name's own style cuts at 10em with "…" (checked on the computed style, so it holds
 * whichever face is drawn), it stays within that cap and ends before 대표, both inside the name cell; 대표 is in
 * reach; the table scrolls inside its own box only. Whether 12 Hangul are actually cut depends on the face:
 * 10.24em in Kraken Sans (cut by 3px at 13px), 9.93em in its metric-matched fallback (fits), and Kraken Sans
 * is display: optional, so a run may draw either.
 */
export async function checkLongNameTable(page) {
  const table = page.getByRole("region", { name: "원정대 숙제 표" });
  const cellName = table.getByTitle(LONG);
  await expect(cellName).toHaveText(LONG);
  const mainInTable = table.getByRole("button", { name: `${LONG} 대표 캐릭터` });
  const fit = await cellName.evaluate((s) => {
    const style = getComputedStyle(s);
    const box = s.getBoundingClientRect();
    const cell = s.closest("th").getBoundingClientRect();
    return {
      style: { textOverflow: style.textOverflow, overflow: style.overflowX, whiteSpace: style.whiteSpace },
      capEm: parseFloat(style.maxWidth) / parseFloat(style.fontSize),
      width: box.width,
      cap: parseFloat(style.maxWidth),
      left: box.left,
      right: box.right,
      cellLeft: cell.left,
      cellRight: cell.right,
    };
  });
  expect(fit.style, "표 이름은 줄임표로 자르는 모양").toEqual({ textOverflow: "ellipsis", overflow: "hidden", whiteSpace: "nowrap" });
  expect(fit.capEm, "표 이름 폭 한도 = 10em").toBeCloseTo(10, 5);
  expect(fit.width, "표 이름은 10em 안").toBeLessThanOrEqual(fit.cap + 0.5);
  expect(fit.left, "표 이름은 이름 칸 안").toBeGreaterThanOrEqual(fit.cellLeft);
  const button = await mainInTable.boundingBox();
  expect(fit.right, "표 이름은 대표 앞에서 끝남").toBeLessThanOrEqual(button.x);
  expect(button.x + button.width, "대표는 이름 칸 안").toBeLessThanOrEqual(fit.cellRight + 0.5);
  await expect(mainInTable).toBeInViewport();
  await expectNoHorizontalOverflow(page);
}
