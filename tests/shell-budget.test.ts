import assert from "node:assert/strict";
import test from "node:test";
import { before, CHARACTER_SHELL_BUDGET_MS, deadline, within } from "../lib/character/shell-budget";

/** Counts the timers set and cleared while `run` goes (the real ones still run). */
async function timers<T>(run: () => Promise<T>) {
  const set = globalThis.setTimeout;
  const clear = globalThis.clearTimeout;
  const live = new Set<unknown>();
  globalThis.setTimeout = ((fn: (...args: unknown[]) => void, ms?: number, ...args: unknown[]) => {
    const id = set(fn, ms, ...args);
    live.add(id);
    return id;
  }) as typeof setTimeout;
  globalThis.clearTimeout = ((id: Parameters<typeof clearTimeout>[0]) => {
    live.delete(id);
    clear(id);
  }) as typeof clearTimeout;
  try {
    return { value: await run(), live: live.size };
  } finally {
    globalThis.setTimeout = set;
    globalThis.clearTimeout = clear;
  }
}

// Review (#2447): the cleanup must be the timer actually cleared, not a test that would pass without it.
test("시간 안에 끝나면 대기 타이머를 지운다(지우지 않으면 하나가 남는다)", async () => {
  const quick = await timers(() => within(Promise.resolve("상세"), 60_000));
  assert.deepEqual(quick, { value: { value: "상세" }, live: 0 });
  const late = await timers(() => within(new Promise<string>((resolve) => setTimeout(resolve, 30, "늦음")), 5));
  assert.deepEqual(late, { value: undefined, live: 1 }, "the late answer's own timer is still running; the wait's is gone");
});

test("deadline: cancel하면 끝나지 않고, 두면 그 시간에 끝난다", async () => {
  const kept = deadline(5);
  const cancelled = deadline(5);
  cancelled.cancel();
  const which = await Promise.race([
    cancelled.done.then(() => "cancelled"),
    kept.done.then(() => new Promise((resolve) => setTimeout(resolve, 20, "kept"))),
  ]);
  assert.equal(which, "kept");
});

// PM 총괄 12-07: one wait shared by the character and the other parts.
test("before: 같은 대기를 나눠 쓰고, 이미 끝난 답은 0ms 대기에서도 잡는다", async () => {
  const wait = deadline(40);
  const quick = new Promise<string>((resolve) => setTimeout(resolve, 5, "캐릭터"));
  const mid = new Promise<string>((resolve) => setTimeout(resolve, 20, "카드"));
  const slow = new Promise<string>((resolve) => setTimeout(resolve, 200, "순위"));
  assert.deepEqual(await before(quick, wait.done), { value: "캐릭터" });
  // After the character, the others still get the rest of the same wait, not a new one.
  const [card, rank] = await Promise.all([before(mid, wait.done), before(slow, wait.done)]);
  wait.cancel();
  assert.deepEqual(card, { value: "카드" });
  assert.equal(rank, undefined);
  const now = deadline(0);
  assert.deepEqual(await before(Promise.resolve("이미"), now.done), { value: "이미" });
  now.cancel();
});

// #2437: the character page's server waits this long before it sends the loading screen instead.
test("셸 대기 시간은 이름 붙은 150ms다", () => {
  assert.equal(CHARACTER_SHELL_BUDGET_MS, 150);
});

test("시간 안에 끝난 답은 값으로 돌려준다", async () => {
  const answer = new Promise<string>((resolve) => setTimeout(resolve, 5, "상세"));
  assert.deepEqual(await within(answer, 100), { value: "상세" });
});

test("값이 undefined여도 끝난 답과 늦은 답을 가른다", async () => {
  assert.deepEqual(await within(Promise.resolve(undefined), 50), { value: undefined });
});

test("늦은 답은 undefined이고, 같은 약속은 계속 돌아 나중에 같은 값을 준다", async () => {
  let runs = 0;
  const answer = new Promise<string>((resolve) => {
    runs += 1;
    setTimeout(resolve, 80, "늦은 답");
  });
  assert.equal(await within(answer, 10), undefined);
  assert.equal(await answer, "늦은 답");
  assert.equal(runs, 1);
});

test("시간 안의 실패는 그대로 실패한다", async () => {
  const failed = Promise.reject(new Error("backend down"));
  await assert.rejects(within(failed, 100), /backend down/);
});

test("시간 밖의 실패는 기다린 쪽에서 실패한다", async () => {
  const failed = new Promise<never>((_, reject) => setTimeout(reject, 40, new Error("late failure")));
  assert.equal(await within(failed, 5), undefined);
  await assert.rejects(failed, /late failure/);
});

test("타이머를 남기지 않는다(시간 안에 끝나면 대기 타이머를 지운다)", async () => {
  const started = Date.now();
  await within(Promise.resolve(1), 60_000);
  assert.ok(Date.now() - started < 1_000);
});
