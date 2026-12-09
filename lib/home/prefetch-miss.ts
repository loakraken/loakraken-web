import type { BackendResult } from "@/lib/api/backend";

/**
 * One structured log line when the home page's server render could not take a popular list in time (#2584). The card
 * then goes out waiting and the browser fetches it (#2581's placeholder rows), so this line is the only trace of how
 * often that happens: counted per list and reason after a release, never changed or removed.
 *
 * The line holds the list, the reason and the time spent, nothing else: no names, no query, nothing of the visitor
 * (not even the request id), and a list that arrived writes nothing.
 */
export type PrefetchList = "popular" | "popular-guilds";
export type PrefetchMiss = {
  event: "home_prefetch_miss";
  list: PrefetchList;
  reason: "timeout" | "error";
  ms: number;
};

/**
 * The line for one list's answer, or null when it arrived. A timeout is the page's own deadline running out (the
 * backend maps that abort to a plain error code, so the deadline is read here) or the request's own timeout.
 */
export function prefetchMiss(
  list: PrefetchList,
  result: BackendResult<unknown>,
  ms: number,
  deadlineAborted: boolean,
): PrefetchMiss | null {
  if (result.ok) return null;
  const timeout = deadlineAborted || result.error.code === "LOST_ARK_API_TIMEOUT";
  return { event: "home_prefetch_miss", list, reason: timeout ? "timeout" : "error", ms: Math.max(0, Math.round(ms)) };
}

/** Times one list's prefetch and writes its miss line; the answer passes through unchanged. */
export async function watchPrefetch<T extends BackendResult<unknown>>(
  list: PrefetchList,
  request: Promise<T>,
  deadline: AbortSignal,
  write: (line: string) => void = (line) => console.warn(line),
  now: () => number = () => performance.now(),
): Promise<T> {
  const start = now();
  const result = await request;
  const miss = prefetchMiss(list, result, now() - start, deadline.aborted);
  if (miss) write(JSON.stringify(miss));
  return result;
}
