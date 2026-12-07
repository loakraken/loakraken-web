import assert from "node:assert/strict";
import test from "node:test";
import { handedOnce, handedOr, takeFor } from "../lib/character/handed";
import type { CardCollectionEnvelope } from "../lib/character/card-collection";

const envelope = { data: { characterName: "가" } } as unknown as CardCollectionEnvelope;

/** A fetch that counts its calls. */
function own() {
  const calls = { n: 0 };
  const fetchOwn = async () => {
    calls.n++;
    return { data: { characterName: "own" } } as unknown as CardCollectionEnvelope;
  };
  return { calls, fetchOwn };
}

test("넘겨받은 답이 오면 패널은 스스로 묻지 않는다", async () => {
  const { calls, fetchOwn } = own();
  const take = handedOnce({ cards: Promise.resolve(envelope) });
  assert.equal(await handedOr(take("cards"), fetchOwn), envelope);
  assert.equal(calls.n, 0);
});

test("서버 요청이 실패했거나 1초를 넘겨 null이면 패널이 한 번 묻는다", async () => {
  const { calls, fetchOwn } = own();
  const take = handedOnce({ cards: Promise.resolve(null) });
  assert.equal((await handedOr(take("cards"), fetchOwn)).data.characterName, "own");
  assert.equal(calls.n, 1);
});

test("넘겨받은 약속이 거부되어도 패널이 묻는다", async () => {
  const { calls, fetchOwn } = own();
  const take = handedOnce({ cards: Promise.reject(new Error("gone")) });
  await handedOr(take("cards"), fetchOwn);
  assert.equal(calls.n, 1);
});

test("넘겨받은 답은 한 번만 쓴다(다시 부를 때는 네트워크)", async () => {
  const { calls, fetchOwn } = own();
  const take = handedOnce({ cards: Promise.resolve(envelope) });
  assert.equal(await handedOr(take("cards"), fetchOwn), envelope);
  assert.equal(take("cards"), undefined);
  await handedOr(take("cards"), fetchOwn);
  assert.equal(calls.n, 1);
});

/** The shape a handed part has in the browser: React's thenable, a Promise by prototype whose `then` returns nothing. */
function reactThenable<T>(value: T): Promise<T> {
  const thenable = Object.create(Promise.prototype);
  thenable.then = (resolve?: ((value: T) => unknown) | null) => {
    setTimeout(() => resolve?.(value), 0);
    return undefined;
  };
  return thenable as Promise<T>;
}

test("브라우저의 React 약속 모양(then이 아무것도 돌려주지 않음)도 이어받는다", async () => {
  const { calls, fetchOwn } = own();
  const take = handedOnce({ cards: reactThenable(envelope) });
  assert.equal(await handedOr(take("cards"), fetchOwn), envelope);
  assert.equal(calls.n, 0);
});

test("같은 로드(같은 handed)에서는 같은 take를 지켜 한 번만 쓴다", () => {
  const handed = { cards: Promise.resolve(envelope) };
  const held = takeFor(undefined, handed);
  assert.equal(takeFor(held, handed), held);
  assert.ok(held.take("cards"));
  assert.equal(takeFor(held, handed).take("cards"), undefined);
});

test("같은 이름으로 다시 온 로드(새 handed)는 새 답을 이어받는다(#2472 리뷰)", async () => {
  const { calls, fetchOwn } = own();
  const first = takeFor(undefined, { siblings: Promise.resolve(null), cards: Promise.resolve(null) });
  first.take("cards");
  const later = { data: { characterName: "나중" } } as unknown as CardCollectionEnvelope;
  const second = takeFor(first, { cards: Promise.resolve(later) });
  assert.notEqual(second, first);
  assert.equal(await handedOr(second.take("cards"), fetchOwn), later);
  // The first load's untaken part is not carried over to the second.
  assert.equal(second.take("siblings"), undefined);
  assert.equal(calls.n, 0);
});

test("넘겨받은 것이 없으면 바로 묻는다", async () => {
  const { calls, fetchOwn } = own();
  await handedOr(handedOnce()("siblings") as Promise<CardCollectionEnvelope | null> | undefined, fetchOwn);
  assert.equal(calls.n, 1);
});
