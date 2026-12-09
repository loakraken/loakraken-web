import assert from "node:assert/strict";
import test from "node:test";
import vm from "node:vm";
import {
  earlyClickScript,
  markCommitted,
  markLateWoken,
  replayEarlyClicks,
  replayLateClicks,
  type EarlyClickWindow,
} from "../lib/early-clicks";

/**
 * A button as the recorder sees it: closest() finds itself, and the late part around it when `late` (a part that
 * streamed in after the first HTML, marked data-lk-late; #2576); click() counts.
 */
function fakeButton(name: string, { noReplay = false, disabled = false, late = false } = {}) {
  const part = { late: true };
  const button = {
    name,
    clicks: 0,
    disabled,
    isConnected: true,
    getAttribute: () => null,
    closest: (selector: string) =>
      selector === "[data-lk-late]" ? (late ? part : null) : selector.includes("button") && !noReplay ? button : null,
    click() {
      button.clicks++;
    },
  };
  return button;
}

const settled = () => new Promise((done) => setImmediate(done));

/** The inline script run against a fake page: returns its window and a way to press. */
function page() {
  let listener: ((e: unknown) => void) | null = null;
  const document = {
    addEventListener: (_type: string, fn: (e: unknown) => void) => (listener = fn),
  };
  const w: EarlyClickWindow & Record<string, unknown> = {};
  vm.runInNewContext(earlyClickScript, { window: w, document });
  const press = (button: ReturnType<typeof fakeButton>) => {
    const event = { target: button };
    listener?.(event);
    return event as unknown as Event;
  };
  return { w, press };
}

test("a press before the commit is remembered and replayed once after it (#2571)", async () => {
  const { w, press } = page();
  const tab = fakeButton("칭호");
  press(tab);
  markCommitted(w);
  assert.equal(tab.clicks, 0);
  replayEarlyClicks(w);
  // Pressed once the round of effects is over (after the router's own), not inside the call.
  assert.equal(tab.clicks, 0);
  await settled();
  assert.equal(tab.clicks, 1);
  assert.equal(w.__lkHydrated, true);
  // Replay runs once: a second call has nothing left.
  replayEarlyClicks(w);
  await settled();
  assert.equal(tab.clicks, 1);
});

test("after the commit a press outside a late part is React's own: not remembered", async () => {
  const { w, press } = page();
  markCommitted(w);
  const star = fakeButton("즐겨찾기");
  press(star);
  assert.equal((w.__lkEarlyClicks ?? []).length, 0);
  replayEarlyClicks(w);
  await settled();
  assert.equal(star.clicks, 0);
});

test("a press inside a late part after the page woke is replayed once when that part wakes (#2576)", async () => {
  const { w, press } = page();
  markCommitted(w);
  replayEarlyClicks(w);
  const tab = fakeButton("칭호", { late: true });
  press(tab);
  await settled();
  assert.equal(tab.clicks, 0);
  markLateWoken(w);
  replayLateClicks(w);
  // After the part's round of effects, as for the page.
  assert.equal(tab.clicks, 0);
  await settled();
  assert.equal(tab.clicks, 1);
  replayLateClicks(w);
  await settled();
  assert.equal(tab.clicks, 1);
});

test("a press inside a late part before the page woke waits for that part, the others go with the page", async () => {
  const { w, press } = page();
  const header = fakeButton("메뉴");
  const tab = fakeButton("칭호", { late: true });
  press(header);
  press(tab);
  markCommitted(w);
  replayEarlyClicks(w);
  await settled();
  assert.deepEqual([header.clicks, tab.clicks], [1, 0]);
  markLateWoken(w);
  replayLateClicks(w);
  await settled();
  assert.deepEqual([header.clicks, tab.clicks], [1, 1]);
});

test("a press that makes the late part wake right then (React runs it) is not replayed; after it woke, nothing is remembered", async () => {
  const { w, press } = page();
  markCommitted(w);
  replayEarlyClicks(w);
  const before = fakeButton("앞서 누름", { late: true });
  const now = fakeButton("지금 누름", { late: true });
  press(before);
  const event = press(now);
  w.event = event;
  markLateWoken(w);
  replayLateClicks(w);
  w.event = undefined;
  await settled();
  assert.deepEqual([before.clicks, now.clicks], [1, 0]);
  const later = fakeButton("나중 누름", { late: true });
  press(later);
  assert.equal((w.__lkEarlyClicks ?? []).length, 0);
});

test("a press that makes React commit right then (React runs it) is not replayed", async () => {
  const { w, press } = page();
  const before = fakeButton("앞서 누름");
  const now = fakeButton("지금 누름");
  press(before);
  const event = press(now);
  // React finishes the page inside this press: window.event is that press during the commit and the root effect.
  w.event = event;
  markCommitted(w);
  replayEarlyClicks(w);
  w.event = undefined;
  await settled();
  assert.equal(now.clicks, 0);
  assert.equal(before.clicks, 1);
});

test("opt-out, disabled and gone buttons are not replayed; at most five", async () => {
  const { w, press } = page();
  const costly = fakeButton("새로고침", { noReplay: true });
  const off = fakeButton("꺼짐", { disabled: true });
  const gone = fakeButton("사라짐");
  press(costly);
  press(off);
  press(gone);
  gone.isConnected = false;
  const many = Array.from({ length: 6 }, (_, i) => fakeButton(`단추 ${i}`));
  for (const button of many) press(button);
  markCommitted(w);
  replayEarlyClicks(w);
  await settled();
  assert.deepEqual([costly.clicks, off.clicks, gone.clicks], [0, 0, 0]);
  // gone took one of the five places.
  assert.deepEqual(
    many.map((b) => b.clicks),
    [1, 1, 1, 1, 0, 0],
  );
});
