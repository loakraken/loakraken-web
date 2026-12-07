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
};

const EMPTY: SheetState = { request: null, open: false, slot: null };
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

export const openSheet = (request: SheetRequest) => set({ request, open: true });
/** Closes the sheet if it shows `id` (or whatever it shows, without an id). */
export const closeSheet = (id?: string) => {
  if (state.open && (id === undefined || state.request?.id === id)) set({ open: false });
};
/** The sheet finished closing: no item shows in it any more (unless another one asked meanwhile). */
export const clearSheet = () => {
  if (!state.open && state.request) set({ request: null });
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
