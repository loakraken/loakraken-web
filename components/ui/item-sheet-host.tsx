"use client";

import { Component, lazy, Suspense, useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { closeSheet, sheetState, subscribeSheet } from "./item-sheet-store";
import { loadItemSheet } from "./item-sheet-load";

const ItemSheet = lazy(loadItemSheet);

/**
 * The page's one item sheet, placed once in the root layout. Nothing (no code, no DOM) until a touch press on an item
 * asks for it; from then on it stays. Moving to another page closes it (no history entry of its own: the back gesture
 * is not handled yet).
 */
export function ItemSheetHost() {
  const asked = useSyncExternalStore(subscribeSheet, () => sheetState().request !== null, () => false);
  const [used, setUsed] = useState(false);
  if (asked && !used) setUsed(true);
  const path = usePathname();
  useEffect(() => {
    closeSheet();
  }, [path]);
  if (!used) return null;
  return (
    <SheetBoundary>
      <Suspense fallback={null}>
        <ItemSheet />
      </Suspense>
    </SheetBoundary>
  );
}

/** The sheet's code did not come (offline, an old page after a deploy): no sheet, never the page's error screen. */
class SheetBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    closeSheet();
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}
