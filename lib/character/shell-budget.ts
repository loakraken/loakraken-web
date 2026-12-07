/**
 * How long the character page's server waits for the character before it sends the loading screen instead (#2437).
 * A warm answer (backend stub sweep 12-06: p50 7-8 ms, p95 under 23 ms; a first answer without an official call
 * 43-67 ms) lands inside it and goes out in the first HTML: no loading screen, and no 300 ms hold React puts on
 * swapping a painted loading screen for its content. A first read that needs the official server runs past it and
 * shows the loading screen as before, at most this much later.
 */
export const CHARACTER_SHELL_BUDGET_MS = 150;

/** A wait that ends after `ms` (`done`), which `cancel` clears early so no timer is left behind. */
export function deadline(ms: number): { done: Promise<void>; cancel: () => void } {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const done = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, ms);
  });
  return { done, cancel: () => clearTimeout(timer) };
}

/**
 * `{ value }` when `promise` settles before `done`, else `undefined`; the promise keeps running, to be awaited again.
 * A rejection before `done` rejects here too (the page fails as it did when it awaited the promise itself).
 */
export function before<T>(promise: Promise<T>, done: Promise<unknown>): Promise<{ value: T } | undefined> {
  return Promise.race([promise.then((value) => ({ value })), done.then(() => undefined)]);
}

/** `before` a wait of `ms` of its own, its timer cleared on every path. */
export async function within<T>(promise: Promise<T>, ms: number): Promise<{ value: T } | undefined> {
  const wait = deadline(ms);
  try {
    return await before(promise, wait.done);
  } finally {
    wait.cancel();
  }
}
