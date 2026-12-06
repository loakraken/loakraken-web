/**
 * How long the character page's server waits for the character before it sends the loading screen instead (#2437).
 * A warm answer (backend stub sweep 12-06: p50 7-8 ms, p95 under 23 ms; a first answer without an official call
 * 43-67 ms) lands inside it and goes out in the first HTML: no loading screen, and no 300 ms hold React puts on
 * swapping a painted loading screen for its content. A first read that needs the official server runs past it and
 * shows the loading screen as before, at most this much later.
 */
export const CHARACTER_SHELL_BUDGET_MS = 150;

/**
 * `{ value }` when `promise` settles within `ms`, else `undefined`; the promise keeps running, to be awaited again.
 * A rejection within `ms` rejects here too (the page fails as it did when it awaited the promise itself).
 */
export async function within<T>(promise: Promise<T>, ms: number): Promise<{ value: T } | undefined> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<undefined>((resolve) => {
    timer = setTimeout(resolve, ms, undefined);
  });
  try {
    return await Promise.race([promise.then((value) => ({ value })), late]);
  } finally {
    clearTimeout(timer);
  }
}
