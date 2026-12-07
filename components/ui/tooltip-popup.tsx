"use client"

import { Tooltip as TooltipPrimitive } from "@base-ui/react/tooltip"
import { cn } from "cn"

export type TooltipPopupProps = TooltipPrimitive.Popup.Props &
  Pick<TooltipPrimitive.Positioner.Props, "align" | "alignOffset" | "side" | "sideOffset">

// The open tooltip's panel and its positioning (anchor positioning, floating-ui). Its own chunk, loaded by tooltip.tsx
// at idle after hydration or on the first hover, focus or touch: set up inside the first render it was a long task on
// the character page (TBT +39 ms when it moved out of the root layout).
export function TooltipPopup({
  className,
  side = "top",
  sideOffset = 4,
  align = "center",
  alignOffset = 0,
  children,
  ...props
}: TooltipPopupProps) {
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
