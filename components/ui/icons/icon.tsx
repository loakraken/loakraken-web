// UI icons (#362): Iconsax free set, Linear 1.5px, recoloured to currentColor.
// Iconsax — https://iconsax.io — free licence: personal and commercial use in a
// product, modification allowed, no redistribution of the icons on their own
// (https://docs.iconsax.io/license-and-terms/license). © Iconsax.
// Generated from the free SVGs; game item and grade images stay API images.
import type { ReactNode, SVGProps } from "react"

export type IconProps = Omit<SVGProps<SVGSVGElement>, "children"> & {
  /** Rendered size in px (square). */
  size?: number | string
}

// One icon per file (./<name>.tsx), imported by its own path. In one file of
// 62 the build shipped every icon to every page that used one: Turbopack keeps
// a module whole, /*#__PURE__*/ marks or not (13.0 KB gz in the code every page
// loads, which needs 8). Each file's call stays marked pure, as before (#368).
export function icon(slug: string, paths: ReactNode, filled = false) {
  function Icon({ size = 24, "aria-label": label, ...props }: IconProps) {
    return (
      <svg
        data-icon={slug}
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill={filled ? "currentColor" : "none"}
        aria-hidden={label ? undefined : true}
        aria-label={label}
        role={label ? "img" : undefined}
        focusable="false"
        {...props}
      >
        {paths}
      </svg>
    )
  }
  Icon.displayName = slug
  return Icon
}
