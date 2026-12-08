"use client";

import { useEffect, useRef } from "react";

/**
 * A typed value's apply, 300 ms after the last keystroke, that never overwrites a move the user started (#2564).
 * The apply is a router.replace, and in the app router the latest move wins: one fired while another move is on
 * its way (a board tab, a header link, the search) cancels that move. So the wait ends before any move can start:
 * - `flush` on the field's blur: a click or tap anywhere else takes the focus first, so the value applies, and the
 *   move that click starts comes after it and wins. Tab, Escape to the search and the like are the same.
 * - `cancel` where the move starts in code, without a blur: a board tab (onLeave), Back or Forward (popstate), the
 *   view going away (unmount). The value is dropped there, as the move replaces the board anyway.
 */
export function usePendingApply(wait = 300) {
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const pending = useRef<(() => void) | null>(null);
  const cancel = () => {
    clearTimeout(timer.current);
    pending.current = null;
  };
  const flush = () => {
    const run = pending.current;
    cancel();
    run?.();
  };
  const schedule = (run: () => void) => {
    cancel();
    pending.current = run;
    timer.current = setTimeout(flush, wait);
  };
  useEffect(() => {
    // Not stale: cancel reads only refs.
    const stop = () => {
      clearTimeout(timer.current);
      pending.current = null;
    };
    window.addEventListener("popstate", stop);
    return () => {
      window.removeEventListener("popstate", stop);
      stop();
    };
  }, []);
  return { schedule, flush, cancel };
}
