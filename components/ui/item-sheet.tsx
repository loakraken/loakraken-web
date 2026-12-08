"use client"

import * as React from "react"
import { Drawer as DrawerPrimitive } from "@base-ui/react/drawer"
import { cn } from "cn"
import {
  clearSheet,
  closeSheet,
  serverSheetState,
  setSheetSlot,
  sheetReturnFocus,
  sheetState,
  sheetSwitchDone,
  sheetSwitching,
  subscribeSheet,
} from "./item-sheet-store"
import { ITEM_TIP_FACE, ITEM_TIP_SCROLL } from "./item-tooltip-face"

/** Phones: a tap on another item behind the sheet's backdrop opens that item
 * (the sheet closes on the same tap), instead of needing a second tap. */
function openItemUnder(event: React.PointerEvent<HTMLElement>) {
  if (event.target !== event.currentTarget) return
  const item = document
    .elementsFromPoint(event.clientX, event.clientY)
    .map((element) => element.closest<HTMLElement>('[data-slot="item-tooltip-trigger"]'))
    .find((element): element is HTMLElement => element != null)
  if (!item) return
  // The sheet's history entry stays for that item's sheet (Back still closes only the sheet, #2479).
  sheetSwitching()
  // After this sheet has closed and the page is no longer inert.
  const open = (tries: number) =>
    requestAnimationFrame(() => {
      if (item.closest("[inert]") && tries > 0) open(tries - 1)
      else {
        item.click()
        // The item asks for the sheet from an effect: checked once React has run it.
        requestAnimationFrame(() => requestAnimationFrame(sheetSwitchDone))
      }
    })
  open(30)
}

/**
 * The page's one item sheet (touch screens): a sheet 7px in from the sides and bottom, a 35×4 handle above it, a 60%
 * black backdrop, 500ms up; drag down, tap outside or Esc closes, and focus goes back to the item that opened it.
 * The item's own card is portalled into the slot below (item-tooltip.tsx), so it keeps the item's React context.
 * Loaded on the first touch press (item-sheet-host.tsx), then kept.
 */
export default function ItemSheet() {
  const sheet = React.useSyncExternalStore(subscribeSheet, sheetState, serverSheetState)
  // Mounted closed with the first press and opened a frame later, so the first sheet slides up like every later one.
  const [ready, setReady] = React.useState(false)
  React.useEffect(() => {
    const frame = requestAnimationFrame(() => setReady(true))
    return () => cancelAnimationFrame(frame)
  }, [])
  return (
    <DrawerPrimitive.Root
      open={ready && sheet.open}
      onOpenChange={(next) => {
        if (!next) closeSheet()
      }}
      onOpenChangeComplete={(open) => {
        if (!open) clearSheet()
      }}
      swipeDirection="down"
    >
      <DrawerPrimitive.Portal>
        <DrawerPrimitive.Backdrop
          className={cn(
            "fixed inset-0 z-50 bg-black/60",
            "opacity-[calc(1-var(--drawer-swipe-progress,0))] transition-opacity duration-500 ease-[cubic-bezier(0.32,0.72,0,1)]",
            "data-starting-style:opacity-0 data-ending-style:opacity-0 data-swiping:transition-none"
          )}
        />
        {/* The viewport carries swipe-to-close and touch scroll locking. Under
            640px the sheet spans the screen minus 7px each side; wider, it is
            at most 512px, centred (reference re-measure, PM 09:37). */}
        <DrawerPrimitive.Viewport className="fixed inset-0 z-50" onPointerDown={openItemUnder}>
          <DrawerPrimitive.Popup
            data-slot="item-tooltip"
            aria-label={sheet.request?.label}
            finalFocus={() => sheetReturnFocus() ?? true}
            className={cn(
              "fixed inset-x-[7px] bottom-[7px] z-50 mx-auto flex flex-col min-[640px]:max-w-[512px]",
              "rounded-t-[24.5px] rounded-b-[10.5px]",
              ITEM_TIP_FACE,
              "translate-y-(--drawer-swipe-movement-y) transition-transform duration-500 ease-[cubic-bezier(0.32,0.72,0,1)]",
              "data-starting-style:translate-y-[calc(100%+7px)] data-ending-style:translate-y-[calc(100%+7px)] data-swiping:transition-none",
              "outline-none focus-visible:outline-solid focus-visible:outline-3 focus-visible:outline-(--ring)"
            )}
          >
            <span aria-hidden="true" className="absolute -top-3 left-1/2 h-1 w-[35px] -translate-x-1/2 rounded-full bg-white/60" />
            <div ref={setSheetSlot} className={cn("max-h-[calc(100dvh-56px)] p-4", ITEM_TIP_SCROLL)} />
          </DrawerPrimitive.Popup>
        </DrawerPrimitive.Viewport>
      </DrawerPrimitive.Portal>
    </DrawerPrimitive.Root>
  )
}
