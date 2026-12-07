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

export type Take = <K extends keyof HandedParts>(key: K) => HandedParts[K];

/** Each part is taken once: a later fetch of the same query (stale, a refresh) asks the network. */
export function handedOnce(parts: HandedParts = {}): Take {
  const left: HandedParts = { ...parts };
  return (key) => {
    const part = left[key];
    delete left[key];
    return part;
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
