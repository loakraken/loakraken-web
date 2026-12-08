"use client";

import { Component, useEffect, useState, useSyncExternalStore, type ComponentType, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { closeSheet, sheetPathSeen, sheetState, sheetUnavailable, subscribeSheet } from "./item-sheet-store";
import { loadItemSheet } from "./item-sheet-load";

/**
 * The page's one item sheet, placed once in the root layout. Nothing (no code, no DOM) until a touch press on an item
 * asks for it; from then on it stays. Moving to another page closes it (and tells the store the path, for an entry the
 * move left behind). Back closes only the sheet (its history entry, item-sheet-store.ts).
 */
export function ItemSheetHost() {
  const request = useSyncExternalStore(subscribeSheet, () => sheetState().request, () => null);
  const [Sheet, setSheet] = useState<ComponentType | null>(null);
  const path = usePathname();
  useEffect(() => {
    closeSheet();
    sheetPathSeen();
  }, [path]);
  // Each request fetches the code until it has come (the fetch is shared while it runs). Not React.lazy: a lazy
  // component keeps a failed load for good. When the code does not come, the loader closes the sheet and the asking
  // item shows its popover instead (item-tooltip.tsx); a later touch press fetches again.
  useEffect(() => {
    if (!request || Sheet) return;
    let live = true;
    loadItemSheet().then(
      (module) => {
        if (live) setSheet(() => module.default);
      },
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [request, Sheet]);
  if (!Sheet) return null;
  return (
    <SheetBoundary>
      <Sheet />
    </SheetBoundary>
  );
}

/** The sheet failed while drawing: no sheet, never the page's error screen, and touch presses open the item's popover
 * from then on (the item waiting for the sheet shows its popover), as when its code does not come. */
class SheetBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    sheetUnavailable();
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}
