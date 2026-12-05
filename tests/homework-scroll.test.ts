import assert from "node:assert/strict";
import test from "node:test";
import vm from "node:vm";
import { SCROLL_KEY, SCROLL_SCRIPT } from "../lib/tools/homework-scroll";

/** Runs the loading shell's script in a page with this navigation type and saved spot, scrolled to `at`. */
function run(type: string | undefined, saved: string | null, at = 0) {
  const store = new Map<string, string>();
  if (saved !== null) store.set(SCROLL_KEY, saved);
  const page = {
    sessionStorage: {
      getItem: (key: string) => store.get(key) ?? null,
      removeItem: (key: string) => void store.delete(key),
    },
    performance: { getEntriesByType: () => (type ? [{ type }] : []) },
    history: { scrollRestoration: "auto" },
    window: {} as { __hwScroll?: number },
    scrollY: at,
    scrollTo: (_x: number, y: number) => void (page.scrollY = y),
  };
  vm.runInNewContext(SCROLL_SCRIPT, page);
  return { restoration: page.history.scrollRestoration, spot: page.window.__hwScroll, left: store.get(SCROLL_KEY), y: page.scrollY };
}

test("새로고침 · 뒤로 가기에 저장된 자리가 있으면 브라우저 되살리기를 막고 자리를 남긴다", () => {
  for (const type of ["reload", "back_forward"]) {
    assert.deepEqual(run(type, "1366"), { restoration: "manual", spot: 1366, left: undefined, y: 0 }, type);
  }
});

test("브라우저가 짧은 화면에 이미 되살렸으면(225) 맨 위로: 숙제가 그려질 때 맨 아래 정보가 화면 밖", () => {
  assert.deepEqual(run("reload", "1366", 225), { restoration: "manual", spot: 1366, left: undefined, y: 0 });
});

test("새로 열기, 저장된 자리 없음 · 0 · 숫자 아님은 그대로(브라우저가 하던 대로)", () => {
  for (const [type, saved] of [
    ["navigate", "1366"],
    [undefined, "1366"],
    ["reload", null],
    ["reload", "0"],
    ["reload", "abc"],
  ] as const) {
    assert.deepEqual(run(type, saved, 225), { restoration: "auto", spot: undefined, left: undefined, y: 225 }, `${type} ${saved}`);
  }
});

test("저장소를 쓸 수 없어도 오류 없이 그대로", () => {
  const page = {
    get sessionStorage(): never {
      throw new Error("denied");
    },
    performance: { getEntriesByType: () => [{ type: "reload" }] },
    history: { scrollRestoration: "auto" },
    window: {} as { __hwScroll?: number },
  };
  assert.doesNotThrow(() => vm.runInNewContext(SCROLL_SCRIPT, page));
  assert.equal(page.history.scrollRestoration, "auto");
  assert.equal(page.window.__hwScroll, undefined);
});
