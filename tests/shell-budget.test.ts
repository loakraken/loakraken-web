import assert from "node:assert/strict";
import test from "node:test";
import { CHARACTER_SHELL_BUDGET_MS, within } from "../lib/character/shell-budget";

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