"use client";

import { useEffect, useLayoutEffect } from "react";
import { markLateWoken, replayLateClicks } from "@/lib/early-clicks";

/**
 * Put inside the part marked `data-lk-late` (a part that streamed in after the first HTML and wakes on its own, after
 * the page; #2576): when that part wakes, the presses made inside it while it was asleep are pressed again, once.
 * Draws nothing.
 */
export function WokeReplay() {
  useLayoutEffect(() => markLateWoken(), []);
  useEffect(() => replayLateClicks(), []);
  return null;
}
