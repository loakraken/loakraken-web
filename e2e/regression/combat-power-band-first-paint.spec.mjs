// 회귀(A7 첫 로드, 11-30 훑기): 한 단 화면(≤900)에서 결과 띠는 HTML에서는 입력 카드보다 앞에 오지만 화면 아래에 붙는다.
// 카드가 오기 전에는 화면이 짧아 띠가 가운데(360에서 y 439)에 그려졌다가, 카드가 다 오면 아래(y 702)로 뛰었다. 붙은 상자가
// 옮겨 가는 것은 흔들림 기록(layout-shift)에 잡히지 않아, 카드가 오기 전으로 문서를 잘라 띠가 그려지지 않는지 직접 본다.
import { test, expect, gotoReady } from "../support/fixtures.mjs";

for (const width of [320, 360, 768])
  test(`${width} 시뮬레이터: 입력 카드가 오기 전에는 결과 띠를 그리지 않아 가운데에서 아래로 뛰지 않는다 @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await gotoReady(page, `/tools/combat-power?character=${encodeURIComponent("전투력젬바꿈")}`);
    await expect(page.getByRole("combobox", { name: "보석 모두 같은 레벨로" })).toBeVisible();
    const { cut, whole } = await page.evaluate(async () => {
      const frame = () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      // On a copy of <body>, never on the nodes React holds (a commit mid-cut broke them: cutEverywhere's rule); the
      // original comes back at the end.
      const original = document.body;
      const copy = original.cloneNode(true);
      original.replaceWith(copy);
      const band = copy.querySelector('section[aria-labelledby="cp-result"]');
      // As a first HTML that stopped right after the band: everything after it in document order is not in yet.
      const after = [];
      for (let node = band; node && node !== copy; node = node.parentNode) {
        const siblings = [];
        for (let next = node.nextSibling; next; next = next.nextSibling) siblings.push(next);
        after.push([node.parentNode, siblings]);
      }
      for (const [, siblings] of after) for (const s of siblings) s.remove();
      await frame();
      const state = () => ({ visibility: getComputedStyle(band).visibility, y: Math.round(band.getBoundingClientRect().y) });
      const cut = state();
      for (const [parent, siblings] of after) parent.append(...siblings);
      await frame();
      const result = { cut, whole: state() };
      copy.replaceWith(original);
      return result;
    });
    expect(cut.visibility, `카드 전 띠 (y ${cut.y})`).toBe("hidden");
    expect(whole.visibility, "다 온 뒤 띠").toBe("visible");
  });
