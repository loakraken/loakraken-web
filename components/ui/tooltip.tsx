"use client"

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react"
import type { ComponentProps, CSSProperties } from "react"
import { flushSync } from "react-dom"
import { Tooltip as TooltipPrimitive } from "@base-ui/react/tooltip"
import { cn } from "cn"
import { isTouchReplay } from "@/lib/early-clicks"

// Touch (web #1984): Base UI's tooltip opens on hover and keyboard focus only, and a tap cancels a pending open, so a
// term's explanation could not be read on a phone. Here a tap on the trigger toggles it; a tap outside or Escape closes
// it. Mouse and keyboard behave as before. The refresh button's tooltip is the one trigger with an action of its own
// (its click runs once, as any button's).
//
// Mounted on first use (character page study, step 4): a Base UI Root for every term, set up while the page hydrates,
// was part of the work that holds the page after it wakes. Until the first intent a trigger is a plain button with the
// trigger's own closed markup (element and attributes; Base UI's id comes with it), and its content draws nothing. The
// intent mounts the Root at once and is handed on: a mouse or pen coming onto the term opens it as a hover does,
// keyboard focus opens it as focus does, and a tap opens it as the tap's toggle does. Only the term used is mounted.
// Focus on the button is put back at once on the one that takes over, shown as it was.
type Arm = { hover: { x: number; y: number } | null; tap: boolean }
type TouchToggle = {
  mark: (event: Event) => void
  pointer: (type: string) => void
  tapped: () => void
  /** False until the first intent: the trigger is then a plain button and the content draws nothing. */
  armed: boolean
  arm: (how: Arm) => void
  setElement: (element: HTMLElement | null) => void
}
const TouchToggleContext = createContext<TouchToggle | null>(null)

// No provider in the root layout: it brought the whole tooltip (popup, positioning) into the code every page loads,
// for the few parts that show one. An area with several tooltips (the character page, a tool) wraps itself in
// TooltipProvider, so moving between its tooltips stays one group; a tooltip outside any area gets its own provider
// once it is mounted, so every tooltip still opens at once (Base UI waits 600 ms without one).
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

function Tooltip({ open, defaultOpen, onOpenChange, ...props }: TooltipPrimitive.Root.Props) {
  const inArea = useContext(InArea)
  const [own, setOwn] = useState(defaultOpen ?? false)
  const controlled = open !== undefined
  const shown = controlled ? open : own
  // Mounted from the start when it is shown already, or when the Root's children are a render function or it is
  // driven from a handle (no plain stand-in for those).
  const [armed, setArmed] = useState(Boolean(shown) || typeof props.children === "function" || props.handle !== undefined)
  if (shown && !armed) setArmed(true)
  const element = useRef<HTMLElement | null>(null)
  const setElement = useCallback((node: HTMLElement | null) => {
    element.current = node
  }, [])
  const pending = useRef<Arm | null>(null)
  const arm = useCallback(
    (how: Arm) => {
      pending.current = how
      // Whether the plain button has focus, and shown as such. Read before the swap: the removed node takes focus with
      // it, and nothing fires blur for that.
      const node = element.current
      const keep = node && node === document.activeElement ? node.matches(":focus-visible") : null
      // Now, inside the event: what the user does next reaches Base UI's trigger.
      flushSync(() => {
        setArmed(true)
        if (how.tap && !controlled) setOwn(true)
      })
      // The trigger that took its place has focus at once, shown as it was (keyboard focus opens it, as focus does).
      const now = element.current
      const active = document.activeElement
      if (keep !== null && now && now !== node && (!active || active === document.body))
        now.focus({ preventScroll: true, focusVisible: keep } as FocusOptions)
    },
    [controlled]
  )
  // After the Root and its trigger have set up (their effects run before this one): Base UI's hover starts from its own
  // mouseenter (a provider delay of 0 opens it then).
  useEffect(() => {
    const how = pending.current
    pending.current = null
    const node = element.current
    if (armed && how?.hover && node?.isConnected) node.dispatchEvent(new MouseEvent("mouseenter", { clientX: how.hover.x, clientY: how.hover.y }))
  }, [armed])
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
    armed,
    arm,
    setElement,
  }
  const root = armed ? <TooltipPrimitive.Root data-slot="tooltip" open={shown} onOpenChange={change} {...props} /> : null
  return (
    <TouchToggleContext.Provider value={toggle}>
      {root ? (
        inArea ? root : <TooltipProvider>{root}</TooltipProvider>
      ) : typeof props.children === "function" ? null : (
        props.children
      )}
    </TouchToggleContext.Provider>
  )
}

// Base UI's trigger props that it keeps to itself (never on the element).
const TRIGGER_ONLY = ["render", "handle", "payload", "delay", "closeOnClick", "closeDelay"] as const

function TooltipTrigger({
  ref,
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
  // A pointer press on the plain button whose click has not come yet: the focus it gives waits for that click (a swap
  // between press and click would lose the click).
  const pressed = useRef(false)
  const setElement = touch?.setElement
  // The Root's hold on its trigger, and a caller's own ref, on whichever button is drawn.
  const setRefs = useCallback(
    (node: HTMLButtonElement | null) => {
      setElement?.(node)
      if (typeof ref === "function") ref(node)
      else if (ref) ref.current = node
    },
    [setElement, ref]
  )
  if (touch && !touch.armed) {
    const { disabled, id, className, style, ...rest } = props
    const element: Record<string, unknown> = { ...rest }
    for (const key of TRIGGER_ONLY) delete element[key]
    const closed = { open: false } as TooltipPrimitive.Trigger.State
    // The trigger as Base UI draws it while closed: a button with its trigger mark, nothing else of its own.
    return (
      <button
        type="button"
        data-slot="tooltip-trigger"
        id={id}
        data-trigger-disabled={disabled ? "" : undefined}
        data-base-ui-tooltip-trigger={disabled ? undefined : ""}
        className={typeof className === "function" ? className(closed) : className}
        style={(typeof style === "function" ? style(closed) : style) as CSSProperties | undefined}
        {...(element as ComponentProps<"button">)}
        ref={setRefs}
        // The handlers given are Base UI's; the events here are the button's own (nothing calls its extra method).
        onPointerDownCapture={(event) => {
          touched.current = event.pointerType === "touch"
          pressed.current = true
          touch.pointer(event.pointerType)
          onPointerDownCapture?.(event as never)
        }}
        onPointerOverCapture={(event) => {
          touch.pointer(event.pointerType)
          onPointerOverCapture?.(event as never)
        }}
        onPointerEnter={(event) => {
          rest.onPointerEnter?.(event as never)
          if (disabled || (event.pointerType !== "mouse" && event.pointerType !== "pen")) return
          touch.arm({ hover: { x: event.clientX, y: event.clientY }, tap: false })
        }}
        onFocus={(event) => {
          rest.onFocus?.(event as never)
          // Any focus that is not a pointer press mounts it at once (keyboard, or assistive tech moving focus with no
          // key); Base UI then opens it for keyboard focus only, as before. A press waits for its click.
          if (!disabled && (!pressed.current || event.currentTarget.matches(":focus-visible"))) touch.arm({ hover: null, tap: false })
        }}
        onBlur={(event) => {
          pressed.current = false
          rest.onBlur?.(event as never)
        }}
        onClickCapture={(event) => onClickCapture?.(event as never)}
        onPointerCancel={(event) => {
          touched.current = false
          pressed.current = false
          onPointerCancel?.(event as never)
        }}
        onClick={(event) => {
          // The click is this button's own (a trigger with an action runs it once, here).
          onClick?.(event as never)
          // A tap made before the page woke, pressed again now, is a tap too (#2588).
          const replayedTap = isTouchReplay(event.currentTarget)
          if (replayedTap) touch.pointer("touch")
          const tap = touched.current || replayedTap
          touched.current = false
          pressed.current = false
          if (!disabled) touch.arm({ hover: null, tap })
        }}
      />
    )
  }
  return (
    <TooltipPrimitive.Trigger
      data-slot="tooltip-trigger"
      ref={setRefs}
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
        // A tap made before the page woke, pressed again now, is a tap too (#2588).
        if (isTouchReplay(event.currentTarget)) {
          touched.current = true
          touch?.pointer("touch")
        }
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
  // Nothing until the first intent mounts the Root.
  if (useContext(TouchToggleContext)?.armed === false) return null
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
