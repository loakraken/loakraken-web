/**
 * Reloading 숙제 체크 while scrolled (web #2378). The roster lives in this browser only, so the server
 * sends a short loading shell; the browser restored the scroll on that shell, stopped at its end with the
 * footer in view, and the roster then pushed the footer off (0.18 at 320 · 390). Here the page keeps the
 * spot itself: saved when the page is left (pagehide), held back from the browser on the shell, and
 * scrolled to once the roster has been drawn at the top (nothing visible moves either time).
 */

/**
 * sessionStorage: where the page was scrolled when it was left, by history entry (the Navigation API's
 * entry key), so a spot only comes back to the entry it was taken on (codex #2383 P3-1). Without that API
 * the one spot is "reload": used on a reload only. The last few entries are kept.
 */
export const SCROLL_KEY = "loakraken-homework-scroll";
const KEEP = 10;
const RELOAD = "reload";

/**
 * The loading shell's inline script, run while the server HTML is read: on a reload or a back / forward
 * load with a spot saved for this entry, the browser stops restoring the scroll, and the spot waits on
 * window for the page (claimScroll). Chrome has often restored it on the shell already by then (the
 * shell's end, 225 at 320): back to the top, where the footer is below the fold while the roster grows.
 * The mode is this entry's own, and entries pushed from it copy it: when the user moves on (a push or a
 * back / forward, not Next's own replace), it is "auto" again first, so neither this entry nor the next
 * one is left without the browser's restore (codex #2383 P2). The spot goes with it: a page drawn after
 * the move does not scroll this entry's spot (codex #2383 P3). A saved text that is not ours (an array
 * too) counts as none.
 */
export const SCROLL_SCRIPT = `try{var k=${JSON.stringify(SCROLL_KEY)},s=JSON.parse(sessionStorage.getItem(k)||"{}"),n=performance.getEntriesByType("navigation")[0],t=n&&n.type,e=window.navigation&&navigation.currentEntry,i=e?e.key:t==="reload"?"${RELOAD}":"",y=0;if(!s||typeof s!=="object"||Array.isArray(s))s={};if(i&&i in s){y=+s[i];delete s[i];sessionStorage.setItem(k,JSON.stringify(s))}if(y>0&&(t==="reload"||t==="back_forward")){history.scrollRestoration="manual";window.__hwScroll=y;if(scrollY)scrollTo(0,0);if(e)navigation.addEventListener("navigate",function f(v){if(v.navigationType!=="replace"){history.scrollRestoration="auto";delete window.__hwScroll;navigation.removeEventListener("navigate",f)}})}}catch(x){}`;

type Spot = { __hwScroll?: number; navigation?: { currentEntry?: { key?: string } | null } };

// Whether the shell or the page holds this load's spot (holdScroll, claimScroll), so the other one
// leaving does not drop it.
let claimed = false;

/**
 * The loading shell holds the spot while it is shown. In development React mounts it, unmounts it and
 * mounts it again at once: the second mount keeps the spot the first unmount let go (codex #2383 P3).
 */
export function holdScroll() {
  claimed = true;
}

/** The page takes the spot the shell left for this load, if any. */
export function claimScroll() {
  claimed = true;
  return (window as Spot).__hwScroll;
}

/** The spot still waiting for this page: gone once the user moved on (a push or a back / forward). */
export function heldScroll() {
  return (window as Spot).__hwScroll;
}

/** Done with the spot: the browser restores the scroll again for this entry and every one after it. */
export function doneScroll() {
  claimed = false;
  delete (window as Spot).__hwScroll;
  try {
    history.scrollRestoration = "auto";
  } catch {
    // Not settable in this browser: it was never changed either.
  }
}

/**
 * The shell or the page is going away with the spot unused (the user left inside the site while the code
 * loaded, the code failed, the page unmounted before its frame: codex #2383 P2). Entries pushed after
 * this one copy its restore mode, so it must not stay "manual". Checked a tick later: when the page
 * replaces the shell, the shell's cleanup runs before the page's mount effect claims the spot.
 */
export function releaseScroll() {
  claimed = false;
  setTimeout(() => {
    if (!claimed) doneScroll();
  }, 0);
}

/** Keeps where the page is scrolled, for the next load of this history entry. */
export function saveScroll() {
  try {
    const id = (window as Spot).navigation?.currentEntry?.key || RELOAD;
    const spots = readSpots();
    delete spots[id];
    spots[id] = Math.round(window.scrollY);
    const ids = Object.keys(spots);
    for (const old of ids.slice(0, Math.max(0, ids.length - KEEP))) delete spots[old];
    sessionStorage.setItem(SCROLL_KEY, JSON.stringify(spots));
  } catch {
    // Storage can be unavailable (private mode): the page opens at the top.
  }
}

/** The saved spots, or none when the text is missing or not ours (a broken text or an array is replaced). */
function readSpots(): Record<string, number> {
  try {
    const read: unknown = JSON.parse(sessionStorage.getItem(SCROLL_KEY) || "{}");
    return read && typeof read === "object" && !Array.isArray(read) ? (read as Record<string, number>) : {};
  } catch {
    return {};
  }
}
