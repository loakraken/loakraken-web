// The page's one bottom sheet for item cards on touch screens. Every item keeps its popover, the same on the server
// and in the first client render; a touch press asks for the sheet here, and the page's one sheet (item-sheet.tsx,
// placed by item-sheet-host.tsx) shows that item's card. Before, every item read the touch query while drawing and
// switched its whole popover to a sheet of its own right after hydration on a phone, so React removed and drew again
// every item on the tab (205-324 ms at x4 CPU on the combat tab, 6 of 6 runs).
//
// Nothing here reads what the server cannot know: the store starts empty on both sides.

export type SheetRequest = {
  /** The item's useId: only that item puts its card in the sheet. */
  id: string;
  /** Where focus goes back when the sheet closes. */
  trigger: HTMLElement | null;
  /** The card's name for assistive tech (ItemTooltipContent's aria-label). */
  label?: string;
};

export type SheetState = {
  request: SheetRequest | null;
  open: boolean;
  /** The element inside the sheet the item's card is portalled into. */
  slot: HTMLElement | null;
  /**
   * The sheet's code failed to come (offline, an old tab whose chunk is gone after a deploy): touch presses open the
   * item's popover until a later fetch succeeds (#2480 review). Also set for good when the sheet fails while drawing.
   */
  unavailable: boolean;
};

const EMPTY: SheetState = { request: null, open: false, slot: null, unavailable: false };
let state = EMPTY;
const listeners = new Set<() => void>();
const set = (next: Partial<SheetState>) => {
  state = { ...state, ...next };
  for (const listener of listeners) listener();
};

export const subscribeSheet = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
export const sheetState = () => state;
export const serverSheetState = () => EMPTY;

// Back (a phone's back button or gesture) closes only the sheet (#2479): opening adds one history entry for the same
// address, marked with `historyKey`; going back from it closes the sheet. Any other close (Esc, drag down, a tap
// outside, the item leaving) steps back off that entry, but only while it is still the current one, so no empty
// entry is left and a page the user has meanwhile moved to is never left. A tap on another item through the backdrop
// keeps the entry for that item's sheet (no second one).
//
// Stepping back is not at once (#2528): history.back() only queues the move, and its popstate comes a task or more
// later. A sheet opened in between (a quick tap on another item) waits for it before adding its own entry, so that
// popstate is known as the step off the old entry and does not close the new sheet.
//
// Moving to another page with the sheet open (the router, no reload) leaves the sheet's entry under the new page: it
// is no longer the current one, so it cannot be stepped off. It has the same address as the entry below it, so
// arriving on it would show the same page again and take one more Back. It is passed over in the direction the user
// came from: from another page (Back) on to the one below, from the same page (Forward) on to the one above. The first
// time it is passed over it is marked in its own state, so it is passed over again after the page has been loaded anew
// (Back to a page of its own, then Forward, can load this page again with nothing kept). An entry left that way and
// first reached after such a load is not known (one more Back, as before).
const HISTORY_KEY = "itemSheet";
const STALE_KEY = "itemSheetLeft";
/** Unique per page load (an entry from an earlier load keeps its key). */
let historyKey = 0;
/** The entry this sheet added is in history (not yet stepped off). */
let owned = false;
/** A tap on another item is closing this sheet to open that one. */
let switching = false;
/** history.back() was called to step off the sheet's entry, and its popstate has not come yet. */
let leaving = false;
/** A sheet opened while leaving: its entry is added when that popstate comes. */
let entryWaits = false;
/** Entries left under another page (see above), by their key. */
const stale = new Set<number>();
/** The page's address (path and query) as last seen, to tell where a popstate came from. The query counts: a page
 * moved to may have the same path as the entry left under it, with another query (#2543). */
let seenPath = "";
/** The address seen before that, and when `seenPath` was noted by the host (0: by the popstate listener itself). */
let pathBefore = "";
let seenAt = 0;
const here = () => window.location.pathname + window.location.search;
const pushEntry = () =>
  // The current state is kept (the router's own entry data), so the router sees the same page.
  window.history.pushState(
    { ...window.history.state, [HISTORY_KEY]: historyKey, [STALE_KEY]: false },
    "",
    window.location.href,
  );
let listening = false;
/** Listens for Back and Forward from the host's first effect on, so a page loaded anew knows marked entries too. */
const listen = () => {
  if (listening) return;
  listening = true;
  seenPath = here();
  window.addEventListener("popstate", (event) => {
    // The router's listener was added first and runs first: it draws the page it comes to at once, and the host's path
    // effect notes that new address before this runs (the skip went the wrong way). An address noted after this
    // popstate began is the one it comes to; it came from the one before. Both times are coarsened, so a note in the
    // same tick as the popstate counts as after it (#2543).
    const from = seenAt >= event.timeStamp ? pathBefore : seenPath;
    seenPath = here();
    seenAt = 0;
    const key = window.history.state?.[HISTORY_KEY];
    if (leaving) {
      // Our own step off the old entry has come: a sheet opened meanwhile adds its entry now.
      leaving = false;
      if (entryWaits) {
        entryWaits = false;
        pushEntry();
      }
      return;
    }
    const marked = window.history.state?.[STALE_KEY] === true;
    if (marked || (typeof key === "number" && stale.has(key))) {
      if (!marked) window.history.replaceState({ ...window.history.state, [STALE_KEY]: true }, "", window.location.href);
      if (from !== seenPath) window.history.back();
      else window.history.forward();
      return;
    }
    if (!owned || key === historyKey) return;
    // Gone back from the sheet's entry: the sheet closes; the page stays (the entry below has the same address).
    owned = false;
    switching = false;
    if (state.open) set({ open: false });
  });
};
const addEntry = () => {
  if (owned || typeof window === "undefined") return;
  listen();
  historyKey = historyKey ? historyKey + 1 : Date.now();
  owned = true;
  if (leaving) entryWaits = true;
  else pushEntry();
};
const leaveEntry = () => {
  if (!owned || switching) return;
  owned = false;
  // Closed again before its entry was added: nothing to step off.
  if (entryWaits) {
    entryWaits = false;
    return;
  }
  if (window.history.state?.[HISTORY_KEY] === historyKey) {
    leaving = true;
    window.history.back();
  } else stale.add(historyKey);
};
/** The host is up, or the page moved (item-sheet-host.tsx): the path a later popstate comes from. */
export const sheetPathSeen = () => {
  if (!listening) {
    listen();
    return;
  }
  pathBefore = seenPath;
  seenPath = here();
  seenAt = performance.now();
};
/** A tap through the backdrop on another item: this close keeps the history entry for that item's sheet. */
export const sheetSwitching = () => {
  switching = true;
};
/** That tap has been passed to the item: if it did not open the sheet, the entry goes as on any close. */
export const sheetSwitchDone = () => {
  switching = false;
  if (!state.open) leaveEntry();
};

// The item focus goes back to, kept past clearSheet: Base UI calls onOpenChangeComplete(false) (clearSheet) before its
// focus manager asks the popup's finalFocus, so reading the request then found nothing, and focus went to the element
// focused before the sheet opened, which is not the item where a tap does not focus a button (iOS Safari).
let returnTo: HTMLElement | null = null;
export const openSheet = (request: SheetRequest) => {
  returnTo = request.trigger;
  switching = false;
  addEntry();
  set({ request, open: true });
};
/** Where focus goes when the sheet has closed: the item that opened it, while it is still on the page. Only a read
 * after the close has finished (no request left) lets the item go. A read while the sheet still shows the item keeps
 * it: in development StrictMode runs the focus manager's cleanup once as the sheet opens, and clearing then left the
 * real close nothing to go back to (#2487). */
export const sheetReturnFocus = () => {
  const trigger = state.request?.trigger ?? returnTo;
  if (!state.request) returnTo = null;
  return trigger?.isConnected ? trigger : null;
};
/** Closes the sheet if it shows `id` (or whatever it shows, without an id). */
export const closeSheet = (id?: string) => {
  if (state.open && (id === undefined || state.request?.id === id)) {
    set({ open: false });
    leaveEntry();
  }
};
/** The sheet finished closing: no item shows in it any more (unless another one asked meanwhile). */
export const clearSheet = () => {
  if (!state.open && state.request) set({ request: null });
};
/** The sheet's code did not come: closed, and nothing asks for it until it comes. */
export const sheetUnavailable = () => {
  set({ open: false, request: null, unavailable: true });
  switching = false;
  leaveEntry();
};
/** The sheet's code came (a later touch press fetched it again). */
export const sheetAvailable = () => {
  if (state.unavailable) set({ unavailable: false });
};
export const setSheetSlot = (slot: HTMLElement | null) => {
  if (state.slot !== slot) set({ slot });
};
export const setSheetLabel = (id: string, label: string | undefined) => {
  if (state.request?.id === id && state.request.label !== label) set({ request: { ...state.request, label } });
};

/** Touch, read at press time: the press's own pointer type, or the device when the press has none (Enter, Space). */
const TOUCH_QUERY = "(hover: none) and (pointer: coarse)";
export const touchPress = (pointerType: string | null) =>
  pointerType ? pointerType === "touch" : typeof matchMedia === "function" && matchMedia(TOUCH_QUERY).matches;
