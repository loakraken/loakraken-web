import assert from "node:assert/strict";
import test from "node:test";
import vm from "node:vm";
import { earlyClickScript, markCommitted, replayEarlyClicks, type EarlyClickWindow } from "../lib/early-clicks";

/** A button as the recorder sees it: closest() finds itself, click() counts. */
function fakeButton(name: string, { noReplay = false, disabled = false } = {}) {
  const button = {
    name,
    clicks: 0,
    disabled,
    isConnected: true,
    getAttribute: () => null,
    closest: (selector: string) => (selector.includes("button") && !noReplay ? button : null),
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
    removeEventListener: () => (listener = null),
  };
  const w: EarlyClickWindow & Record<string, unknown> = {};
  vm.runInNewContext(earlyClickScript, { window: w, document });
  const press = (button: ReturnType<typeof fakeButton>) => {
    const event = { target: button };
    listener?.(event);
    return event as unknown as Event;
  };
  return { w, press, listening: () => listener !== null };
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

test("after the commit a press is React's own: not remembered, the listener goes", async () => {
  const { w, press, listening } = page();
  markCommitted(w);
  const star = fakeButton("즐겨찾기");
  press(star);
  assert.equal(listening(), false);
  replayEarlyClicks(w);
  await settled();
  assert.equal(star.clicks, 0);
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
