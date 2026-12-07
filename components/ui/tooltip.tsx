"use client"

import { createContext, useContext, useRef, useState } from "react"
import { Tooltip as TooltipPrimitive } from "@base-ui/react/tooltip"
import { cn } from "cn"

// Touch (web #1984): Base UI's tooltip opens on hover and keyboard focus only, and a tap cancels a pending open, so a
// term's explanation could not be read on a phone. Here a tap on the trigger toggles it; a tap outside or Escape closes
// it. Mouse and keyboard behave as before. No trigger in the app has an action of its own (checked when this landed).
type TouchToggle = { mark: (event: Event) => void; pointer: (type: string) => void; tapped: () => void }
const TouchToggleContext = createContext<TouchToggle | null>(null)

// No provider in the root layout: it brought the whole tooltip (popup, positioning) into the code every page loads,
// for the 7 components that show one. An area with several tooltips (the character page, a tool) wraps itself in
// TooltipProvider, so moving between its tooltips stays one group; a tooltip outside any area gets its own provider,
// so every tooltip still opens at once (Base UI waits 600 ms without one).
const InArea = createContext(false)

function TooltipProvider({
  delay = 0,
  children,
  ...props
}: TooltipPrimitive.Provider.Props) {
  return (
    <TooltipPrimitive.Provider
      data-slot="tooltip-provider"
      delay={delay}
      {...props}
    >
      <InArea.Provider value={true}>{children}</InArea.Provider>
    </TooltipPrimitive.Provider>
  )
}

function Tooltip(props: TooltipPrimitive.Root.Props) {
  const inArea = useContext(InArea)
  return inArea ? (
    <TooltipRoot {...props} />
  ) : (
    <TooltipProvider>
      <TooltipRoot {...props} />
    </TooltipProvider>
  )
}

function TooltipRoot({ open, defaultOpen, onOpenChange, ...props }: TooltipPrimitive.Root.Props) {
  const [own, setOwn] = useState(defaultOpen ?? false)
  const controlled = open !== undefined
  const shown = controlled ? open : own
  // The touch taps' own pointerdown and click, marked by the trigger before Base UI sees them: Base UI's press-close for
  // one of them is left to the tap's toggle. Known by the event itself, not by time (web #2001).
  const tapEvents = useRef<WeakSet<Event>>(null)
  tapEvents.current ??= new WeakSet()
  // The kind of the last pointer on the trigger (pointerdown or pointerover, before Base UI's handlers).
  const lastPointer = useRef<string | null>(null)
  const change: NonNullable<TooltipPrimitive.Root.Props["onOpenChange"]> = (next, details) => {
    const tapsOwn = details.event != null && tapEvents.current?.has(details.event)
    // Hover after a touch (web #2001): Linux Chromium sends the trigger a mouseleave right after a tap's click, and Base
    // UI's hover closed the tooltip the tap had just opened (CI: open, then gone within 20 ms). Hover is for a mouse;
    // a mouse coming in makes it a mouse again.
    const hoverAfterTouch = details.reason === "trigger-hover" && lastPointer.current === "touch"
    if (tapsOwn || hoverAfterTouch) {
      // Cancelled, not just ignored: Base UI then runs none of its own update for it.
      details.cancel()
      return
    }
    if (!controlled) setOwn(next)
    onOpenChange?.(next, details)
  }
  const toggle: TouchToggle = {
    mark: (event) => {
      tapEvents.current?.add(event)
    },
    pointer: (type) => {
      lastPointer.current = type
    },
    // An uncontrolled tooltip only (every one in the app): a controlled one keeps its owner's open state. Flipped from
    // the latest state, so a quick re-tap while it closes opens it again (web #1995).
    tapped: () => {
      if (!controlled) setOwn((was) => !was)
    },
  }
  return (
    <TouchToggleContext.Provider value={toggle}>
      <TooltipPrimitive.Root data-slot="tooltip" open={shown} onOpenChange={change} {...props} />
    </TouchToggleContext.Provider>
  )
}

function TooltipTrigger({
  onPointerDownCapture,
  onPointerOverCapture,
  onPointerCancel,
  onClickCapture,
  onClick,
  ...props
}: TooltipPrimitive.Trigger.Props) {
  const touch = useContext(TouchToggleContext)
  // A touch press on this trigger whose click has not come yet. Every press sets it from its own pointer (web #1995):
  // a mouse or pen press after a touch that never ended in a click (a scroll) clears it, so that click closes the
  // tooltip as usual on a touch-and-mouse device.
  const touched = useRef(false)
  return (
    <TooltipPrimitive.Trigger
      data-slot="tooltip-trigger"
      // Capture phase: marked before Base UI's own handlers on this button react to the same event.
      onPointerDownCapture={(event) => {
        touched.current = event.pointerType === "touch"
        touch?.pointer(event.pointerType)
        if (touched.current) touch?.mark(event.nativeEvent)
        onPointerDownCapture?.(event)
      }}
      onPointerOverCapture={(event) => {
        touch?.pointer(event.pointerType)
        onPointerOverCapture?.(event)
      }}
      onClickCapture={(event) => {
        if (touched.current) touch?.mark(event.nativeEvent)
        onClickCapture?.(event)
      }}
      // A touch that turned into a scroll: no click follows, so nothing is left marked (web #1995).
      onPointerCancel={(event) => {
        touched.current = false
        onPointerCancel?.(event)
      }}
      onClick={(event) => {
        onClick?.(event)
        if (touched.current) {
          touched.current = false
          touch?.tapped()
        }
      }}
      {...props}
    />
  )
}

function TooltipContent({
  className,
  side = "top",
  sideOffset = 4,
  align = "center",
  alignOffset = 0,
  children,
  ...props
}: TooltipPrimitive.Popup.Props &
  Pick<
    TooltipPrimitive.Positioner.Props,
    "align" | "alignOffset" | "side" | "sideOffset"
  >) {
  return (
    <TooltipPrimitive.Portal>
      <TooltipPrimitive.Positioner
        align={align}
        alignOffset={alignOffset}
        side={side}
        sideOffset={sideOffset}
        className="isolate z-50"
      >
        {/* A dark translucent glass panel in both themes,
            12px radius, 12/14 padding, 12px text, no arrow. A second line
            can use text-(--tooltip-muted). At most 20rem, and never wider
            than the screen less its margins (#1941: at 320 a 20rem panel was
            the whole width, and a long one stuck out 5px). */}
        <TooltipPrimitive.Popup
          data-slot="tooltip-content"
          className={cn(
            "z-50 grid w-fit max-w-[min(20rem,calc(100vw-1rem))] origin-(--transform-origin) gap-0.5 rounded-(--radius-md) px-3.5 py-3",
            "bg-(--tooltip) text-(length:--text-caption) leading-[1.35] font-medium text-(--tooltip-foreground)",
            "backdrop-blur-[24px] backdrop-saturate-[1.8] shadow-(--tooltip-shadow)",
            "data-[state=delayed-open]:animate-in data-[state=delayed-open]:fade-in-0 data-[state=delayed-open]:zoom-in-95",
            "data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95",
            "data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95",
            className
          )}
          {...props}
        >
          {children}
        </TooltipPrimitive.Popup>
      </TooltipPrimitive.Positioner>
    </TooltipPrimitive.Portal>
  )
}

export { Tooltip, TooltipTrigger, TooltipContent, TooltipProvider }
