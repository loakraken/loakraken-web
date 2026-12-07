import assert from "node:assert/strict";
import test from "node:test";
import { QueryClient, QueryObserver } from "@tanstack/query-core";
import { handedOnce, handedOr, handedQueryFn, takeFor } from "../lib/character/handed";
import type { CardCollectionEnvelope } from "../lib/character/card-collection";

const envelope = { data: { characterName: "가" } } as unknown as CardCollectionEnvelope;
const FRESH = 5 * 60_000;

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
  assert.equal(await handedOr(take("cards", FRESH), fetchOwn), envelope);
  assert.equal(calls.n, 0);
});

test("서버 요청이 실패했거나 1초를 넘겨 null이면 패널이 한 번 묻는다", async () => {
  const { calls, fetchOwn } = own();
  const take = handedOnce({ cards: Promise.resolve(null) });
  assert.equal((await handedOr(take("cards", FRESH), fetchOwn)).data.characterName, "own");
  assert.equal(calls.n, 1);
});

test("넘겨받은 약속이 거부되어도 패널이 묻는다", async () => {
  const { calls, fetchOwn } = own();
  const take = handedOnce({ cards: Promise.reject(new Error("gone")) });
  await handedOr(take("cards", FRESH), fetchOwn);
  assert.equal(calls.n, 1);
});

test("넘겨받은 답은 한 번만 쓴다(다시 부를 때는 네트워크)", async () => {
  const { calls, fetchOwn } = own();
  const take = handedOnce({ cards: Promise.resolve(envelope) });
  assert.equal(await handedOr(take("cards", FRESH), fetchOwn), envelope);
  assert.equal(take("cards", FRESH), undefined);
  await handedOr(take("cards", FRESH), fetchOwn);
  assert.equal(calls.n, 1);
});

test("로드에서 그 질의의 신선한 시간이 지나면 넘겨받은 답은 버린다", () => {
  let now = 1_000;
  const take = handedOnce({ siblings: Promise.resolve(null), cards: Promise.resolve(envelope) }, () => now);
  now += 60_001;
  assert.equal(take("siblings", 60_000), undefined);
  // Dropped, not kept for later.
  assert.equal(take("siblings", Infinity), undefined);
  assert.ok(take("cards", FRESH));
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
  assert.equal(await handedOr(take("cards", FRESH), fetchOwn), envelope);
  assert.equal(calls.n, 0);
});

test("넘겨받은 것이 없으면 바로 묻는다", async () => {
  const { calls, fetchOwn } = own();
  await handedOr(handedOnce()("siblings", FRESH) as Promise<CardCollectionEnvelope | null> | undefined, fetchOwn);
  assert.equal(calls.n, 1);
});

test("같은 로드(같은 handed)에서는 같은 take를 지켜 한 번만 쓴다", () => {
  const handed = { cards: Promise.resolve(envelope) };
  const held = takeFor(undefined, handed);
  assert.equal(takeFor(held, handed), held);
  assert.ok(held.take("cards", FRESH));
  assert.equal(takeFor(held, handed).take("cards", FRESH), undefined);
});

test("같은 이름으로 다시 온 로드(새 handed)는 새 답을 이어받는다(#2472 리뷰)", async () => {
  const { calls, fetchOwn } = own();
  const first = takeFor(undefined, { siblings: Promise.resolve(null), cards: Promise.resolve(null) });
  first.take("cards", FRESH);
  const later = { data: { characterName: "나중" } } as unknown as CardCollectionEnvelope;
  const second = takeFor(first, { cards: Promise.resolve(later) });
  assert.notEqual(second, first);
  assert.equal(await handedOr(second.take("cards", FRESH), fetchOwn), later);
  // The first load's untaken part is not carried over to the second.
  assert.equal(second.take("siblings", FRESH), undefined);
  assert.equal(calls.n, 0);
});

// The panels' queryFn on a real query client: which fetch the server's answer may answer.
const KEY = ["card-collection", "가"];

test("질의의 첫 읽기(데이터 없음)는 서버의 답을 이어받는다", async () => {
  const { calls, fetchOwn } = own();
  const client = new QueryClient();
  const take = handedOnce({ cards: Promise.resolve(envelope) });
  const data = await client.fetchQuery({ queryKey: KEY, queryFn: handedQueryFn(take, "cards", FRESH, fetchOwn), staleTime: FRESH });
  assert.equal(data, envelope);
  assert.equal(calls.n, 0);
});

test("앞서 본 데이터가 신선해 읽지 않았으면, 새로고침(invalidate) 뒤 다시 읽기는 네트워크로 묻는다(#2472 리뷰 P2)", async () => {
  const { calls, fetchOwn } = own();
  const client = new QueryClient();
  // An earlier visit within staleTime: the record is in the cache and still fresh, so mounting fetches nothing.
  const earlier = { data: { characterName: "앞서" } } as unknown as CardCollectionEnvelope;
  client.setQueryData(KEY, earlier);
  const take = handedOnce({ cards: Promise.resolve(envelope) });
  const observer = new QueryObserver(client, { queryKey: KEY, queryFn: handedQueryFn(take, "cards", FRESH, fetchOwn), staleTime: FRESH });
  const stop = observer.subscribe(() => {});
  assert.equal(calls.n, 0, "신선한 캐시: 마운트에서 읽지 않음");
  // The record refresh's onSuccess (card-refresh.tsx): the refetch must not take the page-load answer.
  await client.invalidateQueries({ queryKey: KEY });
  assert.equal(calls.n, 1, "새로고침 뒤 브라우저가 한 번 묻는다");
  assert.equal((client.getQueryData(KEY) as CardCollectionEnvelope).data.characterName, "own");
  // And the handed part is gone: no later fetch can take it.
  assert.equal(take("cards", FRESH), undefined);
  stop();
});

test("서버의 답을 기다리는 동안 질의가 취소 신호를 읽지 않는다(#2472 리뷰 P3)", async () => {
  const client = new QueryClient();
  let read = false;
  const take = handedOnce({ cards: Promise.resolve(envelope) });
  const fn = handedQueryFn(take, "cards", FRESH, async () => envelope);
  const ctx = {
    client,
    queryKey: KEY,
    meta: undefined,
    get signal() {
      read = true;
      return new AbortController().signal;
    },
  };
  assert.equal(await fn(ctx), envelope);
  assert.equal(read, false);
});
