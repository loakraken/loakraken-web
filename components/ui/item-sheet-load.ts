import { sheetAvailable, sheetUnavailable } from "./item-sheet-store";

// The item sheet's code (Base UI Drawer) on its own chunk: fetched when a touch press begins on an item, so it is
// usually here by the press's click; the host waits for it otherwise.
//
// A failed fetch (offline, an old tab whose chunk is gone after a deploy) is not kept: the sheet closes, touch presses
// open the item's popover instead, and the next touch press fetches again (#2480 review).
let loading: Promise<typeof import("./item-sheet")> | null = null;
export const loadItemSheet = () =>
  (loading ??= import("./item-sheet").then(
    (sheet) => {
      sheetAvailable();
      return sheet;
    },
    (error: unknown) => {
      loading = null;
      sheetUnavailable();
      throw error;
    },
  ));
