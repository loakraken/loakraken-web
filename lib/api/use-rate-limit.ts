// Client hook for the shared 429 notice (lib/api/rate-limit.ts).
import { useEffect, useState } from "react";
import { failureOf, isRateLimitCode, secondsUntil } from "./rate-limit";

/**
 * For a query error: whether it is a 429 (or another "come back later" code
 * the caller names, e.g. MARKET_SEARCH_BUSY) and the seconds left, ticking
 * every second while positive.
 */
export function useRateLimit(error: unknown, also: readonly string[] = []) {
  const failure = failureOf(error);
  const limited = isRateLimitCode(failure?.code) || (!!failure && also.includes(failure.code));
  const retryAt = limited ? failure?.retryAt : undefined;
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!retryAt) return;
    // Re-read the clock right away (a new error) and then each second until due.
    const tick = () => {
      const current = Date.now();
      setNow(current);
      if (current >= retryAt) clearInterval(timer);
    };
    const first = setTimeout(tick, 0);
    const timer = setInterval(tick, 1000);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [retryAt]);
  // The failure itself, for its words (rateLimitCopy: this visitor's share or the site-wide limit).
  return { limited, seconds: secondsUntil(retryAt, now), failure: limited ? failure : null };
}
