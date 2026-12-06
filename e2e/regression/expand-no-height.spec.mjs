// 회귀(A7, #833): 공통 펼침(<details>, expand.module.css)은 높이를 늘리는 애니메이션이 없다. 아크 그리드 코어를 열면
// 내용은 누른 직후 끝 높이를 잡고(아래 내용은 한 번만 내려감) 내용만 서서히 나타난다. 전에는 220ms 동안 높이가 0에서
// 끝 높이로 자라 아래 줄들이 10여 번 나눠 내려갔다. 1280 · 360.
import { test, expect, characterPath } from "../support/fixtures.mjs";

for (const width of [1280, 360])
  test(`@A7 아크 그리드 코어 펼침: 높이는 바로, 내용만 나타남 · 누른 줄 제자리 · 바로 아래 @${width} @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(characterPath("상세"));
    const panel = page.getByRole("region", { name: "아크 그리드", exact: true });
    const core = panel.locator("details").first();
    const summary = core.locator("summary");
    await expect(summary).toBeVisible();
    await expect(core).not.toHaveAttribute("open", "");
    await summary.scrollIntoViewIfNeeded();
    // Every frame from the click on for 400ms (the old height motion ran 220ms): the clicked row's top, the panel's
    // bottom (what is below moves with it) and the content's opacity.
    const trace = await panel.evaluate(async (root) => {
      const details = root.querySelector("details");
      const head = details.querySelector("summary");
      const at = () => ({
        row: Math.round(head.getBoundingClientRect().top + scrollY),
        bottom: Math.round(root.getBoundingClientRect().bottom + scrollY),
        opacity: Number(getComputedStyle(details, "::details-content").opacity),
      });
      const before = at();
      head.click();
      const frames = [at()];
      const start = performance.now();
      while (performance.now() - start < 400) {
        await new Promise((done) => requestAnimationFrame(done));
        frames.push(at());
      }
      return { before, frames };
    });
    const { before, frames } = trace;
    const last = frames.at(-1);
    await expect(core).toHaveAttribute("open", "");
    expect(last.bottom, "펼친 뒤 아래가 내려감").toBeGreaterThan(before.bottom);
    // The height is there at the click: every frame has the final bottom (one move, at the click, none after).
    expect([...new Set(frames.map((frame) => frame.bottom))], "펼치는 동안 아래 위치(한 번만 바뀜)").toEqual([last.bottom]);
    for (const frame of frames) expect(Math.abs(frame.row - before.row), "누른 줄 제자리(±1px)").toBeLessThanOrEqual(1);
    // Only the content appears: it starts see-through and ends opaque.
    expect(frames[0].opacity, "누른 직후 내용은 아직 투명").toBeLessThan(0.5);
    expect(last.opacity, "끝에는 내용이 다 보임").toBe(1);
    // The content opens right under the clicked row.
    const [head, content] = await Promise.all([
      summary.boundingBox(),
      core.locator(":scope > :not(summary)").first().boundingBox(),
    ]);
    expect(content.y, "펼친 내용이 누른 줄 아래에서 열림").toBeGreaterThanOrEqual(head.y + head.height - 1);
    // Closing is at once too: the panel is back to its first bottom at the click.
    const closed = await panel.evaluate((root) => {
      root.querySelector("details > summary").click();
      return Math.round(root.getBoundingClientRect().bottom + scrollY);
    });
    expect(closed, "접으면 바로 처음 높이").toBe(before.bottom);
  });
