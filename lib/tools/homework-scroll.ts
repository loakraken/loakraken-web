/**
 * Reloading 숙제 체크 while scrolled (web #2378). The roster lives in this browser only, so the server
 * sends a short loading shell; the browser restored the scroll on that shell, stopped at its end with the
 * footer in view, and the roster then pushed the footer off (0.18 at 320 · 390). Here the page keeps the
 * spot itself: saved when the page is left (pagehide), held back from the browser on the shell, and
 * scrolled to once the roster has been drawn at the top (nothing visible moves either time).
 */

/** sessionStorage: where the page was scrolled when it was left. */
export const SCROLL_KEY = "loakraken-homework-scroll";

/**
 * The loading shell's inline script, run while the server HTML is read: on a reload or a back / forward
 * load with a saved spot, the browser stops restoring the scroll, and the spot waits on window for the
 * page (pendingScroll). Chrome has often restored it on the shell already by then (the shell's end, 225
 * at 320): back to the top, where the footer is below the fold while the roster grows.
 */
export const SCROLL_SCRIPT = `try{var k=${JSON.stringify(SCROLL_KEY)},y=+sessionStorage.getItem(k),n=performance.getEntriesByType("navigation")[0];sessionStorage.removeItem(k);if(y>0&&n&&(n.type==="reload"||n.type==="back_forward")){history.scrollRestoration="manual";window.__hwScroll=y;if(scrollY)scrollTo(0,0)}}catch(e){}`;

type Spot = { __hwScroll?: number };

/** The spot the shell left for this page load, if any. */
export const pendingScroll = () => (window as Spot).__hwScroll;

/** Done with the spot: the browser restores the scroll again for every later page. */
export function doneScroll() {
  delete (window as Spot).__hwScroll;
  try {
    history.scrollRestoration = "auto";
  } catch {
    // Not settable in this browser: it was never changed either.
  }
}

/** Keeps where the page is scrolled, for the next load of it. */
export function saveScroll() {
  try {
    sessionStorage.setItem(SCROLL_KEY, String(Math.round(window.scrollY)));
  } catch {
    // Storage can be unavailable (private mode): the page opens at the top.
  }
}
