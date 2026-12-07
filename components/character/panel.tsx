"use client";

import { createContext, useContext, type CSSProperties, type ReactNode } from "react";
import styles from "./detail.module.css";
import { FpEnd } from "@/components/ui/fp-end";
import { deferVars, type DeferHeight } from "@/lib/character/defer-estimates";

/**
 * On in a tab whose panels under the first screen are drawn late on phones (#2435): their layout and paint wait
 * until they come near the viewport (detail.module.css .panel[data-defer]). Each such panel gives its height from
 * its own data (`defer`, lib/character/defer-estimates); it sizes the page until the panel is first drawn, then
 * its real height is kept.
 */
export const DeferredPanels = createContext(false);

/** The custom properties detail.module.css reads for a deferred panel's height. */
const deferStyle = (height: DeferHeight) => deferVars(height) as CSSProperties;

/** Flat titled panel used by every character tab. */
export function Panel({
  title,
  meta,
  children,
  id,
  wide,
  action,
  dense,
  defer,
  metaLine,
}: {
  title: string;
  meta?: ReactNode;
  children: ReactNode;
  id?: string;
  wide?: boolean;
  /** A control at the head's end, after the meta (e.g. fold the panel). */
  action?: ReactNode;
  /**
   * Less room over a list on phones (the roster's server lists). Said on the panel itself, not read
   * from its list with :has(): the list arrives after the head, and the head moved up 8 px then.
   */
  dense?: boolean;
  /** Its height on phones, from its data, when the tab draws it late (DeferredPanels). */
  defer?: DeferHeight;
  /**
   * A meta that wraps under the title on narrow phones: when drawn late, the head keeps that line on every phone
   * width ("phones": 스킬) or below 360 ("small": 아크 그리드), so its given height holds wherever the meta wraps (#2466).
   */
  metaLine?: "phones" | "small";
}) {
  const deferred = useContext(DeferredPanels) && defer ? defer : null;
  return (
    <section
      id={id}
      className={styles.panel}
      data-wide={wide || undefined}
      data-dense={dense || undefined}
      data-defer={deferred ? "" : undefined}
      style={deferred ? deferStyle(deferred) : undefined}
      aria-label={title}
    >
      {/* Drawn once whole (A7 character sweep 2): the meta beside the title made the head taller when it came. */}
      <header className={styles.panelHead} data-fp-whole="" data-meta-line={metaLine}>
        <h2>{title}</h2>
        {meta && <span className={styles.panelMeta}>{meta}</span>}
        {action}
        <FpEnd />
      </header>
      {children}
    </section>
  );
}
