// #2543: the item sheet's history entry (components/ui/item-sheet-store.ts). An entry left under another page (the
// sheet was open when the router moved) is passed over in the direction the user came from: Back on to the page below,
// Forward on to the page above. Here in a small history of our own: the router's popstate listener runs first and, when
// the path changes, the host's path effect closes the sheet and notes the address (item-sheet-host.tsx).
import assert from "node:assert/strict";
import test from "node:test";
import { closeSheet, openSheet, sheetPathSeen } from "../components/ui/item-sheet-store";

type Entry = { url: string; state: unknown };
const entries: Entry[] = [
  { url: "/start", state: null },
  { url: "/a", state: null },
];
let index = 1;
/** Coarsened time: a host note and the popstate it follows can read the same value. */
let clock = 1000;
const moves: number[] = [];
const listeners: ((event: { timeStamp: number }) => void)[] = [];
const at = () => new URL(entries[index].url, "https://site.test");
const history = {
  get state() {
    return entries[index].state;
  },
  get length() {
    return entries.length;
  },
  pushState(state: unknown, _: string, url: string) {
    entries.splice(index + 1, entries.length, { url: String(url), state });
    index += 1;
  },
  replaceState(state: unknown, _: string, url: string) {
    entries[index] = { url: String(url), state };
  },
  // A step comes a task or more later, as in a browser.
  back: () => moves.push(-1),
  forward: () => moves.push(1),
};
Object.assign(globalThis, {
  window: {
    history,
    location: {
      get pathname() {
        return at().pathname;
      },
      get search() {
        return at().search;
      },
      get href() {
        return at().href;
      },
    },
    addEventListener: (type: string, listener: (event: { timeStamp: number }) => void) => {
      if (type === "popstate") listeners.push(listener);
    },
  },
});
Object.defineProperty(globalThis, "performance", { value: { now: () => clock }, configurable: true });

let routerPath = at().pathname;
/** The host's path effect: the router drew a page with another path. */
const pathEffect = () => {
  routerPath = at().pathname;
  closeSheet();
  sheetPathSeen();
};
// The router's listener, added before the store's.
listeners.push(() => {
  if (at().pathname !== routerPath) pathEffect();
});
/** Delivers the queued steps (and the ones they queue), each popstate in the same tick as its host note. */
const settle = () => {
  for (let step = moves.shift(); step !== undefined; step = moves.shift()) {
    index += step;
    clock += 5;
    for (const listener of [...listeners]) listener({ timeStamp: clock });
  }
};
const routerPush = (url: string) => {
  history.pushState(null, "", url);
  clock += 50;
  pathEffect();
};
const routerReplace = (url: string) => {
  history.replaceState(null, "", url);
  clock += 50;
  pathEffect();
};
const url = () => entries[index].url;
const open = (id: string) => openSheet({ id, trigger: null });

sheetPathSeen();

test("쿼리만 다른 같은 경로의 페이지에서 뒤로 가면 남은 항목을 아래로 건넘(앞으로 가면 위로)", () => {
  open("a");
  assert.equal(index, 2, "시트의 기록 항목");
  routerPush("/b");
  routerReplace("/a?x=1");
  history.back();
  settle();
  assert.equal(index, 1, `뒤로 가기 한 번에 시트를 연 페이지(지금 ${url()})`);
  history.forward();
  settle();
  assert.equal(url(), "/a?x=1", "앞으로 가기 한 번에 옮겨 간 페이지");
  history.back();
  settle();
  assert.equal(index, 1, "다시 뒤로 가기 한 번에 시트를 연 페이지");
});

test("라우터가 popstate와 같은 시각에 주소를 적어도 남은 항목을 온 방향으로 건넘", () => {
  // From wherever the first test left the history: the page the sheet opens on.
  const home = index;
  open("b");
  routerPush("/b");
  history.back();
  settle();
  assert.equal(index, home, `뒤로 가기 한 번에 시트를 연 페이지(지금 ${url()})`);
  history.forward();
  settle();
  assert.equal(url(), "/b", "앞으로 가기 한 번에 옮겨 간 페이지");
});
