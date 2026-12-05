import assert from "node:assert/strict";
import test from "node:test";
import vm from "node:vm";
import { SCROLL_KEY, SCROLL_SCRIPT, claimScroll, doneScroll, heldScroll, holdScroll, releaseScroll, saveScroll } from "../lib/tools/homework-scroll";

type Page = { restoration: string; spot: number | undefined; saved: unknown; y: number };

/**
 * Runs the loading shell's script in a page: this navigation type, this history entry key (null: no
 * Navigation API), these saved spots, scrolled to `at`.
 */
function run(type: string | undefined, entry: string | null, saved: unknown, at = 0): Page {
  const store = new Map<string, string>();
  if (saved !== undefined) store.set(SCROLL_KEY, typeof saved === "string" ? saved : JSON.stringify(saved));
  const listeners: ((event: { navigationType: string }) => void)[] = [];
  const navigation =
    entry === null
      ? undefined
      : {
          currentEntry: { key: entry },
          addEventListener: (_type: string, listener: (event: { navigationType: string }) => void) => void listeners.push(listener),
          removeEventListener: (_type: string, listener: (event: { navigationType: string }) => void) =>
            void listeners.splice(listeners.indexOf(listener), 1),
        };
  const window = { __hwScroll: undefined as number | undefined, navigation };
  const page = {
    window,
    navigation: window.navigation,
    sessionStorage: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => void store.set(key, value),
    },
    performance: { getEntriesByType: () => (type ? [{ type }] : []) },
    history: { scrollRestoration: "auto" },
    scrollY: at,
    scrollTo: (_x: number, y: number) => void (page.scrollY = y),
  };
  vm.runInNewContext(SCROLL_SCRIPT, page);
  const left = store.get(SCROLL_KEY);
  return { restoration: page.history.scrollRestoration, spot: window.__hwScroll, saved: parsed(left), y: page.scrollY };
}

/** Like run, then the page navigates with these types; returns the restore mode and the waiting spot after each. */
function runThen(types: string[]) {
  const store = new Map<string, string>([[SCROLL_KEY, JSON.stringify({ A: 1366 })]]);
  const listeners: ((event: { navigationType: string }) => void)[] = [];
  const navigation = {
    currentEntry: { key: "A" },
    addEventListener: (_type: string, listener: (event: { navigationType: string }) => void) => void listeners.push(listener),
    removeEventListener: (_type: string, listener: (event: { navigationType: string }) => void) =>
      void listeners.splice(listeners.indexOf(listener), 1),
  };
  const page = {
    window: { navigation } as Record<string, unknown>,
    navigation,
    sessionStorage: { getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => void store.set(key, value) },
    performance: { getEntriesByType: () => [{ type: "reload" }] },
    history: { scrollRestoration: "auto" },
    scrollY: 0,
    scrollTo: () => {},
  };
  vm.runInNewContext(SCROLL_SCRIPT, page);
  const modes = [page.history.scrollRestoration];
  const held = [page.window.__hwScroll];
  for (const navigationType of types) {
    for (const listener of [...listeners]) listener({ navigationType });
    modes.push(page.history.scrollRestoration);
    held.push(page.window.__hwScroll);
    page.history.scrollRestoration = "manual";
  }
  return { modes, held, left: listeners.length };
}

test("다른 곳으로 옮기기(push · 뒤로/앞으로) 전에 되살리기를 브라우저에 돌려준다, Next의 replace는 빼고 한 번만(codex #2383 P2)", () => {
  assert.deepEqual(runThen(["replace", "push", "push"]), {
    modes: ["manual", "manual", "auto", "manual"],
    held: [1366, 1366, undefined, undefined],
    left: 0,
  });
  assert.deepEqual(runThen(["traverse"]), { modes: ["manual", "auto"], held: [1366, undefined], left: 0 });
});

function parsed(text: string | undefined) {
  try {
    return text === undefined ? undefined : JSON.parse(text);
  } catch {
    return text;
  }
}

test("이 기록 항목에 남긴 자리가 있으면(새로고침 · 뒤로 가기) 브라우저 되살리기를 막고 자리를 남긴다, 쓴 자리는 지움", () => {
  for (const type of ["reload", "back_forward"]) {
    assert.deepEqual(run(type, "A", { A: 1366, B: 3000 }), { restoration: "manual", spot: 1366, saved: { B: 3000 }, y: 0 }, type);
  }
});

test("브라우저가 짧은 화면에 이미 되살렸으면(225) 맨 위로: 숙제가 그려질 때 맨 아래 정보가 화면 밖", () => {
  assert.deepEqual(run("reload", "A", { A: 1366 }, 225), { restoration: "manual", spot: 1366, saved: {}, y: 0 });
});

test("다른 기록 항목의 자리는 쓰지 않는다(뒤로 두 번 → A에 B의 자리가 오지 않음, codex #2383 P3-1)", () => {
  assert.deepEqual(run("back_forward", "A", { B: 3000 }, 225), { restoration: "auto", spot: undefined, saved: { B: 3000 }, y: 225 });
});

test("Navigation API가 없으면 새로고침에서만, 'reload' 자리로", () => {
  assert.deepEqual(run("reload", null, { reload: 1366 }), { restoration: "manual", spot: 1366, saved: {}, y: 0 });
  assert.deepEqual(run("back_forward", null, { reload: 1366 }, 225), { restoration: "auto", spot: undefined, saved: { reload: 1366 }, y: 225 });
});

test("새로 열기, 남긴 자리 없음 · 0 · 숫자 아님 · 예전 모양은 그대로(브라우저가 하던 대로)", () => {
  for (const [type, saved] of [
    ["navigate", { A: 1366 }],
    [undefined, { A: 1366 }],
    ["reload", undefined],
    ["reload", { A: 0 }],
    ["reload", { A: "abc" }],
    ["reload", "1366"],
    ["reload", "{not json"],
  ] as const) {
    const page = run(type, "A", saved, 225);
    assert.equal(page.restoration, "auto", `${type} ${JSON.stringify(saved)}`);
    assert.equal(page.spot, undefined);
    assert.equal(page.y, 225);
  }
});

test("남긴 글이 배열이면 남긴 자리가 없는 것으로(항목 키 '0'도, codex #2383 P3)", () => {
  const page = run("reload", "0", [1366], 225);
  assert.equal(page.restoration, "auto");
  assert.equal(page.spot, undefined);
  assert.equal(page.y, 225);
});

test("저장소를 쓸 수 없어도 오류 없이 그대로", () => {
  const page = {
    get sessionStorage(): never {
      throw new Error("denied");
    },
    performance: { getEntriesByType: () => [{ type: "reload" }] },
    history: { scrollRestoration: "auto" },
    window: {} as { __hwScroll?: number },
    scrollY: 0,
    scrollTo: () => {},
  };
  assert.doesNotThrow(() => vm.runInNewContext(SCROLL_SCRIPT, page));
  assert.equal(page.history.scrollRestoration, "auto");
  assert.equal(page.window.__hwScroll, undefined);
});

/** A browser page for the page-side helpers, on this history entry. */
function browser(entry: string | null) {
  const store = new Map<string, string>();
  const g = globalThis as Record<string, unknown>;
  const before = { window: g.window, history: g.history, sessionStorage: g.sessionStorage };
  const window = { __hwScroll: undefined as number | undefined, scrollY: 0, navigation: entry === null ? undefined : { currentEntry: { key: entry } } };
  g.window = window;
  g.history = { scrollRestoration: "auto" };
  g.sessionStorage = {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
  };
  return {
    window,
    history: g.history as { scrollRestoration: string },
    saved: () => JSON.parse(store.get(SCROLL_KEY) ?? "null"),
    restore: () => Object.assign(g, before),
  };
}
const tick = () => new Promise((resolve) => setTimeout(resolve, 5));

test("떠날 때 이 기록 항목의 자리를 남기고, 최근 10개만 둔다", () => {
  const page = browser("A");
  try {
    page.window.scrollY = 1366.4;
    saveScroll();
    assert.deepEqual(page.saved(), { A: 1366 });
    for (let i = 0; i < 12; i++) {
      page.window.navigation = { currentEntry: { key: `E${i}` } };
      saveScroll();
    }
    const kept = Object.keys(page.saved());
    assert.equal(kept.length, 10);
    assert.equal(kept.at(-1), "E11");
    assert.ok(!kept.includes("A"));
  } finally {
    page.restore();
  }
});

test("남긴 글이 깨져 있어도 새로 남긴다", () => {
  const page = browser("A");
  try {
    sessionStorage.setItem(SCROLL_KEY, "{not json");
    page.window.scrollY = 500;
    saveScroll();
    assert.deepEqual(page.saved(), { A: 500 });
  } finally {
    page.restore();
  }
});

test("남긴 글이 배열이어도 새로 남긴다(codex #2383 P3)", () => {
  const page = browser("A");
  try {
    sessionStorage.setItem(SCROLL_KEY, "[1366]");
    page.window.scrollY = 500;
    saveScroll();
    assert.deepEqual(page.saved(), { A: 500 });
  } finally {
    page.restore();
  }
});

test("Navigation API가 없으면 'reload' 자리로 남긴다", () => {
  const page = browser(null);
  try {
    page.window.scrollY = 800;
    saveScroll();
    assert.deepEqual(page.saved(), { reload: 800 });
  } finally {
    page.restore();
  }
});

test("불러오기 화면이 쓰지 않은 자리를 두고 떠나면 되살리기를 브라우저에 돌려준다(codex #2383 P2)", async () => {
  const page = browser("A");
  try {
    page.window.__hwScroll = 1366;
    page.history.scrollRestoration = "manual";
    releaseScroll();
    await tick();
    assert.equal(page.history.scrollRestoration, "auto");
    assert.equal(page.window.__hwScroll, undefined);
  } finally {
    page.restore();
  }
});

test("불러오기 화면이 떠난 뒤 같은 틱에 페이지가 자리를 가져가면 그대로 둔다(화면 → 페이지 교체, 다시 붙임)", async () => {
  const page = browser("A");
  try {
    page.window.__hwScroll = 1366;
    page.history.scrollRestoration = "manual";
    releaseScroll();
    assert.equal(claimScroll(), 1366);
    await tick();
    assert.equal(page.history.scrollRestoration, "manual");
    assert.equal(page.window.__hwScroll, 1366);
    doneScroll();
    assert.equal(page.history.scrollRestoration, "auto");
    assert.equal(page.window.__hwScroll, undefined);
  } finally {
    page.restore();
  }
});

test("개발 모드에서 불러오기 화면이 붙었다 떨어졌다 다시 붙어도 자리는 그대로(StrictMode, codex #2383 P3)", async () => {
  const page = browser("A");
  try {
    page.window.__hwScroll = 1366;
    page.history.scrollRestoration = "manual";
    holdScroll();
    releaseScroll();
    holdScroll();
    await tick();
    assert.equal(page.history.scrollRestoration, "manual");
    assert.equal(heldScroll(), 1366);
    releaseScroll();
    assert.equal(claimScroll(), 1366);
    await tick();
    assert.equal(heldScroll(), 1366);
    doneScroll();
    assert.equal(heldScroll(), undefined);
  } finally {
    page.restore();
  }
});
