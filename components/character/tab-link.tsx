"use client";

import type { ComponentProps } from "react";
import Link from "next/link";
import type { TabId } from "./tabs";

/** Values the tab reads from the address besides ?tab= (the simulator's ?try=, web #2551). */
export type TabParams = Readonly<Record<string, string>>;

/** The query of a tab on this character's page: ?tab= (전투 none) and the tab's own values after it ("" for none). */
const tabQuery = (tab: TabId, params?: TabParams) => {
  const query = new URLSearchParams({ ...(tab === "combat" ? {} : { tab }), ...params }).toString();
  return query ? `?${query}` : "";
};

/** The address of a tab on this character's page: only ?tab= (전투 none), as the tab links always had, and the tab's
 *  own values. */
export const tabHref = (tab: TabId, params?: TabParams) => tabQuery(tab, params) || "?";

/**
 * Moves to another tab in the address with a plain replaceState (null state), which Next syncs into useSearchParams
 * with no server render (web #2498): a tab switch used to render the page on the server again, and that render's
 * 150 ms backend wait could take the other way than the page's first one (the loading-screen path), whose tree
 * differs, so React built the whole character view anew (the tabs already shown forgotten, a chart drawn again).
 * It also asked the backend for the character again on every switch. The browser's address decides whether there
 * is anything to do (Next keeps useSearchParams on the router's URL, which can lag a quick second click).
 * The spec-up '적용해 보기' links come this way too, with the change in ?try= (web #2551): as plain links they still
 * went through the server, and a late answer made the character view anew, so the move to the simulator no longer
 * started at the top (useTabTop's last tab was forgotten) and, at 320, the simulator's answer pushed the footer on
 * screen down.
 */
export function switchTab(tab: TabId, params?: TabParams) {
  const next = `${window.location.pathname}${tabQuery(tab, params)}`;
  if (next !== `${window.location.pathname}${window.location.search}${window.location.hash}`) window.history.replaceState(null, "", next);
}

/**
 * A link to a tab: a plain left click switches in place (switchTab); a click with a modifier, a middle click and a
 * page without JS keep the link (a new tab, a copied link). `replace` as before, for those that go through Next.
 */
export function TabLink({
  tab,
  params,
  onClick,
  ...props
}: Omit<ComponentProps<typeof Link>, "href" | "replace"> & { tab: TabId; params?: TabParams }) {
  return (
    <Link
      {...props}
      href={tabHref(tab, params)}
      replace
      onClick={(event) => {
        onClick?.(event);
        if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        switchTab(tab, params);
      }}
    />
  );
}
