// The item sheet's code (Base UI Drawer) on its own chunk: fetched when a touch press begins on an item, so it is
// usually here by the press's click; the host waits for it otherwise.
let loading: Promise<typeof import("./item-sheet")> | null = null;
export const loadItemSheet = () => (loading ??= import("./item-sheet"));
