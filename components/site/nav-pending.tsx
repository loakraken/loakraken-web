"use client";

import { usePathname } from "next/navigation";
import { useEffect, useSyncExternalStore } from "react";
import { fetchTabCode, tabOfAddress } from "@/components/character/tab-code";
import styles from "./nav-pending.module.css";

// An in-app move to a character page answers the click at once: a bar fixed at the top (it moves nothing), from the
// click until the new page or its loading screen is in. Before it, a click showed nothing for ~0.3-0.5 s at 360 / 4x
// CPU (the router fetches the page before it draws its loading screen), and a search for a cached character showed
// nothing at all until the page.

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

/** The same page as now: pushing it changes nothing on screen, so there is no move to wait for. */
const isHere = (href: string) => new URL(href, window.location.href).pathname === window.location.pathname;

/**
 * A move to a character page started from code (a search that pushes the route); none to the page already open.
 * The tab it opens starts its code now, alongside the page's own fetch (tab-code.ts): reached on the client, the page
 * would otherwise ask for it only once it is up.
 */
export function startNavPending(href: string) {
  if (isHere(href)) return;
  set(true);
  fetchTabCode(tabOfAddress(new URL(href, window.location.href)));
}

/** A plain left click on a same-site link to another character page (not a new tab or window): its address, or null. */
function characterMove(event: MouseEvent) {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return null;
  const link = (event.target as Element | null)?.closest?.("a[href]");
  if (!(link instanceof HTMLAnchorElement) || (link.target && link.target !== "_self") || link.hasAttribute("download")) return null;
  const url = new URL(link.href, window.location.href);
  return url.origin === window.location.origin && url.pathname.startsWith("/character/") && url.pathname !== window.location.pathname ? url : null;
}

/**
 * The longest the bar stays on its own: a move that never completes (offline, a failed fetch) never leaves it on.
 * It is also the backstop for a character link something else intercepts (a handler that calls preventDefault and
 * does not move): that cannot be told apart from outside, since Next's own Link also prevents the browser's move and
 * navigates later, in a transition, with no public "started" signal. None exists today (12-02); code that adds one
 * should end the bar itself.
 */
const GIVE_UP_MS = 10_000;

export function NavPending() {
  const pathname = usePathname();
  const on = useSyncExternalStore(subscribe, () => pending, () => false);
  // The new page (or its loading screen) is in: the bar goes.
  useEffect(() => set(false), [pathname]);
  useEffect(() => {
    // Capturing, before the link's own handler (a Next link prevents the browser's move and makes its own).
    const onClick = (event: MouseEvent) => {
      const url = characterMove(event);
      if (!url) return;
      set(true);
      fetchTabCode(tabOfAddress(url));
    };
    // Back / forward (it may land on the same page the move started from) and leaving the page end it too.
    const off = () => set(false);
    document.addEventListener("click", onClick, true);
    window.addEventListener("popstate", off);
    window.addEventListener("pagehide", off);
    return () => {
      document.removeEventListener("click", onClick, true);
      window.removeEventListener("popstate", off);
      window.removeEventListener("pagehide", off);
    };
  }, []);
  useEffect(() => {
    if (!on) return;
    const id = window.setTimeout(() => set(false), GIVE_UP_MS);
    return () => window.clearTimeout(id);
  }, [on]);
  return <div className={styles.bar} data-nav-pending="" data-pending={on || undefined} aria-hidden="true" />;
}
