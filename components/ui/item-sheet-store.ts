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

// The item focus goes back to, kept past clearSheet: Base UI calls onOpenChangeComplete(false) (clearSheet) before its
// focus manager asks the popup's finalFocus, so reading the request then found nothing, and focus went to the element
// focused before the sheet opened, which is not the item where a tap does not focus a button (iOS Safari).
let returnTo: HTMLElement | null = null;
export const openSheet = (request: SheetRequest) => {
  returnTo = request.trigger;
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
  if (state.open && (id === undefined || state.request?.id === id)) set({ open: false });
};
/** The sheet finished closing: no item shows in it any more (unless another one asked meanwhile). */
export const clearSheet = () => {
  if (!state.open && state.request) set({ request: null });
};
/** The sheet's code did not come: closed, and nothing asks for it until it comes. */
export const sheetUnavailable = () => set({ open: false, request: null, unavailable: true });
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
