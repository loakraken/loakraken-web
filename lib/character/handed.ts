import type { QueryFunctionContext } from "@tanstack/react-query";
import type { CardCollectionEnvelope } from "./card-collection";
import type { SiblingsEnvelope } from "./validate";

/**
 * Parts the server asked for on this load but that were not in when the page went out (app/character/[characterName]/
 * page.tsx): their answers follow the page down the same response, so a panel takes them instead of asking the
 * backend a second time (one request per part per load; web #2455 review). Each settles to the envelope, or to null
 * when the server's request failed or passed its 1s cap: then the panel asks on its own, as before.
 */
export type HandedParts = {
  siblings?: Promise<SiblingsEnvelope | null>;
  cards?: Promise<CardCollectionEnvelope | null>;
};

/** A part's answer, as the panel's own fetch would give it. */
type Answer<K extends keyof HandedParts> = NonNullable<Awaited<NonNullable<HandedParts[K]>>>;

/** Takes a part once; undefined when it was taken, never handed, or the load is older than `maxAgeMs`. */
export type Take = <K extends keyof HandedParts>(key: K, maxAgeMs: number) => HandedParts[K];

/**
 * Each part is taken once, by whatever fetch of its query comes first (handedQueryFn decides whether it may answer
 * that fetch). Past `maxAgeMs` from this load (the query's own staleTime) a part is dropped instead: its answer would be
 * passed off as new.
 */
export function handedOnce(parts: HandedParts = {}, now: () => number = Date.now): Take {
  const left: HandedParts = { ...parts };
  const born = now();
  return (key, maxAgeMs) => {
    const part = left[key];
    delete left[key];
    return now() - born > maxAgeMs ? undefined : part;
  };
}

/** A load's handed parts and the take made for them. */
export type HeldTake = { handed: HandedParts | undefined; take: Take };

/**
 * The take for `handed`: the held one while `handed` is the same object (so each part is still taken once), a new one
 * when a later load hands its own. CharacterView is keyed by name, so a refresh or a same-name navigation keeps it
 * mounted with the new load's parts; without this a panel would take the first load's answer (web #2472 review).
 */
export function takeFor(held: HeldTake | undefined, handed: HandedParts | undefined): HeldTake {
  return held && held.handed === handed ? held : { handed, take: handedOnce(handed) };
}

/**
 * The server's answer when it handed one that came through, else a fetch of the panel's own. A handed part arrives as
 * React's own thenable, whose `then` registers callbacks but returns nothing (so `part.catch(...)` is undefined, and
 * `Promise.resolve(part)` hands back the same object): it is read through `then` with both callbacks.
 */
export async function handedOr<T>(part: PromiseLike<T | null> | undefined, fetchOwn: () => Promise<T>): Promise<T> {
  const got = part ? await new Promise<T | null>((resolve) => part.then(resolve, () => resolve(null))) : null;
  return got ?? fetchOwn();
}

/**
 * The queryFn of a panel whose part the server may hand. The part answers only the query's first fetch, while the
 * query has no data and within `maxAgeMs` (its staleTime) of the load. Any other fetch asks the network and drops the
 * part, so it can never answer later (web #2472 review P2): a refetch after the record refresh (invalidate) or after
 * going stale, or the first fetch of a query that was still fresh in the cache from an earlier visit. The signal is read
 * only for the network: waiting on the part is not cancelled by an unmount, which would cost a request (review P3).
 */
export function handedQueryFn<K extends keyof HandedParts>(
  take: Take,
  key: K,
  maxAgeMs: number,
  fetchOwn: (signal: AbortSignal) => Promise<Answer<K>>,
) {
  return (ctx: QueryFunctionContext): Promise<Answer<K>> => {
    const part = take(key, maxAgeMs) as PromiseLike<Answer<K> | null> | undefined;
    if (ctx.client.getQueryData(ctx.queryKey) !== undefined) return fetchOwn(ctx.signal);
    return handedOr(part, () => fetchOwn(ctx.signal));
  };
}
