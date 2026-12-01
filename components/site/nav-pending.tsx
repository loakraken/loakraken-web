"use client";

import { usePathname } from "next/navigation";
import { useEffect, useSyncExternalStore } from "react";
import styles from "./nav-pending.module.css";

// A character page has no route-level loading screen (it draws at once when its data is quick, and streams in behind
// its loading screen otherwise), so an in-app move to one would show nothing until the answer starts. This bar is the
// immediate answer to the click: fixed at the top (it moves nothing), from the click until the new page is in.

let pending = false;
const listeners = new Set<() => void>();
const set = (next: boolean) => {
  if (pending === next) return;
  pending = next;
  listeners.forEach((listener) => listener());
};
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/** A move to a character page started from code (a search that pushes the route). */
export function startNavPending() {
  set(true);
}

/** A plain left click on a same-site link to another character page (not a new tab or window). */
function movesToCharacter(event: MouseEvent) {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return false;
  const link = (event.target as Element | null)?.closest?.("a[href]");
  if (!(link instanceof HTMLAnchorElement) || (link.target && link.target !== "_self") || link.hasAttribute("download")) return false;
  const url = new URL(link.href, window.location.href);
  return url.origin === window.location.origin && url.pathname.startsWith("/character/") && url.pathname !== window.location.pathname;
}

export function NavPending() {
  const pathname = usePathname();
  const on = useSyncExternalStore(subscribe, () => pending, () => false);
  // The new page is in: the bar goes.
  useEffect(() => set(false), [pathname]);
  useEffect(() => {
    // Capturing, before the link's own handler (a Next link prevents the browser's move and makes its own).
    const onClick = (event: MouseEvent) => {
      if (movesToCharacter(event)) set(true);
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, []);
  // A move that never completes (offline, cancelled) does not leave the bar on.
  useEffect(() => {
    if (!on) return;
    const id = window.setTimeout(() => set(false), 15_000);
    return () => window.clearTimeout(id);
  }, [on]);
  return <div className={styles.bar} data-pending={on || undefined} aria-hidden="true" />;
}
