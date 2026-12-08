"use client"

import * as React from "react"
import { createPortal, flushSync } from "react-dom"
import { Popover as PopoverPrimitive } from "@base-ui/react/popover"
import { cn } from "cn"
import { chromeBottom } from "@/components/ui/chrome-bottom"
import { closeSheet, openSheet, setSheetLabel, sheetState, subscribeSheet, touchPress } from "./item-sheet-store"
import { loadItemSheet } from "./item-sheet-load"
import { ITEM_TIP_FACE as FACE, ITEM_TIP_SCROLL as SCROLL } from "./item-tooltip-face"

// Item detail (equipment, accessories, stone, bracelet, gems, cores) as a card
// beside the item. Every number below is a measured value (sheet v2.1
// §1·2·2b·2d·2e).
//
// Pointer devices get a Base UI Popover beside the item:
// hovering previews it, while a click, Enter/Space opens it with focus inside,
// so keyboard and screen reader users can read and scroll a long card and Esc
// returns focus to the item (#319). A touch press shows the same card in the
// page's one bottom sheet instead (item-sheet.tsx). Touch is read at press
// time, never while drawing: every item is the same popover on the server and
// in the first client render, so hydration on a phone redraws nothing (before,
// each item switched to a sheet of its own right after hydration).
//
// Until it is first asked for, an item is a plain button with the trigger's own
// markup, and no Popover is mounted for it (see ItemTooltip below).
//
// <ItemTooltip>
//   <ItemTooltipTrigger aria-label="+19 운명의 전율 머리장식 상세">…</ItemTooltipTrigger>
//   <ItemTooltipContent aria-label="+19 운명의 전율 머리장식">
//     <ItemDetail grade="ancient" title="+19 운명의 전율 머리장식" icon={<img alt="" src={api} />}
//       lines={["고대 머리 방어구", "아이템 레벨 1770 (티어 4)", <ItemQuality value={95} />]} aside="장착중">
//       <ItemLine>캐릭터 귀속됨</ItemLine>
//       <ItemDetailSection label="기본 효과"><ItemStat label="힘" value="+48,012" /></ItemDetailSection>
//       <ItemProgress label="현재 단계 재련 경험치" value={0} max={67000} />
//       <ItemLine tone="warn">분해불가</ItemLine>
//     </ItemDetail>
//   </ItemTooltipContent>
// </ItemTooltip>

type Grade = "normal" | "uncommon" | "rare" | "epic" | "legendary" | "relic" | "ancient" | "esther"

const GRADES: Grade[] = ["normal", "uncommon", "rare", "epic", "legendary", "relic", "ancient", "esther"]

// --- Popover on pointer devices, the page's sheet on a touch press ------------

const SheetContext = React.createContext<{
  /** The element in the page's sheet this item's card goes into, while the sheet shows this item. */
  slot: HTMLElement | null
  /** The sheet is open on this item (the trigger says it is expanded). */
  sheetOpen: boolean
  /** The pointer type of the press now starting on the trigger (null: a key). */
  notePointer: (pointerType: string | null) => void
  id: string
}>({ slot: null, sheetOpen: false, notePointer: () => {}, id: "" })

// --- Staying below the sticky header and tab bar (chrome-bottom.ts) ---------

const EDGE = 12

const AnchorContext = React.createContext<{
  setTrigger: (element: HTMLElement | null) => void
  top: number
  /** This item asks to be the one card shown (its card opening, or focus on it). */
  claim: (source: Element | null) => void
  /** Whether closing returns focus to the item (not when another card took over). */
  returnFocus: () => boolean
}>({ setTrigger: () => {}, top: EDGE, claim: () => {}, returnFocus: () => true })

// --- One card at a time -----------------------------------------------------

// A click pins a card (it stays when the pointer leaves). Hovering or focusing
// another item, or any other card opening, closes it, so two cards never stand
// side by side (user 10-31). An item inside an open card (a gem chip in a
// core card) does not close the card it sits in.
const CLAIM_EVENT = "loakraken:item-tooltip-claim"
type Claim = { id: string; source: Element | null }
const claimCard = (claim: Claim) => window.dispatchEvent(new CustomEvent<Claim>(CLAIM_EVENT, { detail: claim }))

function useOneCard(id: string, shown: boolean, close: () => void) {
  const closeRef = React.useRef(close)
  React.useEffect(() => {
    closeRef.current = close
  })
  React.useEffect(() => {
    if (!shown) return
    const onClaim = (event: Event) => {
      const { id: other, source } = (event as CustomEvent<Claim>).detail
      if (other === id || source?.closest('[data-slot="item-tooltip"]')) return
      closeRef.current()
    }
    window.addEventListener(CLAIM_EVENT, onClaim)
    return () => window.removeEventListener(CLAIM_EVENT, onClaim)
  }, [id, shown])
}

/**
 * While the card is open (pointer devices): keep its top below the chrome
 * (collision padding from the measured bottom, not a fixed number), and close
 * it once its item has scrolled up under the chrome — the card would point at
 * nothing (user 10-11: the open card covered the tab bar while scrolling).
 */
function useBelowChrome(open: boolean, close: () => void) {
  const trigger = React.useRef<HTMLElement | null>(null)
  const [top, setTop] = React.useState(EDGE)
  const closeRef = React.useRef(close)
  React.useEffect(() => {
    closeRef.current = close
  })
  React.useEffect(() => {
    if (!open) return
    let frame = 0
    const check = () => {
      frame = 0
      const bottom = chromeBottom()
      setTop(bottom + EDGE)
      const rect = trigger.current?.getBoundingClientRect()
      if (rect && rect.height > 0 && rect.top + rect.height / 2 < bottom) closeRef.current()
    }
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(check)
    }
    check()
    window.addEventListener("scroll", schedule, { passive: true, capture: true })
    window.addEventListener("resize", schedule, { passive: true })
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener("scroll", schedule, { capture: true })
      window.removeEventListener("resize", schedule)
    }
  }, [open])
  const setTrigger = React.useCallback((element: HTMLElement | null) => {
    trigger.current = element
  }, [])
  return { setTrigger, top, trigger }
}

// --- Plain until first asked for --------------------------------------------
//
// A Base UI Popover for every item, mounted while the page hydrates, was most of
// the character page's own blocking time on a phone (study 12-08, 360 px, CPU
// x4). So an item is drawn as a plain button with the trigger's own markup
// (same element, attributes and size) until the first intent: a mouse or pen
// coming onto it, or a press (click, tap, Enter, Space). Its Popover mounts
// then, at once, and that intent is passed on to it: a pointer already resting
// on the item waits the hover delay from there, a press opens it. Mounting draws
// the trigger's button anew, so focus on it is put back. Focus alone does not
// mount it (claiming the one card needs no Popover), so Tab stays cheap.

type Replay =
  /**
   * The pointer came onto the item (`from`: the plain button it came onto). Base UI's hover starts from its own
   * mouseenter and opens once the pointer rests after a move, so only a real move is passed on: the browser may
   * still deliver this input's mousemove to the plain button. An enter with no move (the page scrolled under a
   * resting pointer) opens nothing, as before.
   */
  | { hover: true; x: number; y: number; from: HTMLElement }
  /** A press: the same click, on the trigger that is now there. */
  | { hover: false; init: PointerEventInit; focus: boolean }

const PlainContext = React.createContext<{
  arm: (replay: Replay | null) => void
  notePointer: (pointerType: string | null) => void
  claim: (source: Element | null) => void
  setElement: (element: HTMLElement | null) => void
  noteFocus: (focusVisible: boolean | null) => void
} | null>(null)

function ItemTooltip({
  open,
  defaultOpen,
  children,
  ...props
}: Omit<PopoverPrimitive.Root.Props, "children"> & { children?: React.ReactNode }) {
  const [armed, setArmed] = React.useState(Boolean(open ?? defaultOpen))
  // Opened from outside before any intent: the Popover mounts, and stays.
  if (open && !armed) setArmed(true)
  const id = React.useId()
  const pointer = React.useRef<string | null>(null)
  const notePointer = React.useCallback((pointerType: string | null) => {
    pointer.current = pointerType
    if (pointerType === "touch") void loadItemSheet().catch(() => undefined)
  }, [])
  const element = React.useRef<HTMLElement | null>(null)
  const setElement = React.useCallback((node: HTMLElement | null) => {
    element.current = node
  }, [])
  const claim = React.useCallback((source: Element | null) => claimCard({ id, source }), [id])
  // Whether the plain button has focus, and shown as such (null: not focused). Kept from its own focus and blur, so a
  // swap from any cause (a pointer resting where a list grew, an `open` from outside) can tell: a removed node takes
  // focus with it, and nothing fires blur for that.
  const focused = React.useRef<boolean | null>(null)
  const noteFocus = React.useCallback((focusVisible: boolean | null) => {
    focused.current = focusVisible
  }, [])
  // The same, read when an intent arms it (before the swap, so no blur from the removal can clear it).
  const focusedAtArm = React.useRef<boolean | null>(null)
  const replay = React.useRef<Replay | null>(null)
  const arm = React.useCallback((next: Replay | null) => {
    replay.current = next
    const node = element.current
    focusedAtArm.current = node && node === document.activeElement ? node.matches(":focus-visible") : null
    // Now, inside the event: whatever the user does next reaches the Popover's trigger.
    flushSync(() => setArmed(true))
  }, [])
  // After the Popover and its trigger have set up (their effects run before this one).
  React.useEffect(() => {
    const next = replay.current
    replay.current = null
    const keep = focusedAtArm.current ?? focused.current
    focusedAtArm.current = null
    focused.current = null
    const node = element.current
    if (!armed || !node?.isConnected) return
    // The plain button had focus: the trigger that took its place has it now, shown as it was (spec-up goal list:
    // focus put on a new step's item, then the resting pointer armed it and focus fell to the page).
    const active = document.activeElement
    if (keep !== null && (!active || active === document.body)) node.focus({ preventScroll: true, focusVisible: keep } as FocusOptions)
    if (!next) return
    if (next.hover) {
      node.dispatchEvent(new MouseEvent("mouseenter", { clientX: next.x, clientY: next.y }))
      next.from.addEventListener(
        "mousemove",
        (event) => {
          if (!node.isConnected) return
          const { clientX, clientY, screenX, screenY } = event
          node.dispatchEvent(new MouseEvent("mousemove", { bubbles: true, cancelable: true, clientX, clientY, screenX, screenY }))
        },
        { once: true }
      )
      return
    }
    if (next.focus) node.focus({ preventScroll: true, focusVisible: next.init.detail === 0 } as FocusOptions)
    // WebKit's click has no pointer type: the one noted when the press began.
    const init = { ...next.init, pointerType: next.init.pointerType || (next.init.detail ? (pointer.current ?? "") : "") }
    node.dispatchEvent(typeof PointerEvent === "function" ? new PointerEvent("click", init) : new MouseEvent("click", init))
  }, [armed])
  const plain = React.useMemo(
    () => (armed ? null : { arm, notePointer, claim, setElement, noteFocus }),
    [armed, arm, notePointer, claim, setElement, noteFocus]
  )
  return (
    <PlainContext.Provider value={plain}>
      {armed ? (
        <LiveItemTooltip {...props} open={open} defaultOpen={defaultOpen} id={id} pointer={pointer} notePointer={notePointer} setElement={setElement}>
          {children}
        </LiveItemTooltip>
      ) : (
        children
      )}
    </PlainContext.Provider>
  )
}

function LiveItemTooltip({
  open,
  defaultOpen,
  onOpenChange,
  children,
  id,
  pointer,
  notePointer,
  setElement,
  ...props
}: PopoverPrimitive.Root.Props & {
  id: string
  pointer: React.RefObject<string | null>
  notePointer: (pointerType: string | null) => void
  setElement: (element: HTMLElement | null) => void
}) {
  const [innerOpen, setInnerOpen] = React.useState(defaultOpen ?? false)
  const shown = open ?? innerOpen
  // This item's card goes to the page's sheet: set by a touch press (read at
  // press time), never while drawing, so the first client render is the server's.
  const [sheet, setSheet] = React.useState(false)
  // Only the item the sheet shows reads anything new from it.
  const slot = React.useSyncExternalStore(
    subscribeSheet,
    () => (sheetState().request?.id === id ? sheetState().slot : null),
    () => null
  )
  const sheetOpen = React.useSyncExternalStore(
    subscribeSheet,
    () => sheetState().request?.id === id && sheetState().open,
    () => false
  )
  // The sheet's code did not come: touch presses open the popover until a later fetch brings it.
  const unavailable = React.useSyncExternalStore(subscribeSheet, () => sheetState().unavailable, () => false)
  // Closed because another item's card took over: focus must not go back to
  // this item, or that focus claims again and closes the card the pointer is
  // on (user 11-01: a pinned card, then hovering another item, showed the
  // new card for a moment and then lost it).
  const takenOver = React.useRef(false)
  const change: NonNullable<PopoverPrimitive.Root.Props["onOpenChange"]> = (next, details) => {
    // While the sheet shows this card, only the sheet closes it (the mouse
    // events a browser sends after a tap must not close it from the popover).
    if (!next && sheet) return
    if (next) {
      takenOver.current = false
      // Hover is a mouse; a press goes by the pointer noted when it began on the
      // trigger, else by its own event's pointer type; a key press goes by the
      // device. The noted one first: WebKit's click after a tap says "mouse" (#2479).
      const { reason, event } = (details ?? {}) as { reason?: string; event?: Event }
      const own = event && "pointerType" in event ? (event as PointerEvent).pointerType || null : null
      // The sheet's code failed to come last time: the popover (this press fetches it again for the next one).
      setSheet(reason === "trigger-press" && touchPress(pointer.current ?? own) && !unavailable)
    }
    if (open === undefined) setInnerOpen(next)
    onOpenChange?.(next, details)
    if (next) claimCard({ id, source: (details as { event?: Event } | undefined)?.event?.target as Element | null })
  }
  const close = () => {
    if (open === undefined) setInnerOpen(false)
    onOpenChange?.(false, { reason: "none" } as never)
  }
  const below = useBelowChrome(!sheet && shown, close)
  useOneCard(id, !sheet && shown, () => {
    takenOver.current = true
    close()
  })
  // The sheet: asked for once this item is to be shown there (a controlled
  // `open` may come later, after its data); closed with it; and when the user
  // closes the sheet, this item closes too and is a popover again.
  const asked = React.useRef(false)
  React.useEffect(() => {
    if (!sheet) return
    if (shown && !asked.current) {
      asked.current = true
      openSheet({ id, trigger: below.trigger.current })
    } else if (!shown && asked.current) {
      asked.current = false
      closeSheet(id)
      setSheet(false)
    }
  }, [sheet, shown, id, below.trigger])
  // This item leaves the page (its panel redrawn, the page changed) while the
  // sheet shows it: the sheet closes rather than stay up empty.
  React.useEffect(() => () => closeSheet(id), [id])
  const wasOpen = React.useRef(false)
  React.useEffect(() => {
    if (sheetOpen) wasOpen.current = true
    else if (wasOpen.current) {
      wasOpen.current = false
      asked.current = false
      setSheet(false)
      // The sheet's code did not come: this item stays open, as its popover. Otherwise the user closed the sheet.
      // Following the page's sheet (an external store) is what this effect is for.
      // eslint-disable-next-line react-hooks/set-state-in-effect -- follows the sheet store, once per sheet close
      if (!unavailable) close()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs on the sheet opening and closing only
  }, [sheetOpen])
  const claim = React.useCallback((source: Element | null) => claimCard({ id, source }), [id])
  const returnFocus = React.useCallback(() => !takenOver.current, [])
  const setBelowTrigger = below.setTrigger
  const setTrigger = React.useCallback(
    (node: HTMLElement | null) => {
      setBelowTrigger(node)
      setElement(node)
    },
    [setBelowTrigger, setElement]
  )
  const anchor = React.useMemo(
    () => ({ top: below.top, setTrigger, claim, returnFocus }),
    [below.top, setTrigger, claim, returnFocus]
  )
  const sheetContext = React.useMemo(() => ({ slot, sheetOpen, notePointer, id }), [slot, sheetOpen, notePointer, id])
  return (
    <SheetContext.Provider value={sheetContext}>
      <AnchorContext.Provider value={anchor}>
        <PopoverPrimitive.Root open={shown && !sheet} onOpenChange={change} {...props}>
          {children}
        </PopoverPrimitive.Root>
      </AnchorContext.Provider>
    </SheetContext.Provider>
  )
}

/** The item itself, as a button. Hover opens 180ms after the pointer rests
 * and closes 100ms after it leaves; moving onto the card
 * keeps it open. The card does not follow the pointer. On touch a tap opens
 * the sheet. */
/** `openOnHover={false}` for a trigger that should open on a press only (a list row). */
function ItemTooltipTrigger({
  className,
  openOnHover = true,
  delay = 180,
  closeDelay = 100,
  ...props
}: React.ComponentProps<"button"> & { openOnHover?: boolean; delay?: number; closeDelay?: number }) {
  const plain = React.useContext(PlainContext)
  const { setTrigger, claim } = React.useContext(AnchorContext)
  const { notePointer, sheetOpen } = React.useContext(SheetContext)
  if (plain) {
    const { arm, setElement } = plain
    // The trigger as Base UI draws it while closed (PopoverTrigger: a button, tabindex 0, aria-haspopup,
    // aria-expanded, its click-trigger mark), so nothing moves or reads differently when it takes over.
    return (
      <button
        type="button"
        data-slot="item-tooltip-trigger"
        data-base-ui-click-trigger=""
        aria-haspopup="dialog"
        aria-expanded={false}
        tabIndex={0}
        className={cn("cursor-default", className)}
        {...props}
        ref={setElement}
        onPointerEnter={(event) => {
          props.onPointerEnter?.(event)
          if (event.pointerType !== "mouse" && event.pointerType !== "pen") return
          arm(openOnHover ? { hover: true, x: event.clientX, y: event.clientY, from: event.currentTarget } : null)
        }}
        onPointerDown={(event) => {
          plain.notePointer(event.pointerType || null)
          props.onPointerDown?.(event)
        }}
        onKeyDown={(event) => {
          plain.notePointer(null)
          props.onKeyDown?.(event)
        }}
        onFocus={(event) => {
          plain.claim(event.currentTarget)
          plain.noteFocus(event.currentTarget.matches(":focus-visible"))
          props.onFocus?.(event)
        }}
        onBlur={(event) => {
          plain.noteFocus(null)
          props.onBlur?.(event)
        }}
        onClick={(event) => {
          // This click reaches the page once: as the same click on the trigger that takes over (the caller's
          // onClick runs there too).
          event.stopPropagation()
          const native = event.nativeEvent
          arm({
            hover: false,
            focus: document.activeElement === event.currentTarget,
            init: {
              bubbles: true,
              cancelable: true,
              composed: true,
              detail: event.detail,
              button: event.button,
              buttons: event.buttons,
              clientX: event.clientX,
              clientY: event.clientY,
              screenX: event.screenX,
              screenY: event.screenY,
              ctrlKey: event.ctrlKey,
              shiftKey: event.shiftKey,
              altKey: event.altKey,
              metaKey: event.metaKey,
              pointerType: "pointerType" in native ? (native as PointerEvent).pointerType : "",
            },
          })
        }}
      />
    )
  }
  return (
    <PopoverPrimitive.Trigger
      data-slot="item-tooltip-trigger"
      ref={setTrigger}
      openOnHover={openOnHover}
      delay={delay}
      closeDelay={closeDelay}
      className={cn("cursor-default", className)}
      {...props}
      // The sheet is this item's card too: the item reads as expanded while it is open.
      {...(sheetOpen ? { "aria-expanded": true } : {})}
      onPointerDown={(event) => {
        notePointer(event.pointerType || null)
        props.onPointerDown?.(event)
      }}
      onKeyDown={(event) => {
        notePointer(null)
        props.onKeyDown?.(event)
      }}
      // Keyboard focus on an item is the same as hovering it: a pinned card elsewhere closes.
      onFocus={(event) => {
        claim(event.currentTarget)
        props.onFocus?.(event)
      }}
    />
  )
}

/** Pointer: right of the item, top edges 8px apart (card higher), 12px gap;
 * flips to the left when the right has no room, goes below the item when
 * neither side has (narrow mouse windows), and stays below the sticky
 * header and tab bar (closing once its item scrolls under them). 288px wide, 16px padding, at
 * most half the viewport tall, scrolling inside with the scrollbar hidden.
 * Touch: a sheet 7px in from the sides and bottom, a 35×4 handle above it,
 * a 60% black backdrop, 500ms up; drag down, tap outside or Esc closes. */
function ItemTooltipContent({
  className,
  side = "right",
  sideOffset = 12,
  align = "start",
  alignOffset = -8,
  children,
  ...props
}: PopoverPrimitive.Popup.Props &
  Pick<PopoverPrimitive.Positioner.Props, "align" | "alignOffset" | "side" | "sideOffset">) {
  const plain = React.useContext(PlainContext)
  const { top, returnFocus } = React.useContext(AnchorContext)
  const { slot, id } = React.useContext(SheetContext)
  // The page's sheet shows this item: the card goes into it, still inside this
  // item's React tree (its context stays), named for assistive tech.
  const label = props["aria-label"]
  React.useLayoutEffect(() => {
    if (slot) setSheetLabel(id, label)
  }, [slot, id, label])
  // Not asked for yet: no Popover, nothing to draw.
  if (plain) return null
  if (slot) return createPortal(children, slot)
  return (
    <PopoverPrimitive.Portal>
      <PopoverPrimitive.Positioner
        side={side}
        sideOffset={sideOffset}
        align={align}
        alignOffset={alignOffset}
        // Below the header and a sticky tab bar (measured while open).
        collisionPadding={{ top, right: EDGE, bottom: EDGE, left: EDGE }}
        // Neither side has room (a 288px card in a 360px mouse window): below the
        // item when that fits, else the card narrows to the room it has (see
        // max-w below), never past the edge (QA 2026-11-13 01시: 86..374 at 360).
        collisionAvoidance={{ side: "flip", align: "shift", fallbackAxisSide: "end" }}
        className="isolate z-50"
      >
        <PopoverPrimitive.Popup
          data-slot="item-tooltip"
          // Esc or a click outside: focus back on the item. Another card took
          // over: focus stays where it is (see takenOver).
          finalFocus={returnFocus}
          className={cn(
            // No more than the room the chosen side has: when no side fits a 288px
            // card (a 360px mouse window), it narrows instead of running off the edge.
            "w-[min(288px,calc(100vw-24px))] max-w-(--available-width) max-h-[50vh] p-4",
            SCROLL,
            "rounded-[12px]",
            FACE,
            "origin-(--transform-origin)",
            // 150ms in, 100ms out on cubic-bezier(0.23, 1, 0.32, 1), from
            // 0.98 and 4px back towards the item. Reduced motion is instant
            // (global rule).
            "transition-[opacity,scale,translate] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)]",
            "data-starting-style:scale-[0.98] data-starting-style:opacity-0",
            "data-ending-style:scale-[0.98] data-ending-style:opacity-0 data-ending-style:duration-100",
            "data-[side=right]:data-starting-style:-translate-x-1 data-[side=left]:data-starting-style:translate-x-1",
            "data-[side=bottom]:data-starting-style:-translate-y-1 data-[side=top]:data-starting-style:translate-y-1",
            "data-instant:transition-none",
            // Focus lands on the card itself when opened by click or keyboard.
            "outline-none focus-visible:outline-solid focus-visible:outline-3 focus-visible:outline-(--ring)",
            className
          )}
          {...props}
        >
          {children}
        </PopoverPrimitive.Popup>
      </PopoverPrimitive.Positioner>
    </PopoverPrimitive.Portal>
  )
}

// --- The card ---------------------------------------------------------------

/** The card body. A centred grade-coloured name (16/24 bold, row 32), then a
 * 56px icon on its grade gradient with up to three 12px lines (16px pitch)
 * 12px to its right — the first in the grade colour, with a narrow right
 * column — then the rest, 8px apart, with no rules between them. Every line
 * is 12px type on a 16px line. */
function ItemDetail({
  grade = "normal",
  title,
  icon,
  plainIcon = false,
  lines,
  aside,
  children,
  className,
}: {
  grade?: Grade
  /** Leave out for a body-only card (engravings). */
  title?: React.ReactNode
  /** Official API item image (decorative: alt=""), drawn over the gradient. */
  icon?: React.ReactNode
  /** Ark passive nodes and skills: the image alone, no grade box. */
  plainIcon?: boolean
  /** Beside the icon, top to bottom: grade·part, item level, ItemQuality. */
  lines?: React.ReactNode[]
  /** Right column on the first line, e.g. "장착중". */
  aside?: React.ReactNode
  children?: React.ReactNode
  className?: string
}) {
  const key = GRADES.includes(grade) ? grade : "normal"
  return (
    <div
      data-slot="item-detail"
      data-grade={key}
      className={cn("flex flex-col gap-2 text-[12px] leading-4 font-normal", className)}
      style={
        {
          "--item-grade": `var(--item-tip-grade-${key})`,
          "--item-icon-a": `var(--item-tip-icon-${key}-a)`,
          "--item-icon-b": `var(--item-tip-icon-${key}-b)`,
        } as React.CSSProperties
      }
    >
      {title && <p className="pb-2 text-center text-[16px] leading-6 font-bold break-keep text-(--item-grade)">{title}</p>}
      {(icon || lines?.length || aside) && (
        <div className="flex min-h-14 items-center gap-3">
          {icon && (
            <div
              className={cn(
                "size-14 shrink-0 overflow-hidden rounded-[4px] [&>img]:size-full [&>img]:object-cover",
                // The box is painted with the grade as a gradient (2d); the
                // official image sits on top.
                !plainIcon && "bg-linear-to-br/srgb from-(--item-icon-a) to-(--item-icon-b)"
              )}
            >
              {icon}
            </div>
          )}
          {/* The right column sits on the first line only; the quality bar
              below takes the block's full width (188). */}
          <div className="grid min-w-0 flex-1 gap-1 leading-3">
            {(lines?.length ? lines : [null]).map((line, i) => (
              <div key={i} className={cn("flex min-w-0 gap-1 break-keep", i === 0 && "text-(--item-grade)")}>
                <div className="min-w-0 flex-1">{line}</div>
                {i === 0 && aside && <div className="shrink-0 text-(--item-tip-equipped)">{aside}</div>}
              </div>
            ))}
          </div>
        </div>
      )}
      {children}
    </div>
  )
}

const qualityTier = (value: number | null | undefined) =>
  value == null || value < 0
    ? "none"
    : value >= 100
      ? "max"
      : value >= 90
        ? "high"
        : value >= 70
          ? "good"
          : value >= 30
            ? "normal"
            : value >= 10
              ? "low"
              : "poor"

/** "품질 95" and a 145×12 bar, both in the quality tier's colour. */
function ItemQuality({ value }: { value: number | null | undefined }) {
  const tier = qualityTier(value)
  const known = value != null && value >= 0
  return (
    <div
      data-slot="item-quality"
      data-tier={tier}
      className="flex items-center gap-1"
      style={{ "--q": `var(--item-tip-quality-${tier})` } as React.CSSProperties}
    >
      <span>품질</span>
      <span className="tabular-nums text-(--q)">{known ? value : "-"}</span>
      <span aria-hidden="true" className="ml-auto h-3 w-[145px] min-w-0 shrink overflow-hidden rounded-[8px] bg-(--item-tip-track)">
        <span className="block h-full rounded-[8px] bg-(--q)" style={{ width: `${known ? Math.min(100, value) : 0}%` }} />
      </span>
    </div>
  )
}

/** A section: a sky-blue head line, then 16px lines. No rule. */
function ItemDetailSection({ label, children, className }: { label?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={cn("grid", className)}>
      {label && <p className="text-(--item-tip-section)">{label}</p>}
      {children}
    </section>
  )
}

/** One plain line (귀속, 거래, 분해불가, [제작], 내구도); `\n` breaks it. */
function ItemLine({
  tone,
  children,
  className,
}: {
  tone?: "warn" | "craft" | "muted"
  children: React.ReactNode
  className?: string
}) {
  return (
    <p
      className={cn(
        "break-keep whitespace-pre-line",
        tone === "warn" && "text-(--item-tip-warn)",
        tone === "craft" && "text-(--item-tip-craft)",
        tone === "muted" && "text-(--item-tip-muted)",
        className
      )}
    >
      {children}
    </p>
  )
}

/** One stat line: label left, value right in tabular figures. `tone` colours a change. */
function ItemStat({
  label,
  value,
  tone,
  emphasis = false,
}: {
  label: React.ReactNode
  value: React.ReactNode
  tone?: "up" | "down"
  emphasis?: boolean
}) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <span className="min-w-0 break-keep">{label}</span>
      <span
        className={cn(
          "shrink-0 tabular-nums",
          emphasis && "font-semibold",
          tone === "up" && "text-(--item-tip-up)",
          tone === "down" && "text-(--item-tip-down)"
        )}
      >
        {value}
      </span>
    </div>
  )
}

/** Refine experience: a head line, then a 12px bar 4px below with "0 / 67000" on it (row 32). */
function ItemProgress({ label, value, max }: { label: React.ReactNode; value: number; max: number }) {
  const pct = max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0
  return (
    <section className="grid gap-1">
      <p className="text-(--item-tip-section)">{label}</p>
      <div className="relative h-3 overflow-hidden rounded-[8px] bg-(--item-tip-track)">
        <span aria-hidden="true" className="absolute inset-y-0 left-0 rounded-[8px] bg-(--item-tip-exp)" style={{ width: `${pct}%` }} />
        {/* Written without thousands separators. Light figures drop to
            2.0 over the orange, so the part over the fill is
            drawn again in dark ink (7.09), the rest stays light (6.78). */}
        <span className="relative block text-center text-[12px] leading-3 font-medium tabular-nums text-(--item-tip-exp-foreground)">
          {value} / {max}
        </span>
        <span
          aria-hidden="true"
          className="absolute inset-0 text-center text-[12px] leading-3 font-medium tabular-nums text-(--item-tip-exp-foreground-fill)"
          style={{ clipPath: `inset(0 ${100 - pct}% 0 0)` }}
        >
          {value} / {max}
        </span>
      </div>
    </section>
  )
}

export {
  ItemTooltip,
  ItemTooltipTrigger,
  ItemTooltipContent,
  ItemDetail,
  ItemDetailSection,
  ItemLine,
  ItemProgress,
  ItemQuality,
  ItemStat,
}
export type { Grade as ItemGrade }
