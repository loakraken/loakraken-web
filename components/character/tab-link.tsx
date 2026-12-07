"use client";

import type { ComponentProps } from "react";
import Link from "next/link";
import type { TabId } from "./tabs";

/** The address of a tab on this character's page: only ?tab= (전투 none), as the tab links always had. */
export const tabHref = (tab: TabId) => (tab === "combat" ? "?" : `?tab=${tab}`);

/**
 * Moves to another tab in the address with a plain replaceState (null state), which Next syncs into useSearchParams
 * with no server render (web #2498): a tab switch used to render the page on the server again, and that render's
 * 150 ms backend wait could take the other way than the page's first one (the loading-screen path), whose tree
 * differs, so React built the whole character view anew (the tabs already shown forgotten, a chart drawn again).
 * It also asked the backend for the character again on every switch. The browser's address decides whether there
 * is anything to do (Next keeps useSearchParams on the router's URL, which can lag a quick second click).
 */
export function switchTab(tab: TabId) {
  const next = `${window.location.pathname}${tab === "combat" ? "" : `?tab=${tab}`}`;
  if (next !== `${window.location.pathname}${window.location.search}${window.location.hash}`) window.history.replaceState(null, "", next);
}

/**
 * A link to a tab: a plain left click switches in place (switchTab); a click with a modifier, a middle click and a
 * page without JS keep the link (a new tab, a copied link). `replace` as before, for those that go through Next.
 */
export function TabLink({ tab, onClick, ...props }: Omit<ComponentProps<typeof Link>, "href" | "replace"> & { tab: TabId }) {
  return (
    <Link
      {...props}
      href={tabHref(tab)}
      replace
      onClick={(event) => {
        onClick?.(event);
        if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        switchTab(tab);
      }}
    />
  );
}
